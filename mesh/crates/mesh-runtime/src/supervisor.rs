use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use mesh_bytecode::CompiledModule;
use mesh_core::{Capability, EventEnvelope, Value};
use mesh_fabric::{EventFabric, PublishOutcome, Subscription, SubscriptionConfig};

use crate::capability::{CapabilityPolicy, HostCapabilityRouter, NoopHostRouter};
use crate::error::RuntimeError;
use crate::limits::ResourceLimits;
use crate::vm::Vm;
use crate::widget::{project_widget, trigger_widget_action_on_vm, WidgetProjection};

const MAX_CASCADE_ROUNDS: usize = 16;

/// Lifecycle state of an isolated module hosted by [`RuntimeSupervisor`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ModuleStatus {
    Running,
    Faulted(RuntimeError),
}

impl ModuleStatus {
    pub fn is_running(&self) -> bool {
        matches!(self, ModuleStatus::Running)
    }

    pub fn is_faulted(&self) -> bool {
        matches!(self, ModuleStatus::Faulted(_))
    }
}

/// Telemetry record captured whenever a module faults and is quarantined.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModuleFaultRecord {
    pub module_id: String,
    pub module_name: String,
    pub error: RuntimeError,
    pub event_topic: Option<String>,
    pub event_id: Option<u64>,
    pub fuel_used: u64,
}

/// Summary returned by [`RuntimeSupervisor::step_all`] / [`RuntimeSupervisor::tick`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct StepReport {
    pub events_processed: usize,
    pub handlers_executed: usize,
    pub faults_recorded: usize,
}

/// Summary returned by [`RuntimeSupervisor::dispatch_event`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DispatchReport {
    pub publish_outcome: PublishOutcome,
    pub step_report: StepReport,
}

/// Isolated runtime container for a single loaded module.
pub struct ModuleInstance {
    pub id: String,
    vm: Vm,
    subscription: Option<Arc<Subscription>>,
    status: ModuleStatus,
    latest_widgets: BTreeMap<String, WidgetProjection>,
    events_processed: u64,
    fault_count: u64,
}

impl ModuleInstance {
    pub fn status(&self) -> &ModuleStatus {
        &self.status
    }

    pub fn vm(&self) -> &Vm {
        &self.vm
    }

    pub fn state(&self) -> &BTreeMap<String, Value> {
        self.vm.state()
    }

    pub fn events_processed(&self) -> u64 {
        self.events_processed
    }

    pub fn fault_count(&self) -> u64 {
        self.fault_count
    }

    pub fn latest_widgets(&self) -> &BTreeMap<String, WidgetProjection> {
        &self.latest_widgets
    }
}

/// Fault-isolated multi-module supervisor connecting isolated MESH module VMs
/// to a shared [`EventFabric`] and [`HostCapabilityRouter`].
pub struct RuntimeSupervisor {
    fabric: Arc<EventFabric>,
    router: Arc<dyn HostCapabilityRouter>,
    modules: BTreeMap<String, ModuleInstance>,
    module_order: Vec<String>,
    fault_records: Vec<ModuleFaultRecord>,
}

/// Canonical alias for the multi-module MESH runtime supervisor.
pub type MeshRuntime = RuntimeSupervisor;

impl RuntimeSupervisor {
    pub fn new(fabric: Arc<EventFabric>, router: Arc<dyn HostCapabilityRouter>) -> Self {
        Self {
            fabric,
            router,
            modules: BTreeMap::new(),
            module_order: Vec::new(),
            fault_records: Vec::new(),
        }
    }

    pub fn with_noop(fabric: Arc<EventFabric>) -> Self {
        Self::new(fabric, Arc::new(NoopHostRouter::new()))
    }

    pub fn fabric(&self) -> &Arc<EventFabric> {
        &self.fabric
    }

    pub fn router(&self) -> &Arc<dyn HostCapabilityRouter> {
        &self.router
    }

