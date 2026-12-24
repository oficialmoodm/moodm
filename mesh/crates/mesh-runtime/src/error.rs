use std::fmt;

use mesh_bytecode::CodecError;
use mesh_core::Capability;

/// Structured runtime error returned by the MESH VM, capability enforcer,
/// resource limiter, widget projector, or supervisor.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RuntimeError {
    CapabilityDenied {
        capability: Capability,
        reason: String,
    },
    AuthoritativeTopicDenied {
        topic: String,
        reason: String,
    },
    FuelExhausted {
        executed: u64,
        max_fuel: u64,
    },
    StackOverflow {
        depth: usize,
        max_stack_depth: usize,
    },
    StackUnderflow,
    CallDepthExceeded {
        depth: usize,
        max_call_depth: usize,
    },
    MemoryLimitExceeded {
        used: usize,
        max: usize,
        kind: String,
    },
    TaskLimitExceeded {
        active: usize,
        max_tasks: usize,
    },
    DivisionByZero,
    InvalidPc {
        pc: u32,
        len: usize,
    },
    InvalidConstantIndex(u32),
    InvalidLocalIndex(u16),
    InvalidFunctionIndex(u16),
    MissingStateField(String),
    MissingField {
        type_name: String,
        field: String,
    },
    TypeMismatch {
        expected: String,
        found: String,
        op: String,
    },
    UnwrapNone,
    UnknownBuiltin(String),
    UnsupportedHostCall {
        module: String,
        func: String,
    },
    HostCallFailed {
        module: String,
        func: String,
        message: String,
    },
    CodecError(CodecError),
    ModuleNotFound(String),
    ModuleFaulted {
        module_id: String,
        reason: String,
    },
    WidgetNotFound {
        module_id: String,
        widget_name: String,
    },
    WidgetActionNotFound {
        module_id: String,
        widget_name: String,
        button: String,
    },
    TaskNotFound(u64),
    InvalidArgumentCount {
        callee: String,
        expected: usize,
        got: usize,
    },
    InvalidOperation(String),
}

impl fmt::Display for RuntimeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RuntimeError::CapabilityDenied { capability, reason } => {
                write!(f, "capability denied `{capability}`: {reason}")
            }
            RuntimeError::AuthoritativeTopicDenied { topic, reason } => {
                write!(f, "authoritative topic denied `{topic}`: {reason}")
            }
            RuntimeError::FuelExhausted { executed, max_fuel } => {
                write!(f, "instruction fuel exhausted ({executed}/{max_fuel})")
            }
            RuntimeError::StackOverflow {
                depth,
                max_stack_depth,
            } => {
                write!(
                    f,
                    "VM stack overflow (depth {depth}, max {max_stack_depth})"
                )
            }
            RuntimeError::StackUnderflow => write!(f, "VM stack underflow"),
            RuntimeError::CallDepthExceeded {
                depth,
                max_call_depth,
            } => {
                write!(
                    f,
                    "call stack depth exceeded ({depth}, max {max_call_depth})"
                )
            }
            RuntimeError::MemoryLimitExceeded { used, max, kind } => {
                write!(f, "memory limit exceeded for {kind} ({used} > {max})")
            }
            RuntimeError::TaskLimitExceeded { active, max_tasks } => {
                write!(f, "task limit exceeded ({active} active, max {max_tasks})")
            }
            RuntimeError::DivisionByZero => write!(f, "division or modulo by zero"),
            RuntimeError::InvalidPc { pc, len } => {
                write!(f, "invalid program counter {pc} (instruction len {len})")
            }
            RuntimeError::InvalidConstantIndex(idx) => {
                write!(f, "invalid constant pool index {idx}")
            }
            RuntimeError::InvalidLocalIndex(idx) => write!(f, "invalid local slot {idx}"),
            RuntimeError::InvalidFunctionIndex(idx) => write!(f, "invalid function index {idx}"),
            RuntimeError::MissingStateField(field) => {
                write!(f, "missing module/widget state field `{field}`")
            }
            RuntimeError::MissingField { type_name, field } => {
                write!(f, "record `{type_name}` has no field `{field}`")
            }
            RuntimeError::TypeMismatch {
                expected,
                found,
                op,
            } => {
                write!(
                    f,
                    "type mismatch in {op}: expected `{expected}`, found `{found}`"
                )
            }
            RuntimeError::UnwrapNone => write!(f, "attempted to unwrap `None` option"),
            RuntimeError::UnknownBuiltin(name) => write!(f, "unknown VM builtin `{name}`"),
            RuntimeError::UnsupportedHostCall { module, func } => {
                write!(f, "unsupported host capability call `{module}.{func}`")
            }
            RuntimeError::HostCallFailed {
                module,
                func,
                message,
            } => write!(f, "host call `{module}.{func}` failed: {message}"),
            RuntimeError::CodecError(err) => write!(f, "bytecode codec error: {err}"),
            RuntimeError::ModuleNotFound(id) => write!(f, "module `{id}` is not loaded"),
            RuntimeError::ModuleFaulted { module_id, reason } => {
                write!(f, "module `{module_id}` is faulted/quarantined: {reason}")
            }
            RuntimeError::WidgetNotFound {
                module_id,
                widget_name,
            } => {
                write!(
                    f,
                    "widget `{widget_name}` not found in module `{module_id}`"
                )
            }
            RuntimeError::WidgetActionNotFound {
                module_id,
                widget_name,
                button,
            } => write!(
                f,
                "widget action `{button}` not found on `{widget_name}` in module `{module_id}`"
            ),
            RuntimeError::TaskNotFound(id) => write!(f, "task #{id} not found"),
            RuntimeError::InvalidArgumentCount {
                callee,
                expected,
                got,
            } => write!(
                f,
                "invalid argument count for `{callee}`: expected {expected}, got {got}"
            ),
            RuntimeError::InvalidOperation(msg) => write!(f, "invalid VM operation: {msg}"),
        }
    }
}

impl std::error::Error for RuntimeError {}

impl From<CodecError> for RuntimeError {
    fn from(err: CodecError) -> Self {
        RuntimeError::CodecError(err)
    }
}
