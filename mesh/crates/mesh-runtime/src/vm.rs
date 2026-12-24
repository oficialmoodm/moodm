use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use mesh_bytecode::{CompiledModule, Instruction};
use mesh_core::{
    compute_track_id, drop_value_safely, is_authoritative_host_only_topic, Capability,
    EventEnvelope, Priority, Type, Value,
};
use mesh_fabric::{topic_matches, EnvelopeBuilder, EventFabric, Subscription};

use crate::capability::{
    canonical_intrinsic_capability, canonical_topic_allowed_capabilities, default_host_response,
    enforce_any_capability, enforce_capability, CapabilityPolicy, HostCapabilityRouter,
    NoopHostRouter,
};
use crate::error::RuntimeError;
use crate::limits::{value_memory_weight, value_stats, ResourceLimits};

const MAX_LOCAL_CASCADE_ROUNDS: usize = 16;
const MAX_EMITTED_SEQ_KEYS: usize = 1024;

/// Execution metadata inherited when a handler processes an incoming [`EventEnvelope`].
#[derive(Debug, Clone, Default)]
pub struct EventContext {
    pub source_id: String,
    pub session_id: String,
    pub session_epoch: u64,
    pub occurred_at_unix_ms: u64,
    pub observed_at_mono_ns: u64,
}

type StackSlot = (Value, usize, usize); // (value, memory_weight, nesting_depth)

#[derive(Debug, Clone)]
struct CallFrame {
    pc: usize,
    locals: Vec<StackSlot>,
    locals_weight: usize,
    stack_base: usize,
    expected_return: Option<(String, Type)>,
}

#[derive(Debug, Clone)]
enum TaskState {
    Pending {
        fn_idx: u16,
        args: Vec<Value>,
        weight: usize,
    },
    Completed {
        val: Value,
        weight: usize,
    },
}

/// Pure-`std` stack-based bytecode virtual machine for a single isolated MESH module.
pub struct Vm {
    module: CompiledModule,
    policy: CapabilityPolicy,
    limits: ResourceLimits,
    router: Arc<dyn HostCapabilityRouter>,
    fabric: Option<Arc<EventFabric>>,
    subscription: Option<Arc<Subscription>>,
    state: BTreeMap<String, Value>,
    immutable_streams: BTreeSet<String>,
    state_weight: usize,
    tasks_weight_cached: usize,
    logs_weight: usize,
    emitted_weight: usize,
    widget_visibility: BTreeMap<String, bool>,
    dirty_widgets: BTreeSet<String>,
    fuel_used_in_quantum: u64,
    total_fuel_used: u64,
    next_task_id: u64,
    tasks: BTreeMap<u64, TaskState>,
    emitted_events: Vec<EventEnvelope>,
    emitted_sequences: BTreeMap<(String, u64), u64>,
    logs: Vec<String>,
    active_event_ctx: Option<EventContext>,
}

impl Vm {
    /// Creates and initializes a VM from a compiled module.
    ///
    /// Executes stream initializers and widget default state field initializers while verifying
    /// state namespace isolation (`MESH-LANG-002`) and handler topic capabilities (`MESH-SEC-006`).
    pub fn new(
        module: CompiledModule,
        policy: CapabilityPolicy,
        limits: ResourceLimits,
        router: Arc<dyn HostCapabilityRouter>,
    ) -> Result<Self, RuntimeError> {
        let mut vm = Self {
            module,
            policy,
            limits,
            router,
            fabric: None,
            subscription: None,
            state: BTreeMap::new(),
            immutable_streams: BTreeSet::new(),
            state_weight: 0,
            tasks_weight_cached: 0,
            logs_weight: 0,
            emitted_weight: 0,
            widget_visibility: BTreeMap::new(),
            dirty_widgets: BTreeSet::new(),
            fuel_used_in_quantum: 0,
            total_fuel_used: 0,
            next_task_id: 1,
            tasks: BTreeMap::new(),
            emitted_events: Vec::new(),
            emitted_sequences: BTreeMap::new(),
            logs: Vec::new(),
            active_event_ctx: None,
        };
        vm.initialize()?;
        Ok(vm)
    }

    /// Creates a VM with a [`NoopHostRouter`].
    pub fn with_noop(
        module: CompiledModule,
        policy: CapabilityPolicy,
        limits: ResourceLimits,
    ) -> Result<Self, RuntimeError> {
        Self::new(module, policy, limits, Arc::new(NoopHostRouter::new()))
    }

    /// Decodes `.meshb` bytes (verifying magic, version, bounds, and SHA-256 checksum)
    /// and initializes a VM.
    pub fn from_bytes(
        bytes: &[u8],
        policy: CapabilityPolicy,
        limits: ResourceLimits,
        router: Arc<dyn HostCapabilityRouter>,
    ) -> Result<Self, RuntimeError> {
        let module = CompiledModule::from_bytes(bytes)?;
        Self::new(module, policy, limits, router)
    }

    /// Attaches an [`EventFabric`] so `EmitEvent` publishes directly onto the shared fabric.
    pub fn with_fabric(mut self, fabric: Arc<EventFabric>) -> Self {
        self.fabric = Some(fabric);
        self
    }

    pub fn set_fabric(&mut self, fabric: Option<Arc<EventFabric>>) {
        self.fabric = fabric;
    }

    pub fn set_subscription(&mut self, subscription: Option<Arc<Subscription>>) {
        self.subscription = subscription;
    }

    pub fn subscription(&self) -> Option<&Arc<Subscription>> {
        self.subscription.as_ref()
    }

    pub fn module(&self) -> &CompiledModule {
        &self.module
    }

    pub fn policy(&self) -> &CapabilityPolicy {
        &self.policy
    }

    pub fn policy_mut(&mut self) -> &mut CapabilityPolicy {
        &mut self.policy
    }

    pub fn limits(&self) -> &ResourceLimits {
        &self.limits
    }

    pub fn state(&self) -> &BTreeMap<String, Value> {
        &self.state
    }

    pub fn get_state(&self, field: &str) -> Option<&Value> {
        self.state.get(field)
    }

    pub fn set_state(
        &mut self,
        field: impl Into<String>,
        value: Value,
    ) -> Result<(), RuntimeError> {
        let field = field.into();
        if self.immutable_streams.contains(&field) {
            return Err(RuntimeError::InvalidOperation(format!(
                "cannot overwrite immutable stream `{field}`"
            )));
        }
        self.insert_state_entry(field, value, 0, 0)
    }

    fn insert_state_entry(
        &mut self,
        field: String,
        value: Value,
        stack_weight: usize,
        locals_weight: usize,
    ) -> Result<(), RuntimeError> {
        if !self.state.contains_key(&field) && self.state.len() >= self.limits.max_state_entries {
            return Err(RuntimeError::MemoryLimitExceeded {
                used: self.state.len() + 1,
                max: self.limits.max_state_entries,
                kind: "state_entries".to_string(),
            });
        }
        let (new_w, depth) = value_stats(&value);
        if depth > self.limits.max_value_depth {
            drop_value_safely(value);
            return Err(RuntimeError::MemoryLimitExceeded {
                used: depth,
                max: self.limits.max_value_depth,
                kind: "value_depth".to_string(),
            });
        }
        let old_w = self.state.get(&field).map(value_memory_weight).unwrap_or(0);
        let projected_state_w = self
            .state_weight
            .saturating_sub(old_w)
            .saturating_add(new_w)
            .saturating_add(field.len() / 256);
        let total = projected_state_w
            .saturating_add(self.tasks_weight_cached)
            .saturating_add(self.logs_weight)
            .saturating_add(self.emitted_weight)
            .saturating_add(stack_weight)
            .saturating_add(locals_weight);
        if total > self.limits.max_heap_values {
            drop_value_safely(value);
            return Err(RuntimeError::MemoryLimitExceeded {
                used: total,
                max: self.limits.max_heap_values,
                kind: "heap_values".to_string(),
            });
        }
        if let Some(prev) = self.state.insert(field, value) {
            drop_value_safely(prev);
        }
        self.state_weight = projected_state_w;
        Ok(())
    }

