use mesh_core::Value;

/// Per-module execution and memory resource limits enforced strictly by the MESH VM.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResourceLimits {
    /// Maximum bytecode instructions executed per invocation/quantum.
    pub max_fuel: u64,
    /// Maximum operand stack height.
    pub max_stack_depth: usize,
    /// Maximum nested function call frames.
    pub max_call_depth: usize,
    /// Maximum total live `Value` nodes (including string chunks, list elements, record fields, logs).
    pub max_heap_values: usize,
    /// Maximum structural nesting depth of any single runtime `Value`.
    pub max_value_depth: usize,
    /// Maximum distinct entries allowed in module/widget `state`.
    pub max_state_entries: usize,
    /// Maximum concurrent active/unawaited cooperative tasks.
    pub max_tasks: usize,
    /// Maximum buffered log entries retained per VM instance.
    pub max_log_entries: usize,
    /// Maximum buffered emitted events retained in local VM history.
    pub max_emitted_events: usize,
}

impl Default for ResourceLimits {
    fn default() -> Self {
        Self {
            max_fuel: 100_000,
            max_stack_depth: 1024,
            max_call_depth: 64,
            max_heap_values: 16_384,
            max_value_depth: 64,
            max_state_entries: 256,
            max_tasks: 64,
            max_log_entries: 512,
            max_emitted_events: 1024,
        }
    }
}

impl ResourceLimits {
    pub fn with_max_fuel(mut self, max_fuel: u64) -> Self {
        self.max_fuel = max_fuel;
        self
    }

    pub fn with_max_stack_depth(mut self, max_stack_depth: usize) -> Self {
        self.max_stack_depth = max_stack_depth;
        self
    }

    pub fn with_max_call_depth(mut self, max_call_depth: usize) -> Self {
        self.max_call_depth = max_call_depth;
        self
    }

    pub fn with_max_heap_values(mut self, max_heap_values: usize) -> Self {
        self.max_heap_values = max_heap_values;
        self
    }

    pub fn with_max_value_depth(mut self, max_value_depth: usize) -> Self {
        self.max_value_depth = max_value_depth;
        self
    }

    pub fn with_max_state_entries(mut self, max_state_entries: usize) -> Self {
        self.max_state_entries = max_state_entries;
        self
    }

    pub fn with_max_tasks(mut self, max_tasks: usize) -> Self {
        self.max_tasks = max_tasks;
        self
    }

    pub fn with_max_log_entries(mut self, max_log_entries: usize) -> Self {
        self.max_log_entries = max_log_entries;
        self
    }

    pub fn with_max_emitted_events(mut self, max_emitted_events: usize) -> Self {
        self.max_emitted_events = max_emitted_events;
        self
    }
}

/// Iteratively computes `(memory_weight, max_nesting_depth)` of a runtime `Value` on the heap
/// without using native call-stack recursion.
///
/// Uses saturating arithmetic and accounts for string bytes as well as record type/field key bytes.
#[inline]
pub fn value_stats(value: &Value) -> (usize, usize) {
    match value {
        Value::Int(_) | Value::Float(_) | Value::Bool(_) | Value::Unit | Value::Option(None) => {
            return (1, 1);
        }
        Value::String(s) => {
            return (1usize.saturating_add(s.len() / 256), 1);
        }
        _ => {}
    }
    let mut total_weight = 0usize;
    let mut max_depth = 1usize;
    let mut work: Vec<(&Value, usize)> = vec![(value, 1)];

    while let Some((cur, depth)) = work.pop() {
        if depth > max_depth {
            max_depth = depth;
        }
        match cur {
            Value::Int(_)
            | Value::Float(_)
            | Value::Bool(_)
            | Value::Unit
            | Value::Option(None) => {
                total_weight = total_weight.saturating_add(1);
            }
            Value::String(s) => {
                total_weight = total_weight.saturating_add(1).saturating_add(s.len() / 256);
            }
            Value::Option(Some(inner)) => {
                total_weight = total_weight.saturating_add(1);
                work.push((inner.as_ref(), depth.saturating_add(1)));
            }
            Value::List(items) => {
                total_weight = total_weight.saturating_add(1);
                let next_d = depth.saturating_add(1);
                for item in items {
                    work.push((item, next_d));
                }
            }
            Value::Record { type_name, fields } => {
                total_weight = total_weight
                    .saturating_add(1)
                    .saturating_add(type_name.len() / 256);
                let next_d = depth.saturating_add(1);
                for (k, v) in fields {
                    total_weight = total_weight.saturating_add(k.len() / 256);
                    work.push((v, next_d));
                }
            }
        }
    }

    (total_weight, max_depth)
}

/// Computes the deterministic heap value weight of a runtime `Value`.
///
/// Uses iterative traversal and saturating arithmetic so maliciously nested or large values
/// cannot overflow `usize` or the native thread stack.
pub fn value_memory_weight(value: &Value) -> usize {
    value_stats(value).0
}