    /// Loads a compiled module into its own isolated [`ModuleInstance`] and subscribes
    /// to its declared `on <topic>` handler topics on the shared [`EventFabric`].
    pub fn load_module(
        &mut self,
        module_id: impl Into<String>,
        module: CompiledModule,
        policy: CapabilityPolicy,
        limits: ResourceLimits,
    ) -> Result<(), RuntimeError> {
        let id = module_id.into();
        if self.modules.contains_key(&id) {
            return Err(RuntimeError::InvalidOperation(format!(
                "module `{id}` is already loaded"
            )));
        }

        let topics: Vec<String> = module
            .handlers
            .iter()
            .map(|h| h.topic.clone())
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();

        let has_identity_observe = module.has_capability(Capability::IdentityObserve)
            && policy.is_granted(Capability::IdentityObserve);

        let subscription = if topics.is_empty() {
            None
        } else {
            let cfg = SubscriptionConfig::new(id.clone())
                .with_topics(topics)
                .with_coalesce_visual(false)
                .with_allow_authoritative_topics(has_identity_observe);
            let (_snapshot, sub) = self.fabric.subscribe(cfg);
            Some(Arc::new(sub))
        };

        let mut vm = Vm::new(module, policy, limits, Arc::clone(&self.router))?
            .with_fabric(Arc::clone(&self.fabric));
        vm.set_subscription(subscription.as_ref().map(Arc::clone));

        let mut latest_widgets = BTreeMap::new();
        if vm.module().has_capability(Capability::UiOverlay)
            && vm.policy().is_granted(Capability::UiOverlay)
        {
            let widget_names: Vec<String> =
                vm.module().widgets.iter().map(|w| w.name.clone()).collect();
            for wname in widget_names {
                let proj = project_widget(&mut vm, &id, &wname)?;
                latest_widgets.insert(wname, proj);
            }
        }

        self.module_order.push(id.clone());
        self.modules.insert(
            id.clone(),
            ModuleInstance {
                id,
                vm,
                subscription,
                status: ModuleStatus::Running,
                latest_widgets,
                events_processed: 0,
                fault_count: 0,
            },
        );
        Ok(())
    }

    /// Decodes `.meshb` bytes (validating checksum and bounds) and loads the module.
    pub fn load_module_bytes(
        &mut self,
        module_id: impl Into<String>,
        bytes: &[u8],
        policy: CapabilityPolicy,
        limits: ResourceLimits,
    ) -> Result<(), RuntimeError> {
        let module = CompiledModule::from_bytes(bytes)?;
        self.load_module(module_id, module, policy, limits)
    }

    /// Unloads a module and unsubscribes its [`EventFabric`] subscription.
    pub fn unload_module(&mut self, module_id: &str) -> bool {
        if let Some(inst) = self.modules.remove(module_id) {
            self.module_order.retain(|id| id != module_id);
            if let Some(sub) = inst.subscription {
                self.fabric.unsubscribe(sub.id());
            }
            true
        } else {
            false
        }
    }

    /// Publishes an event onto the shared [`EventFabric`] and steps all running modules
    /// until all cascading emitted events settle (bounded by `MAX_CASCADE_ROUNDS`).
    pub fn dispatch_event(&mut self, envelope: EventEnvelope) -> DispatchReport {
        let publish_outcome = self.fabric.publish(envelope);
        let step_report = self.step_all();
        DispatchReport {
            publish_outcome,
            step_report,
        }
    }

