use mesh_core::{Capability, Type, Value};

use crate::isa::Instruction;

pub const MESHB_MAGIC: [u8; 5] = *b"MESHB";
pub const FORMAT_VERSION_V1: u16 = 1;
pub const SCHEMA_VERSION_V1: u16 = 1;

/// Compiled `.meshb` module artifact containing metadata tables, capability manifest,
/// constant pool, and flat instruction stream.
#[derive(Debug, Clone, PartialEq)]
pub struct CompiledModule {
    pub format_version: u16,
    pub schema_version: u16,
    pub flags: u32,
    pub module_name: String,
    pub capabilities: Vec<Capability>,
    pub constants: Vec<Value>,
    pub functions: Vec<CompiledFn>,
    pub handlers: Vec<CompiledHandler>,
    pub streams: Vec<CompiledStream>,
    pub widgets: Vec<CompiledWidget>,
    pub instructions: Vec<Instruction>,
}

impl CompiledModule {
    pub fn new(module_name: impl Into<String>) -> Self {
        Self {
            format_version: FORMAT_VERSION_V1,
            schema_version: SCHEMA_VERSION_V1,
            flags: 0,
            module_name: module_name.into(),
            capabilities: Vec::new(),
            constants: Vec::new(),
            functions: Vec::new(),
            handlers: Vec::new(),
            streams: Vec::new(),
            widgets: Vec::new(),
            instructions: Vec::new(),
        }
    }

    pub fn has_capability(&self, cap: Capability) -> bool {
        self.capabilities.contains(&cap)
    }

    pub fn find_function(&self, name: &str) -> Option<(u16, &CompiledFn)> {
        self.functions
            .iter()
            .enumerate()
            .find(|(_, f)| f.name == name)
            .map(|(i, f)| (i as u16, f))
    }

    pub fn handlers_for_topic<'a>(
        &'a self,
        topic: &'a str,
    ) -> impl Iterator<Item = &'a CompiledHandler> + 'a {
        self.handlers.iter().filter(move |h| h.topic == topic)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledFn {
    pub name: String,
    pub params: Vec<(String, Type)>,
    pub return_type: Type,
    pub entry_pc: u32,
    pub local_count: u16,
    pub required_capabilities: Vec<Capability>,
}

impl CompiledFn {
    pub fn arity(&self) -> usize {
        self.params.len()
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledHandler {
    pub topic: String,
    pub param_name: String,
    pub param_type: Type,
    pub entry_pc: u32,
    pub local_count: u16,
    pub required_capabilities: Vec<Capability>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledStream {
    pub name: String,
    pub element_type: Type,
    pub init_pc: u32,
    pub local_count: u16,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledWidget {
    pub name: String,
    pub width: i64,
    pub height: i64,
    pub x: i64,
    pub y: i64,
    pub always_on_top: bool,
    pub state_fields: Vec<CompiledStateField>,
    pub view: Vec<CompiledViewNode>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledStateField {
    pub name: String,
    pub ty: Type,
    pub default_pc: u32,
    pub local_count: u16,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledViewProp {
    pub name: String,
    pub expr_pc: u32,
    pub local_count: u16,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CompiledAction {
    pub entry_pc: u32,
    pub local_count: u16,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CompiledViewNode {
    pub kind: String,
    pub props: Vec<CompiledViewProp>,
    pub action: Option<CompiledAction>,
    pub children: Vec<CompiledViewNode>,
}
