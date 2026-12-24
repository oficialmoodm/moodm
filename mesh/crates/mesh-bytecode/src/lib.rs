//! MESH bytecode ISA, `.meshb` v1 binary codec, IR-to-bytecode compiler, and disassembler.

pub mod codec;
pub mod compiler;
pub mod disasm;
pub mod isa;
pub mod module;

pub use codec::CodecError;
pub use compiler::{
    compile_ir_to_bytecode, compile_source_to_bytecode, compile_source_to_bytecode_with_registry,
    CompileBytecodeError,
};
pub use disasm::disassemble;
pub use isa::{Instruction, OpCode};
pub use module::{
    CompiledAction, CompiledFn, CompiledHandler, CompiledModule, CompiledStateField,
    CompiledStream, CompiledViewNode, CompiledViewProp, CompiledWidget, FORMAT_VERSION_V1,
    MESHB_MAGIC, SCHEMA_VERSION_V1,
};