    /// Processes all queued events across all `Running` modules in isolation.
    ///
    /// If any module faults (e.g., `FuelExhausted`, `MemoryLimitExceeded`, `DivisionByZero`,
    /// or `CapabilityDenied`), ONLY that module is quarantined (`ModuleStatus::Faulted`),
    /// while sibling modules continue processing events normally.
    pub fn step_all(&mut self) -> StepReport {
        let mut report = StepReport::default();

        for _round in 0..MAX_CASCADE_ROUNDS {
            let mut round_events = 0usize;
            let order = self.module_order.clone();

            for module_id in order {
                let pending = match self.modules.get(&module_id) {
                    Some(inst) if inst.status.is_running() => inst
                        .subscription
                        .as_ref()
                        .map(|s| s.drain_all())
                        .unwrap_or_default(),
                    _ => continue,
                };

                if pending.is_empty() {
                    continue;
                }

                for env in pending {
                    round_events += 1;
                    report.events_processed += 1;

                    let exec_res = {
                        let inst = self.modules.get_mut(&module_id).expect("module exists");
                        if !inst.status.is_running() {
                            break;
                        }
                        inst.vm.refill_fuel();
                        let res = inst.vm.dispatch_envelope(&env);
                        match res {
                            Ok(handlers_ran) => match inst.vm.drain_tasks() {
                                Ok(_) => Ok(handlers_ran),
                                Err(err) => Err(err),
                            },
                            Err(err) => Err(err),
                        }
                    };

                    match exec_res {
                        Ok(handlers_ran) => {
                            let inst = self.modules.get_mut(&module_id).expect("module exists");
                            let _ = inst.vm.take_emitted_events();
                            inst.events_processed += 1;
                            report.handlers_executed += handlers_ran;
                            if let Some(sub) = &inst.subscription {
                                sub.record_success();
                            }
                            if inst.vm.module().has_capability(Capability::UiOverlay)
                                && inst.vm.policy().is_granted(Capability::UiOverlay)
                                && !inst.vm.module().widgets.is_empty()
                            {
                                if let Err(err) = Self::refresh_instance_widgets(inst) {
                                    self.quarantine_module(
                                        &module_id,
                                        err,
                                        Some(env.topic),
                                        Some(env.event_id),
                                    );
                                    report.faults_recorded += 1;
                                    break;
                                }
                            }
                        }
                        Err(err) => {
                            self.quarantine_module(
                                &module_id,
                                err,
                                Some(env.topic),
                                Some(env.event_id),
                            );
                            report.faults_recorded += 1;
                            break;
                        }
                    }
                }
            }

            if round_events == 0 {
                break;
            }
        }

        report
    }

    /// Alias for [`RuntimeSupervisor::step_all`].
    pub fn tick(&mut self) -> StepReport {
        self.step_all()
    }

    /// Invokes a named function on a running module with fault isolation.
    pub fn call_module_function(
        &mut self,
        module_id: &str,
        fn_name: &str,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        let inst = self
            .modules
            .get_mut(module_id)
            .ok_or_else(|| RuntimeError::ModuleNotFound(module_id.to_string()))?;

        if let ModuleStatus::Faulted(err) = &inst.status {
            return Err(RuntimeError::ModuleFaulted {
                module_id: module_id.to_string(),
                reason: err.to_string(),
            });
        }

        inst.vm.refill_fuel();
        let res = inst
            .vm
            .call_function(fn_name, args)
            .and_then(|val| inst.vm.drain_tasks().map(|_| val));

        match res {
            Ok(val) => {
                if inst.vm.module().has_capability(Capability::UiOverlay)
                    && inst.vm.policy().is_granted(Capability::UiOverlay)
                    && !inst.vm.module().widgets.is_empty()
                {
                    if let Err(err) = Self::refresh_instance_widgets(inst) {
                        self.quarantine_module(module_id, err.clone(), None, None);
                        return Err(err);
                    }
                }
                Ok(val)
            }
            Err(err) => {
                self.quarantine_module(module_id, err.clone(), None, None);
                Err(err)
            }
        }
    }

    /// Evaluates and returns a live [`WidgetProjection`] for `widget_name` in `module_id`.
    pub fn project_widget(
        &mut self,
        module_id: &str,
        widget_name: &str,
    ) -> Result<WidgetProjection, RuntimeError> {
        let inst = self
            .modules
            .get_mut(module_id)
            .ok_or_else(|| RuntimeError::ModuleNotFound(module_id.to_string()))?;

        if let ModuleStatus::Faulted(err) = &inst.status {
            return Err(RuntimeError::ModuleFaulted {
                module_id: module_id.to_string(),
                reason: err.to_string(),
            });
        }

        inst.vm.refill_fuel();
        match project_widget(&mut inst.vm, module_id, widget_name) {
            Ok(proj) => {
                inst.latest_widgets
                    .insert(widget_name.to_string(), proj.clone());
                Ok(proj)
            }
            Err(err @ RuntimeError::WidgetNotFound { .. }) => Err(err),
            Err(err) => {
                self.quarantine_module(module_id, err.clone(), None, None);
                Err(err)
            }
        }
    }