    pub fn fuel_used(&self) -> u64 {
        self.fuel_used_in_quantum
    }

    pub fn total_fuel_used(&self) -> u64 {
        self.total_fuel_used
    }

    pub fn remaining_fuel(&self) -> u64 {
        self.limits
            .max_fuel
            .saturating_sub(self.fuel_used_in_quantum)
    }

    /// Resets the per-quantum instruction fuel budget to `limits.max_fuel`.
    pub fn refill_fuel(&mut self) {
        self.fuel_used_in_quantum = 0;
    }

    pub fn emitted_events(&self) -> &[EventEnvelope] {
        &self.emitted_events
    }

    pub fn take_emitted_events(&mut self) -> Vec<EventEnvelope> {
        self.emitted_weight = 0;
        std::mem::take(&mut self.emitted_events)
    }

    pub fn logs(&self) -> &[String] {
        &self.logs
    }

    pub fn clear_logs(&mut self) {
        self.logs.clear();
        self.logs_weight = 0;
    }

    pub fn active_task_count(&self) -> usize {
        self.tasks.len()
    }

    pub fn is_widget_visible(&self, widget_name: &str) -> bool {
        self.widget_visibility
            .get(widget_name)
            .copied()
            .unwrap_or(true)
    }

    pub fn take_dirty_widgets(&mut self) -> BTreeSet<String> {
        std::mem::take(&mut self.dirty_widgets)
    }

    fn initialize(&mut self) -> Result<(), RuntimeError> {
        let mut seen_streams = BTreeSet::new();
        let mut seen_widget_fields = BTreeSet::new();

        for stream in &self.module.streams {
            if !seen_streams.insert(stream.name.clone()) {
                return Err(RuntimeError::InvalidOperation(format!(
                    "duplicate stream definition `{}` in module `{}`",
                    stream.name, self.module.module_name
                )));
            }
        }

        for widget in &self.module.widgets {
            for sf in &widget.state_fields {
                if seen_streams.contains(&sf.name) {
                    return Err(RuntimeError::InvalidOperation(format!(
                        "widget `{}` state field `{}` collides with module stream `{}`",
                        widget.name, sf.name, sf.name
                    )));
                }
                if !seen_widget_fields.insert(sf.name.clone()) {
                    return Err(RuntimeError::InvalidOperation(format!(
                        "duplicate widget state field `{}` across widgets in module `{}`",
                        sf.name, self.module.module_name
                    )));
                }
            }
        }

        let streams = self.module.streams.clone();
        for stream in &streams {
            let val = self.execute_thunk(stream.init_pc, stream.local_count)?;
            if stream.element_type != Type::Unit && !val.matches_type(&stream.element_type) {
                return Err(RuntimeError::TypeMismatch {
                    expected: stream.element_type.to_string(),
                    found: val.type_label().to_string(),
                    op: format!("stream `{}` initializer", stream.name),
                });
            }
            self.insert_state_entry(stream.name.clone(), val, 0, 0)?;
            self.immutable_streams.insert(stream.name.clone());
        }

        let widgets = self.module.widgets.clone();
        for widget in &widgets {
            self.widget_visibility
                .entry(widget.name.clone())
                .or_insert(true);
            for sf in &widget.state_fields {
                let val = self.execute_thunk(sf.default_pc, sf.local_count)?;
                if sf.ty != Type::Unit && !val.matches_type(&sf.ty) {
                    return Err(RuntimeError::TypeMismatch {
                        expected: sf.ty.to_string(),
                        found: val.type_label().to_string(),
                        op: format!("widget `{}` state `{}` initializer", widget.name, sf.name),
                    });
                }
                self.insert_state_entry(sf.name.clone(), val, 0, 0)?;
            }
        }
        Ok(())
    }

    fn enforce_fn_capabilities(
        &self,
        func: &mesh_bytecode::CompiledFn,
    ) -> Result<(), RuntimeError> {
        for &req in &func.required_capabilities {
            enforce_capability(
                &self.module.capabilities,
                &self.policy,
                req,
                &format!("function `{}`", func.name),
            )?;
        }
        Ok(())
    }

    /// Invokes a named function in the compiled module with the given arguments.
    pub fn call_function(&mut self, name: &str, args: &[Value]) -> Result<Value, RuntimeError> {
        let (_fn_idx, func) = self
            .module
            .find_function(name)
            .map(|(idx, f)| (idx, f.clone()))
            .ok_or_else(|| {
                RuntimeError::InvalidOperation(format!(
                    "function `{name}` not found in module `{}`",
                    self.module.module_name
                ))
            })?;
        let arity = func.arity();
        if args.len() != arity {
            return Err(RuntimeError::InvalidArgumentCount {
                callee: name.to_string(),
                expected: arity,
                got: args.len(),
            });
        }
        self.enforce_fn_capabilities(&func)?;
        self.execute_from_internal(
            func.entry_pc,
            func.local_count,
            args,
            Some((func.name, func.return_type)),
        )
    }

    /// Invokes a function by index in `CompiledModule::functions`.
    pub fn call_function_by_index(
        &mut self,
        fn_idx: u16,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        let func = self
            .module
            .functions
            .get(fn_idx as usize)
            .ok_or(RuntimeError::InvalidFunctionIndex(fn_idx))?
            .clone();
        let arity = func.arity();
        if args.len() != arity {
            return Err(RuntimeError::InvalidArgumentCount {
                callee: func.name,
                expected: arity,
                got: args.len(),
            });
        }
        self.enforce_fn_capabilities(&func)?;
        self.execute_from_internal(
            func.entry_pc,
            func.local_count,
            args,
            Some((func.name, func.return_type)),
        )
    }

    /// Dispatches an incoming [`EventEnvelope`] to all matching `on <topic>(...)` handlers.
    /// Returns the number of matching handlers executed.
    pub fn dispatch_envelope(&mut self, envelope: &EventEnvelope) -> Result<usize, RuntimeError> {
        let handlers = self.module.handlers.clone();
        let prev_ctx = self.active_event_ctx.replace(EventContext {
            source_id: envelope.source_id.clone(),
            session_id: envelope.session_id.clone(),
            session_epoch: envelope.session_epoch,
            occurred_at_unix_ms: envelope.occurred_at_unix_ms,
            observed_at_mono_ns: envelope.observed_at_mono_ns,
        });

        let mut executed = 0usize;
        let result = (|| -> Result<(), RuntimeError> {
            for handler in &handlers {
                if topic_matches(&handler.topic, &envelope.topic) {
                    let is_wildcard_handler = handler.topic == "*" || handler.topic == "*.*";
                    if is_wildcard_handler && is_authoritative_host_only_topic(&envelope.topic) {
                        let has_identity_observe =
                            self.module.has_capability(Capability::IdentityObserve)
                                && self.policy.is_granted(Capability::IdentityObserve);
                        if !has_identity_observe {
                            continue;
                        }
                    }
                    for &req in &handler.required_capabilities {
                        enforce_capability(
                            &self.module.capabilities,
                            &self.policy,
                            req,
                            &format!("handler `on {}`", handler.topic),
                        )?;
                    }
                    if let Some(allowed) = canonical_topic_allowed_capabilities(&envelope.topic)
                        .or_else(|| canonical_topic_allowed_capabilities(&handler.topic))
                    {
                        enforce_any_capability(
                            &self.module.capabilities,
                            &self.policy,
                            allowed,
                            &format!("handler `on {}` on `{}`", handler.topic, envelope.topic),
                        )?;
                    }
                    if handler.param_type != Type::Unit
                        && !envelope.payload.matches_type(&handler.param_type)
                    {
                        // Ignore malformed payloads published by rogue emitters rather than
                        // quarantining healthy subscriber modules (`MESH-SEC-007`).
                        continue;
                    }
                    let local_count = handler.local_count.max(1);
                    let _ = self.execute_from_internal(
                        handler.entry_pc,
                        local_count,
                        std::slice::from_ref(&envelope.payload),
                        None,
                    )?;
                    executed += 1;
                }
            }
            Ok(())
        })();

        self.active_event_ctx = prev_ctx;
        result?;
        Ok(executed)
    }

