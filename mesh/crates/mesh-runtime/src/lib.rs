//! MESH Runtime VM, defense-in-depth capability enforcement, resource isolation,
//! fault-isolated multi-module supervisor, and declarative widget projection.

pub mod capability;
pub mod error;
pub mod limits;
pub mod supervisor;
pub mod vm;
pub mod widget;

pub use capability::{
    canonical_intrinsic_capability, canonical_topic_allowed_capabilities, enforce_any_capability,
    enforce_capability, CapabilityPolicy, GrantedCapabilities, HostCallRecord,
    HostCapabilityRouter, MockHostRouter, NoopHostRouter,
};
pub use error::RuntimeError;
pub use limits::{value_memory_weight, value_stats, ResourceLimits};
pub use supervisor::{
    DispatchReport, MeshRuntime, ModuleFaultRecord, ModuleInstance, ModuleStatus,
    RuntimeSupervisor, StepReport,
};
pub use vm::{EventContext, Vm};
pub use widget::{
    instantiate_widget, project_widget, trigger_widget_action_on_vm, WidgetProjection,
    WidgetViewNode,
};