    /// Returns the most recently cached [`WidgetProjection`] without re-evaluating VM thunks.
    pub fn latest_widget_projection(
        &self,
        module_id: &str,
        widget_name: &str,
    ) -> Option<&WidgetProjection> {
        self.modules
            .get(module_id)
            .and_then(|m| m.latest_widgets.get(widget_name))
    }

    /// Triggers a declarative widget button action (`onClick`) under strict capability
    /// and resource limit enforcement, returning the updated [`WidgetProjection`].
    pub fn trigger_widget_action(
        &mut self,
        module_id: &str,
        widget_name: &str,
        button_label_or_id: &str,
    ) -> Result<WidgetProjection, RuntimeError> {
        let inst = self
            .modules
            .get_mut(module_id)
            .ok_or_else(|| RuntimeError::ModuleNotFound(module_id.to_string()))?;

        if let ModuleStatus::Faulted(err) = &inst.status {
            return Err(RuntimeError::ModuleFaulted {
                module_id: module_id.to_string(),
                reason: err.to_string(),
            });
        }

        inst.vm.refill_fuel();
        match trigger_widget_action_on_vm(&mut inst.vm, module_id, widget_name, button_label_or_id)
        {
            Ok(proj) => {
                inst.latest_widgets
                    .insert(widget_name.to_string(), proj.clone());
                Ok(proj)
            }
            Err(
                err @ (RuntimeError::WidgetNotFound { .. }
                | RuntimeError::WidgetActionNotFound { .. }),
            ) => Err(err),
            Err(err) => {
                self.quarantine_module(module_id, err.clone(), None, None);
                Err(err)
            }
        }
    }

    pub fn module_status(&self, module_id: &str) -> Option<&ModuleStatus> {
        self.modules.get(module_id).map(|m| &m.status)
    }

    pub fn module_instance(&self, module_id: &str) -> Option<&ModuleInstance> {
        self.modules.get(module_id)
    }

    pub fn module_state(&self, module_id: &str) -> Option<&BTreeMap<String, Value>> {
        self.modules.get(module_id).map(|m| m.vm.state())
    }

    pub fn fault_records(&self) -> &[ModuleFaultRecord] {
        &self.fault_records
    }

    pub fn module_ids(&self) -> &[String] {
        &self.module_order
    }

    /// Explicitly resets a quarantined module back to `Running` with a fresh fuel budget.
    pub fn reset_faulted_module(&mut self, module_id: &str) -> Result<(), RuntimeError> {
        let inst = self
            .modules
            .get_mut(module_id)
            .ok_or_else(|| RuntimeError::ModuleNotFound(module_id.to_string()))?;
        inst.status = ModuleStatus::Running;
        inst.vm.refill_fuel();
        if let Some(sub) = &inst.subscription {
            sub.record_success();
        }
        Ok(())
    }

    fn refresh_instance_widgets(inst: &mut ModuleInstance) -> Result<(), RuntimeError> {
        let widget_names: Vec<String> = inst
            .vm
            .module()
            .widgets
            .iter()
            .map(|w| w.name.clone())
            .collect();
        for wname in widget_names {
            let proj = project_widget(&mut inst.vm, &inst.id, &wname)?;
            inst.latest_widgets.insert(wname, proj);
        }
        let _ = inst.vm.take_dirty_widgets();
        Ok(())
    }

    fn quarantine_module(
        &mut self,
        module_id: &str,
        error: RuntimeError,
        event_topic: Option<String>,
        event_id: Option<u64>,
    ) {
        if let Some(inst) = self.modules.get_mut(module_id) {
            inst.status = ModuleStatus::Faulted(error.clone());
            inst.fault_count += 1;
            if let Some(sub) = &inst.subscription {
                sub.record_failure();
            }
            self.fault_records.push(ModuleFaultRecord {
                module_id: inst.id.clone(),
                module_name: inst.vm.module().module_name.clone(),
                error,
                event_topic,
                event_id,
                fuel_used: inst.vm.fuel_used(),
            });
        }
    }
}