    /// Executes a zero-argument thunk (expression, stream init, prop expression, or widget action).
    pub fn execute_thunk(
        &mut self,
        entry_pc: u32,
        local_count: u16,
    ) -> Result<Value, RuntimeError> {
        self.execute_from_internal(entry_pc, local_count, &[], None)
    }

    /// Executes all pending cooperative tasks spawned via `SpawnTask`.
    pub fn drain_tasks(&mut self) -> Result<usize, RuntimeError> {
        let mut completed = 0usize;
        loop {
            let next_pending = self.tasks.iter().find_map(|(&id, st)| match st {
                TaskState::Pending {
                    fn_idx,
                    args,
                    weight,
                } => Some((id, *fn_idx, args.clone(), *weight)),
                TaskState::Completed { .. } => None,
            });
            let Some((id, fn_idx, args, old_weight)) = next_pending else {
                break;
            };
            let val = self.call_function_by_index(fn_idx, &args)?;
            let (new_weight, depth) = value_stats(&val);
            if depth > self.limits.max_value_depth {
                drop_value_safely(val);
                return Err(RuntimeError::MemoryLimitExceeded {
                    used: depth,
                    max: self.limits.max_value_depth,
                    kind: "value_depth".to_string(),
                });
            }
            if let Some(entry) = self.tasks.get_mut(&id) {
                self.tasks_weight_cached = self
                    .tasks_weight_cached
                    .saturating_sub(old_weight)
                    .saturating_add(new_weight);
                *entry = TaskState::Completed {
                    val,
                    weight: new_weight,
                };
            } else {
                drop_value_safely(val);
            }
            completed += 1;
        }
        Ok(completed)
    }

    /// Core bytecode execution engine starting at `entry_pc`.
    pub fn execute_from(
        &mut self,
        entry_pc: u32,
        local_count: u16,
        args: &[Value],
    ) -> Result<Value, RuntimeError> {
        self.execute_from_internal(entry_pc, local_count, args, None)
    }

    fn execute_from_internal(
        &mut self,
        entry_pc: u32,
        local_count: u16,
        args: &[Value],
        expected_return: Option<(String, Type)>,
    ) -> Result<Value, RuntimeError> {
        let instr_len = self.module.instructions.len();
        if (entry_pc as usize) >= instr_len {
            return Err(RuntimeError::InvalidPc {
                pc: entry_pc,
                len: instr_len,
            });
        }

        let num_locals = (local_count as usize).max(args.len());
        let mut locals: Vec<StackSlot> = vec![(Value::Unit, 1, 1); num_locals];
        let mut init_locals_weight = num_locals;
        for (i, arg) in args.iter().enumerate() {
            let (w, d) = value_stats(arg);
            if d > self.limits.max_value_depth {
                return Err(RuntimeError::MemoryLimitExceeded {
                    used: d,
                    max: self.limits.max_value_depth,
                    kind: "value_depth".to_string(),
                });
            }
            init_locals_weight = init_locals_weight.saturating_sub(1).saturating_add(w);
            locals[i] = (arg.clone(), w, d);
        }

        let mut stack: Vec<StackSlot> = Vec::new();
        let mut stack_weight: usize = 0;
        let mut total_locals_weight: usize = init_locals_weight;
        let mut frames = vec![CallFrame {
            pc: entry_pc as usize,
            locals,
            locals_weight: init_locals_weight,
            stack_base: 0,
            expected_return,
        }];

        let run_res = self.run_loop(
            instr_len,
            &mut stack,
            &mut stack_weight,
            &mut frames,
            &mut total_locals_weight,
        );

        // Safely tear down any leftover values on stack/frames without risking native stack overflow.
        for (v, _, _) in stack {
            drop_value_safely(v);
        }
        for frame in frames {
            for (v, _, _) in frame.locals {
                drop_value_safely(v);
            }
        }

        run_res
    }

    fn run_loop(
        &mut self,
        instr_len: usize,
        stack: &mut Vec<StackSlot>,
        stack_weight: &mut usize,
        frames: &mut Vec<CallFrame>,
        total_locals_weight: &mut usize,
    ) -> Result<Value, RuntimeError> {
        self.check_heap_limits_o1(*stack_weight, *total_locals_weight)?;

        loop {
            if self.fuel_used_in_quantum >= self.limits.max_fuel {
                return Err(RuntimeError::FuelExhausted {
                    executed: self.fuel_used_in_quantum,
                    max_fuel: self.limits.max_fuel,
                });
            }

            let Some(cur_frame) = frames.last() else {
                return Err(RuntimeError::StackUnderflow);
            };
            let pc = cur_frame.pc;
            if pc >= instr_len {
                return Err(RuntimeError::InvalidPc {
                    pc: pc as u32,
                    len: instr_len,
                });
            }

            self.fuel_used_in_quantum += 1;
            self.total_fuel_used += 1;

            let instr = self.module.instructions[pc].clone();
            match instr {
                Instruction::PushConst(idx) => {
                    let val = self
                        .module
                        .constants
                        .get(idx as usize)
                        .cloned()
                        .ok_or(RuntimeError::InvalidConstantIndex(idx))?;
                    let (w, d) = value_stats(&val);
                    self.charge_copy_fuel(w)?;
                    self.push_slot(stack, stack_weight, val, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Pop => {
                    let (v, _, _) = Self::pop_slot(stack, stack_weight)?;
                    drop_value_safely(v);
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Dup => {
                    let (top, w, d) = stack.last().cloned().ok_or(RuntimeError::StackUnderflow)?;
                    self.charge_copy_fuel(w)?;
                    self.push_slot(stack, stack_weight, top, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::LoadLocal(slot) => {
                    let (val, w, d) = frames
                        .last()
                        .and_then(|f| f.locals.get(slot as usize))
                        .cloned()
                        .ok_or(RuntimeError::InvalidLocalIndex(slot))?;
                    self.charge_copy_fuel(w)?;
                    self.push_slot(stack, stack_weight, val, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::StoreLocal(slot) => {
                    let (val, w, d) = Self::pop_slot(stack, stack_weight)?;
                    let Some(frame) = frames.last_mut() else {
                        drop_value_safely(val);
                        return Err(RuntimeError::StackUnderflow);
                    };
                    let Some(target) = frame.locals.get_mut(slot as usize) else {
                        drop_value_safely(val);
                        return Err(RuntimeError::InvalidLocalIndex(slot));
                    };
                    let old_w = target.1;
                    frame.locals_weight =
                        frame.locals_weight.saturating_sub(old_w).saturating_add(w);
                    *total_locals_weight =
                        total_locals_weight.saturating_sub(old_w).saturating_add(w);
                    let prev = std::mem::replace(target, (val, w, d));
                    drop_value_safely(prev.0);
                    self.check_heap_limits_o1(*stack_weight, *total_locals_weight)?;
                    frame.pc = pc + 1;
                }
                Instruction::LoadState(field) => {
                    let val = self
                        .state
                        .get(&field)
                        .cloned()
                        .ok_or(RuntimeError::MissingStateField(field))?;
                    let (w, d) = value_stats(&val);
                    self.charge_copy_fuel(w)?;
                    self.push_slot(stack, stack_weight, val, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::StoreState(field) => {
                    let (val, _, _) = Self::pop_slot(stack, stack_weight)?;
                    if self.immutable_streams.contains(&field) {
                        drop_value_safely(val);
                        return Err(RuntimeError::InvalidOperation(format!(
                            "cannot assign to immutable stream `{field}`"
                        )));
                    }
                    self.insert_state_entry(field, val, *stack_weight, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Add => {
                    let ((left, lw, _), (right, rw, _)) = Self::pop2_slots(stack, stack_weight)?;
                    if matches!((&left, &right), (Value::String(_), Value::String(_))) {
                        self.charge_copy_fuel(lw.saturating_add(rw))?;
                    }
                    let res = exec_add(left, right)?;
                    let (w, d) = value_stats(&res);
                    self.push_slot(stack, stack_weight, res, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Sub => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let res = exec_sub(left, right)?;
                    self.push_slot(stack, stack_weight, res, 1, 1, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Mul => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let res = exec_mul(left, right)?;
                    self.push_slot(stack, stack_weight, res, 1, 1, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Div => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let res = exec_div(left, right)?;
                    self.push_slot(stack, stack_weight, res, 1, 1, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Mod => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let res = exec_mod(left, right)?;
                    self.push_slot(stack, stack_weight, res, 1, 1, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Neg => {
                    let (v, _, _) = Self::pop_slot(stack, stack_weight)?;
                    let res = match v {
                        Value::Int(n) => Value::Int(n.checked_neg().ok_or_else(|| {
                            RuntimeError::InvalidOperation("integer negation overflow".into())
                        })?),
                        Value::Float(f) => Value::Float(-f),
                        other => {
                            let found = other.type_label().to_string();
                            drop_value_safely(other);
                            return Err(RuntimeError::TypeMismatch {
                                expected: "Int or Float".into(),
                                found,
                                op: "Neg".into(),
                            });
                        }
                    };
                    self.push_slot(stack, stack_weight, res, 1, 1, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Eq => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let eq = left == right;
                    drop_value_safely(left);
                    drop_value_safely(right);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(eq),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Ne => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let ne = left != right;
                    drop_value_safely(left);
                    drop_value_safely(right);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(ne),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Lt | Instruction::Le | Instruction::Gt | Instruction::Ge => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let ord_opt = left.partial_cmp(&right);
                    let left_label = left.type_label().to_string();
                    let right_label = right.type_label().to_string();
                    drop_value_safely(left);
                    drop_value_safely(right);
                    let ord = ord_opt.ok_or_else(|| RuntimeError::TypeMismatch {
                        expected: left_label,
                        found: right_label,
                        op: format!("{instr:?}"),
                    })?;
                    let res = match instr {
                        Instruction::Lt => ord.is_lt(),
                        Instruction::Le => ord.is_le(),
                        Instruction::Gt => ord.is_gt(),
                        Instruction::Ge => ord.is_ge(),
                        _ => unreachable!(),
                    };
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(res),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Not => {
                    let (v, _, _) = Self::pop_slot(stack, stack_weight)?;
                    let b = !v.is_truthy();
                    drop_value_safely(v);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(b),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::And => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let b = left.is_truthy() && right.is_truthy();
                    drop_value_safely(left);
                    drop_value_safely(right);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(b),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Or => {
                    let ((left, _, _), (right, _, _)) = Self::pop2_slots(stack, stack_weight)?;
                    let b = left.is_truthy() || right.is_truthy();
                    drop_value_safely(left);
                    drop_value_safely(right);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(b),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Jump(target) => {
                    if (target as usize) >= instr_len {
                        return Err(RuntimeError::InvalidPc {
                            pc: target,
                            len: instr_len,
                        });
                    }
                    if let Some(f) = frames.last_mut() {
                        f.pc = target as usize;
                    }
                }
                Instruction::JumpIfFalse(target) => {
                    let (cond, _, _) = Self::pop_slot(stack, stack_weight)?;
                    let truthy = cond.is_truthy();
                    drop_value_safely(cond);
                    if !truthy {
                        if (target as usize) >= instr_len {
                            return Err(RuntimeError::InvalidPc {
                                pc: target,
                                len: instr_len,
                            });
                        }
                        if let Some(f) = frames.last_mut() {
                            f.pc = target as usize;
                        }
                    } else if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::CallFn(fn_idx, argc) => {
                    let func = self
                        .module
                        .functions
                        .get(fn_idx as usize)
                        .cloned()
                        .ok_or(RuntimeError::InvalidFunctionIndex(fn_idx))?;
                    let arity = func.arity();
                    if argc as usize != arity {
                        return Err(RuntimeError::InvalidArgumentCount {
                            callee: func.name,
                            expected: arity,
                            got: argc as usize,
                        });
                    }
                    self.enforce_fn_capabilities(&func)?;
                    if frames.len() >= self.limits.max_call_depth {
                        return Err(RuntimeError::CallDepthExceeded {
                            depth: frames.len() + 1,
                            max_call_depth: self.limits.max_call_depth,
                        });
                    }
                    if (func.entry_pc as usize) >= instr_len {
                        return Err(RuntimeError::InvalidPc {
                            pc: func.entry_pc,
                            len: instr_len,
                        });
                    }
                    let call_args = Self::pop_n_slots(stack, stack_weight, argc as usize)?;
                    let num_callee_locals = (func.local_count as usize).max(call_args.len());
                    let mut callee_locals = vec![(Value::Unit, 1, 1); num_callee_locals];
                    let mut frame_w = num_callee_locals;
                    for (i, (arg, w, d)) in call_args.into_iter().enumerate() {
                        frame_w = frame_w.saturating_sub(1).saturating_add(w);
                        callee_locals[i] = (arg, w, d);
                    }

                    if let Some(caller) = frames.last_mut() {
                        caller.pc = pc + 1;
                    }
                    *total_locals_weight = total_locals_weight.saturating_add(frame_w);
                    frames.push(CallFrame {
                        pc: func.entry_pc as usize,
                        locals: callee_locals,
                        locals_weight: frame_w,
                        stack_base: stack.len(),
                        expected_return: Some((func.name, func.return_type)),
                    });
                    self.check_heap_limits_o1(*stack_weight, *total_locals_weight)?;
                }
                Instruction::Return => {
                    let Some(frame) = frames.pop() else {
                        return Err(RuntimeError::StackUnderflow);
                    };
                    *total_locals_weight = total_locals_weight.saturating_sub(frame.locals_weight);
                    for (v, _, _) in frame.locals {
                        drop_value_safely(v);
                    }
                    if stack.len() <= frame.stack_base {
                        return Err(RuntimeError::StackUnderflow);
                    }
                    let (ret_val, ret_w, ret_d) = Self::pop_slot(stack, stack_weight)?;
                    while stack.len() > frame.stack_base {
                        let (extra, _, _) = Self::pop_slot(stack, stack_weight)?;
                        drop_value_safely(extra);
                    }
                    if let Some((fn_name, exp_ty)) = &frame.expected_return {
                        if !ret_val.matches_type(exp_ty) {
                            let found = ret_val.type_label().to_string();
                            drop_value_safely(ret_val);
                            return Err(RuntimeError::TypeMismatch {
                                expected: exp_ty.to_string(),
                                found,
                                op: format!("return from `{fn_name}`"),
                            });
                        }
                    }
                    if frames.is_empty() {
                        return Ok(ret_val);
                    }
                    self.push_slot(
                        stack,
                        stack_weight,
                        ret_val,
                        ret_w,
                        ret_d,
                        *total_locals_weight,
                    )?;
                }
                Instruction::MakeSome => {
                    let (v, w, d) = Self::pop_slot(stack, stack_weight)?;
                    let new_d = d.saturating_add(1);
                    if new_d > self.limits.max_value_depth {
                        drop_value_safely(v);
                        return Err(RuntimeError::MemoryLimitExceeded {
                            used: new_d,
                            max: self.limits.max_value_depth,
                            kind: "value_depth".to_string(),
                        });
                    }
                    let new_w = w.saturating_add(1);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::some(v),
                        new_w,
                        new_d,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::MakeNone => {
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::none(),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::IsSome => {
                    let (v, _, _) = Self::pop_slot(stack, stack_weight)?;
                    let is_some = matches!(v, Value::Option(Some(_)));
                    drop_value_safely(v);
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Bool(is_some),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::UnwrapOption => {
                    let (v, w, d) = Self::pop_slot(stack, stack_weight)?;
                    match v {
                        Value::Option(Some(inner)) => {
                            self.push_slot(
                                stack,
                                stack_weight,
                                *inner,
                                w.saturating_sub(1).max(1),
                                d.saturating_sub(1).max(1),
                                *total_locals_weight,
                            )?;
                        }
                        Value::Option(None) => return Err(RuntimeError::UnwrapNone),
                        other => {
                            let found = other.type_label().to_string();
                            drop_value_safely(other);
                            return Err(RuntimeError::TypeMismatch {
                                expected: "Option".into(),
                                found,
                                op: "UnwrapOption".into(),
                            });
                        }
                    }
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::MakeList(len) => {
                    let slots = Self::pop_n_slots(stack, stack_weight, len as usize)?;
                    let mut total_w = 1usize;
                    let mut max_child_d = 0usize;
                    let mut items = Vec::with_capacity(slots.len());
                    for (item, w, d) in slots {
                        total_w = total_w.saturating_add(w);
                        if d > max_child_d {
                            max_child_d = d;
                        }
                        items.push(item);
                    }
                    let new_d = max_child_d.saturating_add(1);
                    if new_d > self.limits.max_value_depth {
                        for it in items {
                            drop_value_safely(it);
                        }
                        return Err(RuntimeError::MemoryLimitExceeded {
                            used: new_d,
                            max: self.limits.max_value_depth,
                            kind: "value_depth".to_string(),
                        });
                    }
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::List(items),
                        total_w,
                        new_d,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::MakeRecord(type_name, field_names) => {
                    let slots = Self::pop_n_slots(stack, stack_weight, field_names.len())?;
                    let mut total_w = 1usize.saturating_add(type_name.len() / 256);
                    let mut max_child_d = 0usize;
                    let mut fields = BTreeMap::new();
                    for (fname, (fval, w, d)) in field_names.into_iter().zip(slots) {
                        total_w = total_w.saturating_add(fname.len() / 256).saturating_add(w);
                        if d > max_child_d {
                            max_child_d = d;
                        }
                        if let Some(prev) = fields.insert(fname, fval) {
                            drop_value_safely(prev);
                        }
                    }
                    let new_d = max_child_d.saturating_add(1);
                    if new_d > self.limits.max_value_depth {
                        drop_value_safely(Value::Record { type_name, fields });
                        return Err(RuntimeError::MemoryLimitExceeded {
                            used: new_d,
                            max: self.limits.max_value_depth,
                            kind: "value_depth".to_string(),
                        });
                    }
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Record { type_name, fields },
                        total_w,
                        new_d,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::GetField(field) => {
                    let (obj, _, _) = Self::pop_slot(stack, stack_weight)?;
                    match obj {
                        Value::Record {
                            type_name,
                            mut fields,
                        } => {
                            let Some(val) = fields.remove(&field) else {
                                drop_value_safely(Value::Record {
                                    type_name: String::new(),
                                    fields,
                                });
                                return Err(RuntimeError::MissingField { type_name, field });
                            };
                            drop_value_safely(Value::Record { type_name, fields });
                            let (w, d) = value_stats(&val);
                            self.push_slot(stack, stack_weight, val, w, d, *total_locals_weight)?;
                        }
                        other => {
                            let found = other.type_label().to_string();
                            drop_value_safely(other);
                            return Err(RuntimeError::TypeMismatch {
                                expected: "Record".into(),
                                found,
                                op: format!("GetField({field})"),
                            });
                        }
                    }
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::EmitEvent(topic) => {
                    let (payload, _, _) = Self::pop_slot(stack, stack_weight)?;
                    self.emit_event(&topic, payload, *stack_weight, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::SpawnTask(fn_idx, argc) => {
                    let func = self
                        .module
                        .functions
                        .get(fn_idx as usize)
                        .cloned()
                        .ok_or(RuntimeError::InvalidFunctionIndex(fn_idx))?;
                    let arity = func.arity();
                    if argc as usize != arity {
                        return Err(RuntimeError::InvalidArgumentCount {
                            callee: func.name,
                            expected: arity,
                            got: argc as usize,
                        });
                    }
                    self.enforce_fn_capabilities(&func)?;
                    if self.tasks.len() >= self.limits.max_tasks {
                        return Err(RuntimeError::TaskLimitExceeded {
                            active: self.tasks.len(),
                            max_tasks: self.limits.max_tasks,
                        });
                    }
                    let task_slots = Self::pop_n_slots(stack, stack_weight, argc as usize)?;
                    let mut task_w = 1usize;
                    let mut task_args = Vec::with_capacity(task_slots.len());
                    for (a, w, _) in task_slots {
                        task_w = task_w.saturating_add(w);
                        task_args.push(a);
                    }
                    let task_id = self.next_task_id;
                    self.next_task_id += 1;
                    self.tasks_weight_cached = self.tasks_weight_cached.saturating_add(task_w);
                    self.tasks.insert(
                        task_id,
                        TaskState::Pending {
                            fn_idx,
                            args: task_args,
                            weight: task_w,
                        },
                    );
                    self.check_heap_limits_o1(*stack_weight, *total_locals_weight)?;
                    self.push_slot(
                        stack,
                        stack_weight,
                        Value::Int(task_id as i64),
                        1,
                        1,
                        *total_locals_weight,
                    )?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::AwaitTask => {
                    let (handle, _, _) = Self::pop_slot(stack, stack_weight)?;
                    let task_id = match handle {
                        Value::Int(id) if id > 0 => id as u64,
                        Value::Int(id) => {
                            return Err(RuntimeError::TaskNotFound(id.unsigned_abs()))
                        }
                        other => {
                            let found = other.type_label().to_string();
                            drop_value_safely(other);
                            return Err(RuntimeError::TypeMismatch {
                                expected: "Int(task_id)".into(),
                                found,
                                op: "AwaitTask".into(),
                            });
                        }
                    };
                    let task = self
                        .tasks
                        .remove(&task_id)
                        .ok_or(RuntimeError::TaskNotFound(task_id))?;
                    match task {
                        TaskState::Completed { val, weight } => {
                            self.tasks_weight_cached =
                                self.tasks_weight_cached.saturating_sub(weight);
                            let (_, d) = value_stats(&val);
                            self.push_slot(
                                stack,
                                stack_weight,
                                val,
                                weight,
                                d,
                                *total_locals_weight,
                            )?;
                            if let Some(f) = frames.last_mut() {
                                f.pc = pc + 1;
                            }
                        }
                        TaskState::Pending {
                            fn_idx,
                            args,
                            weight,
                        } => {
                            self.tasks_weight_cached =
                                self.tasks_weight_cached.saturating_sub(weight);
                            let func = self
                                .module
                                .functions
                                .get(fn_idx as usize)
                                .cloned()
                                .ok_or(RuntimeError::InvalidFunctionIndex(fn_idx))?;
                            self.enforce_fn_capabilities(&func)?;
                            if frames.len() >= self.limits.max_call_depth {
                                return Err(RuntimeError::CallDepthExceeded {
                                    depth: frames.len() + 1,
                                    max_call_depth: self.limits.max_call_depth,
                                });
                            }
                            if (func.entry_pc as usize) >= instr_len {
                                return Err(RuntimeError::InvalidPc {
                                    pc: func.entry_pc,
                                    len: instr_len,
                                });
                            }
                            let num_callee_locals = (func.local_count as usize).max(args.len());
                            let mut callee_locals = vec![(Value::Unit, 1, 1); num_callee_locals];
                            let mut frame_w = num_callee_locals;
                            for (i, arg) in args.into_iter().enumerate() {
                                let (w, d) = value_stats(&arg);
                                frame_w = frame_w.saturating_sub(1).saturating_add(w);
                                callee_locals[i] = (arg, w, d);
                            }
                            if let Some(caller) = frames.last_mut() {
                                caller.pc = pc + 1;
                            }
                            *total_locals_weight = total_locals_weight.saturating_add(frame_w);
                            frames.push(CallFrame {
                                pc: func.entry_pc as usize,
                                locals: callee_locals,
                                locals_weight: frame_w,
                                stack_base: stack.len(),
                                expected_return: Some((func.name, func.return_type)),
                            });
                            self.check_heap_limits_o1(*stack_weight, *total_locals_weight)?;
                        }
                    };
                }
                Instruction::CallCapability {
                    cap,
                    module,
                    func,
                    argc,
                } => {
                    let context = format!("{module}.{func}");
                    if let Some(req_cap) = cap {
                        enforce_capability(
                            &self.module.capabilities,
                            &self.policy,
                            req_cap,
                            &context,
                        )?;
                    }
                    if let Some(canon_cap) = canonical_intrinsic_capability(&module, &func) {
                        enforce_capability(
                            &self.module.capabilities,
                            &self.policy,
                            canon_cap,
                            &context,
                        )?;
                    }

                    let call_slots = Self::pop_n_slots(stack, stack_weight, argc as usize)?;
                    let call_args: Vec<Value> = call_slots.into_iter().map(|(v, _, _)| v).collect();
                    let effective_cap =
                        cap.or_else(|| canonical_intrinsic_capability(&module, &func));
                    let result = match self.router.call(effective_cap, &module, &func, &call_args) {
                        Ok(val) => val,
                        Err(RuntimeError::UnsupportedHostCall { .. })
                            if effective_cap.is_none() =>
                        {
                            default_host_response(&module, &func, &call_args)?
                        }
                        Err(err) => {
                            for v in call_args {
                                drop_value_safely(v);
                            }
                            return Err(err);
                        }
                    };

                    if module == "widgets" && func == "render" {
                        if let Some(name) = call_args.first().and_then(|v| v.as_str()) {
                            self.dirty_widgets.insert(name.to_string());
                        }
                    } else if module == "widgets" && func == "setVisible" {
                        if let (Some(name), Some(vis)) = (
                            call_args.first().and_then(|v| v.as_str()),
                            call_args.get(1).and_then(|v| v.as_bool()),
                        ) {
                            self.widget_visibility.insert(name.to_string(), vis);
                            self.dirty_widgets.insert(name.to_string());
                        }
                    }
                    for v in call_args {
                        drop_value_safely(v);
                    }

                    let (w, d) = value_stats(&result);
                    self.push_slot(stack, stack_weight, result, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::CallBuiltin { name, argc } => {
                    let call_slots = Self::pop_n_slots(stack, stack_weight, argc as usize)?;
                    let call_args: Vec<Value> = call_slots.into_iter().map(|(v, _, _)| v).collect();
                    let res =
                        self.exec_builtin(&name, &call_args, *stack_weight, *total_locals_weight);
                    for v in call_args {
                        drop_value_safely(v);
                    }
                    let res = res?;
                    let (w, d) = value_stats(&res);
                    self.push_slot(stack, stack_weight, res, w, d, *total_locals_weight)?;
                    if let Some(f) = frames.last_mut() {
                        f.pc = pc + 1;
                    }
                }
                Instruction::Halt => {
                    return Ok(stack.pop().map(|(v, _, _)| v).unwrap_or(Value::Unit));
                }
            }
        }
    }

    fn charge_copy_fuel(&mut self, weight: usize) -> Result<(), RuntimeError> {
        let extra = (weight / 64) as u64;
        if extra > 0 {
            self.fuel_used_in_quantum = self.fuel_used_in_quantum.saturating_add(extra);
            self.total_fuel_used = self.total_fuel_used.saturating_add(extra);
            if self.fuel_used_in_quantum > self.limits.max_fuel {
                return Err(RuntimeError::FuelExhausted {
                    executed: self.fuel_used_in_quantum,
                    max_fuel: self.limits.max_fuel,
                });
            }
        }
        Ok(())
    }

    fn exec_builtin(
        &mut self,
        name: &str,
        args: &[Value],
        stack_weight: usize,
        locals_weight: usize,
    ) -> Result<Value, RuntimeError> {
        match name {
            "len" => {
                if args.len() != 1 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "len".into(),
                        expected: 1,
                        got: args.len(),
                    });
                }
                match &args[0] {
                    Value::String(s) => Ok(Value::Int(s.chars().count() as i64)),
                    Value::List(items) => Ok(Value::Int(items.len() as i64)),
                    other => Err(RuntimeError::TypeMismatch {
                        expected: "String or List".into(),
                        found: other.type_label().into(),
                        op: "len".into(),
                    }),
                }
            }
            "isSome" => {
                if args.len() != 1 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "isSome".into(),
                        expected: 1,
                        got: args.len(),
                    });
                }
                match &args[0] {
                    Value::Option(o) => Ok(Value::Bool(o.is_some())),
                    other => Err(RuntimeError::TypeMismatch {
                        expected: "Option".into(),
                        found: other.type_label().into(),
                        op: "isSome".into(),
                    }),
                }
            }
            "isNone" => {
                if args.len() != 1 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "isNone".into(),
                        expected: 1,
                        got: args.len(),
                    });
                }
                match &args[0] {
                    Value::Option(o) => Ok(Value::Bool(o.is_none())),
                    other => Err(RuntimeError::TypeMismatch {
                        expected: "Option".into(),
                        found: other.type_label().into(),
                        op: "isNone".into(),
                    }),
                }
            }
            "unwrapOr" => {
                if args.len() != 2 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "unwrapOr".into(),
                        expected: 2,
                        got: args.len(),
                    });
                }
                match &args[0] {
                    Value::Option(Some(inner)) => Ok((**inner).clone()),
                    Value::Option(None) => Ok(args[1].clone()),
                    other => Err(RuntimeError::TypeMismatch {
                        expected: "Option".into(),
                        found: other.type_label().into(),
                        op: "unwrapOr".into(),
                    }),
                }
            }
            "toString" => {
                if args.len() != 1 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "toString".into(),
                        expected: 1,
                        got: args.len(),
                    });
                }
                Ok(Value::String(args[0].to_string()))
            }
            "log" => {
                if args.len() != 1 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "log".into(),
                        expected: 1,
                        got: args.len(),
                    });
                }
                if self.logs.len() >= self.limits.max_log_entries {
                    return Err(RuntimeError::MemoryLimitExceeded {
                        used: self.logs.len() + 1,
                        max: self.limits.max_log_entries,
                        kind: "log_entries".to_string(),
                    });
                }
                let formatted = args[0].to_string();
                let entry_w = 1usize.saturating_add(formatted.len() / 256);
                self.charge_copy_fuel(entry_w)?;
                let projected_logs_w = self.logs_weight.saturating_add(entry_w);
                let total = self
                    .state_weight
                    .saturating_add(self.tasks_weight_cached)
                    .saturating_add(projected_logs_w)
                    .saturating_add(self.emitted_weight)
                    .saturating_add(stack_weight)
                    .saturating_add(locals_weight);
                if total > self.limits.max_heap_values {
                    return Err(RuntimeError::MemoryLimitExceeded {
                        used: total,
                        max: self.limits.max_heap_values,
                        kind: "heap_values".to_string(),
                    });
                }
                self.logs_weight = projected_logs_w;
                self.logs.push(formatted);
                Ok(Value::Unit)
            }
            "computeTrackId" => {
                if args.len() != 3 {
                    return Err(RuntimeError::InvalidArgumentCount {
                        callee: "computeTrackId".into(),
                        expected: 3,
                        got: args.len(),
                    });
                }
                let title = args[0].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                    expected: "String".into(),
                    found: args[0].type_label().into(),
                    op: "computeTrackId".into(),
                })?;
                let artist = args[1].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                    expected: "String".into(),
                    found: args[1].type_label().into(),
                    op: "computeTrackId".into(),
                })?;
                let album = args[2].as_str().ok_or_else(|| RuntimeError::TypeMismatch {
                    expected: "String".into(),
                    found: args[2].type_label().into(),
                    op: "computeTrackId".into(),
                })?;
                Ok(Value::String(compute_track_id(title, artist, album)))
            }
            _ => Err(RuntimeError::UnknownBuiltin(name.to_string())),
        }
    }

    fn emit_event(
        &mut self,
        topic: &str,
        payload: Value,
        stack_weight: usize,
        locals_weight: usize,
    ) -> Result<(), RuntimeError> {
        // MESH-SEC-008: Authoritative identity & security namespaces are strictly host-only.
        // No VM bytecode (even with CapabilityPolicy::all()) may forge or emit events on them.
        if is_authoritative_host_only_topic(topic) {
            drop_value_safely(payload);
            return Err(RuntimeError::AuthoritativeTopicDenied {
                topic: topic.to_string(),
                reason: "identity, device, account, and security events can only be published by the trusted authority".to_string(),
            });
        }

        if let Some(allowed) = canonical_topic_allowed_capabilities(topic) {
            if let Err(err) = enforce_any_capability(
                &self.module.capabilities,
                &self.policy,
                allowed,
                &format!("`emit {topic}`"),
            ) {
                drop_value_safely(payload);
                return Err(err);
            }
        }

        let (payload_w, payload_d) = value_stats(&payload);
        if payload_d > self.limits.max_value_depth {
            drop_value_safely(payload);
            return Err(RuntimeError::MemoryLimitExceeded {
                used: payload_d,
                max: self.limits.max_value_depth,
                kind: "value_depth".to_string(),
            });
        }
        self.charge_copy_fuel(payload_w)?;

        let has_media_observe = self.module.has_capability(Capability::MediaObserve)
            && self.policy.is_granted(Capability::MediaObserve);

        let priority = topic_priority(topic);
        let source_id = if has_media_observe {
            payload
                .get_field("sourceId")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(ToString::to_string)
                .or_else(|| {
                    self.active_event_ctx
                        .as_ref()
                        .map(|c| c.source_id.clone())
                        .filter(|s| !s.is_empty())
                })
                .unwrap_or_else(|| self.module.module_name.clone())
        } else {
            self.module.module_name.clone()
        };

        let raw_session_id = payload
            .get_field("sessionId")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
            .or_else(|| {
                self.active_event_ctx
                    .as_ref()
                    .map(|c| c.session_id.clone())
                    .filter(|s| !s.is_empty())
            })
            .unwrap_or_default();

        // MESH-SEC-010: Prevent unprivileged modules attached to EventFabric from hijacking
        // external session IDs (e.g. "Spotify") to brick per-session sequence counters.
        let session_id = if has_media_observe || self.fabric.is_none() {
            raw_session_id
        } else if raw_session_id.is_empty() {
            format!("vm:{}", self.module.module_name)
        } else {
            format!("vm:{}:{}", self.module.module_name, raw_session_id)
        };

        let fabric_epoch = self.fabric.as_ref().map(|f| f.active_epoch()).unwrap_or(0);
        let ctx_epoch = self
            .active_event_ctx
            .as_ref()
            .map(|c| c.session_epoch)
            .unwrap_or(0);
        let session_epoch = if has_media_observe {
            payload
                .get_field("sessionEpoch")
                .and_then(|v| v.as_int())
                .filter(|&e| e >= 0)
                .map(|e| e as u64)
                .unwrap_or_else(|| fabric_epoch.max(ctx_epoch))
        } else {
            fabric_epoch.max(ctx_epoch)
        };

        let explicit_seq = if has_media_observe {
            payload
                .get_field("sequence")
                .and_then(|v| v.as_int())
                .filter(|&s| s > 0)
                .map(|s| s as u64)
        } else {
            None
        };

        let sequence = if let Some(seq) = explicit_seq {
            let key = (session_id.clone(), session_epoch);
            let prev = self.emitted_sequences.get(&key).copied().unwrap_or(0);
            if seq > prev {
                self.record_emitted_sequence(key, seq);
            }
            seq
        } else if self.active_event_ctx.is_some() {
            0
        } else {
            let key = (session_id.clone(), session_epoch);
            let fabric_last = self
                .fabric
                .as_ref()
                .and_then(|f| f.last_sequence(&session_id, session_epoch))
                .unwrap_or(0);
            let vm_last = self.emitted_sequences.get(&key).copied().unwrap_or(0);
            let next_seq = fabric_last.max(vm_last).saturating_add(1);
            self.record_emitted_sequence(key, next_seq);
            next_seq
        };

        let now_unix_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let occurred_at_unix_ms = payload
            .get_field("occurredAtUnixMs")
            .and_then(|v| v.as_int())
            .filter(|&t| t > 0)
            .map(|t| t as u64)
            .or_else(|| {
                self.active_event_ctx
                    .as_ref()
                    .map(|c| c.occurred_at_unix_ms)
                    .filter(|&t| t > 0)
            })
            .unwrap_or(now_unix_ms);
        let observed_at_mono_ns = payload
            .get_field("observedAtMonoNs")
            .and_then(|v| v.as_int())
            .filter(|&t| t > 0)
            .map(|t| t as u64)
            .or_else(|| {
                self.active_event_ctx
                    .as_ref()
                    .map(|c| c.observed_at_mono_ns)
            })
            .unwrap_or(0);

        let envelope = EnvelopeBuilder::new(topic)
            .source_id(source_id)
            .session_id(session_id)
            .session_epoch(session_epoch)
            .sequence(sequence)
            .occurred_at_unix_ms(occurred_at_unix_ms)
            .observed_at_mono_ns(observed_at_mono_ns)
            .priority(priority)
            .payload(payload)
            .build();

        if self.limits.max_emitted_events > 0 {
            if self.emitted_events.len() >= self.limits.max_emitted_events {
                let evicted = self.emitted_events.remove(0);
                let ev_w = value_memory_weight(&evicted.payload).saturating_add(1);
                self.emitted_weight = self.emitted_weight.saturating_sub(ev_w);
                drop_value_safely(evicted.payload);
            }
            let env_w = payload_w.saturating_add(1);
            let projected_emitted = self.emitted_weight.saturating_add(env_w);
            let total = self
                .state_weight
                .saturating_add(self.tasks_weight_cached)
                .saturating_add(self.logs_weight)
                .saturating_add(projected_emitted)
                .saturating_add(stack_weight)
                .saturating_add(locals_weight);
            if total > self.limits.max_heap_values {
                drop_value_safely(envelope.payload);
                return Err(RuntimeError::MemoryLimitExceeded {
                    used: total,
                    max: self.limits.max_heap_values,
                    kind: "heap_values".to_string(),
                });
            }
            self.emitted_weight = projected_emitted;
            self.emitted_events.push(envelope.clone());
        }

        if let Some(fabric) = &self.fabric {
            let _ = fabric.publish_from_vm(envelope, has_media_observe);
        } else {
            drop_value_safely(envelope.payload);
        }

        if self.active_event_ctx.is_none() {
            if let Some(sub) = self.subscription.clone() {
                for _round in 0..MAX_LOCAL_CASCADE_ROUNDS {
                    let pending = sub.drain_all();
                    if pending.is_empty() {
                        break;
                    }
                    for env in pending {
                        self.dispatch_envelope(&env)?;
                        self.drain_tasks()?;
                        sub.record_success();
                    }
                }
            }
        }

        Ok(())
    }

    fn record_emitted_sequence(&mut self, key: (String, u64), seq: u64) {
        if !self.emitted_sequences.contains_key(&key)
            && self.emitted_sequences.len() >= MAX_EMITTED_SEQ_KEYS
        {
            let _ = self.emitted_sequences.pop_first();
        }
        self.emitted_sequences.insert(key, seq);
    }

    fn push_slot(
        &self,
        stack: &mut Vec<StackSlot>,
        stack_weight: &mut usize,
        val: Value,
        weight: usize,
        depth: usize,
        locals_weight: usize,
    ) -> Result<(), RuntimeError> {
        if depth > self.limits.max_value_depth {
            drop_value_safely(val);
            return Err(RuntimeError::MemoryLimitExceeded {
                used: depth,
                max: self.limits.max_value_depth,
                kind: "value_depth".to_string(),
            });
        }
        if stack.len() >= self.limits.max_stack_depth {
            drop_value_safely(val);
            return Err(RuntimeError::StackOverflow {
                depth: stack.len() + 1,
                max_stack_depth: self.limits.max_stack_depth,
            });
        }
        let next_stack_w = stack_weight.saturating_add(weight);
        if let Err(err) = self.check_heap_limits_o1(next_stack_w, locals_weight) {
            drop_value_safely(val);
            return Err(err);
        }
        *stack_weight = next_stack_w;
        stack.push((val, weight, depth));
        Ok(())
    }

    fn pop_slot(
        stack: &mut Vec<StackSlot>,
        stack_weight: &mut usize,
    ) -> Result<StackSlot, RuntimeError> {
        let slot = stack.pop().ok_or(RuntimeError::StackUnderflow)?;
        *stack_weight = stack_weight.saturating_sub(slot.1);
        Ok(slot)
    }

    fn pop2_slots(
        stack: &mut Vec<StackSlot>,
        stack_weight: &mut usize,
    ) -> Result<(StackSlot, StackSlot), RuntimeError> {
        let right = Self::pop_slot(stack, stack_weight)?;
        let left = match Self::pop_slot(stack, stack_weight) {
            Ok(l) => l,
            Err(e) => {
                drop_value_safely(right.0);
                return Err(e);
            }
        };
        Ok((left, right))
    }

    fn pop_n_slots(
        stack: &mut Vec<StackSlot>,
        stack_weight: &mut usize,
        n: usize,
    ) -> Result<Vec<StackSlot>, RuntimeError> {
        if stack.len() < n {
            return Err(RuntimeError::StackUnderflow);
        }
        let split_at = stack.len() - n;
        let popped = stack.split_off(split_at);
        let popped_w: usize = popped.iter().map(|(_, w, _)| *w).sum();
        *stack_weight = stack_weight.saturating_sub(popped_w);
        Ok(popped)
    }

    #[inline]
    fn check_heap_limits_o1(
        &self,
        stack_weight: usize,
        locals_weight: usize,
    ) -> Result<(), RuntimeError> {
        let total = self
            .state_weight
            .saturating_add(self.tasks_weight_cached)
            .saturating_add(self.logs_weight)
            .saturating_add(self.emitted_weight)
            .saturating_add(stack_weight)
            .saturating_add(locals_weight);
        if total > self.limits.max_heap_values {
            return Err(RuntimeError::MemoryLimitExceeded {
                used: total,
                max: self.limits.max_heap_values,
                kind: "heap_values".to_string(),
            });
        }
        Ok(())
    }
}

fn topic_priority(topic: &str) -> Priority {
    if is_authoritative_host_only_topic(topic) || topic.starts_with("music.control") {
        Priority::Control
    } else if topic.starts_with("ui.")
        || topic.starts_with("music.playback")
        || topic.starts_with("music.track")
        || topic.starts_with("music.position")
        || topic.starts_with("windows.")
    {
        Priority::Visual
    } else {
        Priority::Background
    }
}

fn exec_add(left: Value, right: Value) -> Result<Value, RuntimeError> {
    match (left, right) {
        (Value::Int(a), Value::Int(b)) => a
            .checked_add(b)
            .map(Value::Int)
            .ok_or_else(|| RuntimeError::InvalidOperation("integer addition overflow".into())),
        (Value::Float(a), Value::Float(b)) => Ok(Value::Float(a + b)),
        (Value::Int(a), Value::Float(b)) => Ok(Value::Float(a as f64 + b)),
        (Value::Float(a), Value::Int(b)) => Ok(Value::Float(a + b as f64)),
        (Value::String(a), Value::String(b)) => {
            let mut out = String::with_capacity(a.len() + b.len());
            out.push_str(&a);
            out.push_str(&b);
            Ok(Value::String(out))
        }
        (l, r) => {
            let expected = l.type_label().to_string();
            let found = r.type_label().to_string();
            drop_value_safely(l);
            drop_value_safely(r);
            Err(RuntimeError::TypeMismatch {
                expected,
                found,
                op: "Add".into(),
            })
        }
    }
}

fn exec_sub(left: Value, right: Value) -> Result<Value, RuntimeError> {
    match (left, right) {
        (Value::Int(a), Value::Int(b)) => a
            .checked_sub(b)
            .map(Value::Int)
            .ok_or_else(|| RuntimeError::InvalidOperation("integer subtraction overflow".into())),
        (Value::Float(a), Value::Float(b)) => Ok(Value::Float(a - b)),
        (Value::Int(a), Value::Float(b)) => Ok(Value::Float(a as f64 - b)),
        (Value::Float(a), Value::Int(b)) => Ok(Value::Float(a - b as f64)),
        (l, r) => {
            let expected = l.type_label().to_string();
            let found = r.type_label().to_string();
            drop_value_safely(l);
            drop_value_safely(r);
            Err(RuntimeError::TypeMismatch {
                expected,
                found,
                op: "Sub".into(),
            })
        }
    }
}

fn exec_mul(left: Value, right: Value) -> Result<Value, RuntimeError> {
    match (left, right) {
        (Value::Int(a), Value::Int(b)) => a.checked_mul(b).map(Value::Int).ok_or_else(|| {
            RuntimeError::InvalidOperation("integer multiplication overflow".into())
        }),
        (Value::Float(a), Value::Float(b)) => Ok(Value::Float(a * b)),
        (Value::Int(a), Value::Float(b)) => Ok(Value::Float(a as f64 * b)),
        (Value::Float(a), Value::Int(b)) => Ok(Value::Float(a * b as f64)),
        (l, r) => {
            let expected = l.type_label().to_string();
            let found = r.type_label().to_string();
            drop_value_safely(l);
            drop_value_safely(r);
            Err(RuntimeError::TypeMismatch {
                expected,
                found,
                op: "Mul".into(),
            })
        }
    }
}

fn exec_div(left: Value, right: Value) -> Result<Value, RuntimeError> {
    match (left, right) {
        (Value::Int(_), Value::Int(0)) => Err(RuntimeError::DivisionByZero),
        (Value::Int(a), Value::Int(b)) => a
            .checked_div(b)
            .map(Value::Int)
            .ok_or_else(|| RuntimeError::InvalidOperation("integer division overflow".into())),
        (Value::Float(_), Value::Float(0.0)) => Err(RuntimeError::DivisionByZero),
        (Value::Float(a), Value::Float(b)) => Ok(Value::Float(a / b)),
        (Value::Int(_), Value::Float(0.0)) => Err(RuntimeError::DivisionByZero),
        (Value::Int(a), Value::Float(b)) => Ok(Value::Float(a as f64 / b)),
        (Value::Float(_), Value::Int(0)) => Err(RuntimeError::DivisionByZero),
        (Value::Float(a), Value::Int(b)) => Ok(Value::Float(a / b as f64)),
        (l, r) => {
            let expected = l.type_label().to_string();
            let found = r.type_label().to_string();
            drop_value_safely(l);
            drop_value_safely(r);
            Err(RuntimeError::TypeMismatch {
                expected,
                found,
                op: "Div".into(),
            })
        }
    }
}

fn exec_mod(left: Value, right: Value) -> Result<Value, RuntimeError> {
    match (left, right) {
        (Value::Int(_), Value::Int(0)) => Err(RuntimeError::DivisionByZero),
        (Value::Int(a), Value::Int(b)) => a
            .checked_rem(b)
            .map(Value::Int)
            .ok_or_else(|| RuntimeError::InvalidOperation("integer modulo overflow".into())),
        (Value::Float(_), Value::Float(0.0)) => Err(RuntimeError::DivisionByZero),
        (Value::Float(a), Value::Float(b)) => Ok(Value::Float(a % b)),
        (l, r) => {
            let expected = l.type_label().to_string();
            let found = r.type_label().to_string();
            drop_value_safely(l);
            drop_value_safely(r);
            Err(RuntimeError::TypeMismatch {
                expected,
                found,
                op: "Mod".into(),
            })
        }
    }
}
