use std::collections::BTreeMap;
use std::fmt;

use mesh_core::{sha256_bytes, Capability, Type, Value};

use crate::isa::{Instruction, OpCode};
use crate::module::{
    CompiledAction, CompiledFn, CompiledHandler, CompiledModule, CompiledStateField,
    CompiledStream, CompiledViewNode, CompiledViewProp, CompiledWidget, FORMAT_VERSION_V1,
    MESHB_MAGIC, SCHEMA_VERSION_V1,
};

const MAX_RECURSION_DEPTH: usize = 64;

/// Structured error returned when decoding or validating a `.meshb` binary artifact.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CodecError {
    InvalidMagic,
    UnsupportedVersion {
        format_version: u16,
        schema_version: u16,
    },
    UnexpectedEof,
    TrailingBytes(usize),
    InvalidUtf8,
    UnknownCapabilityId(u16),
    InvalidOpcode(u8),
    InvalidTag {
        kind: &'static str,
        tag: u8,
    },
    OutOfBoundsConstantIndex {
        index: u32,
        pool_len: usize,
    },
    OutOfBoundsFunctionIndex {
        index: u16,
        fn_count: usize,
    },
    OutOfBoundsJumpTarget {
        target: u32,
        instr_len: usize,
    },
    OutOfBoundsEntryPc {
        context: String,
        pc: u32,
        instr_len: usize,
    },
    RecursionLimitExceeded,
    LengthLimitExceeded(&'static str),
    ChecksumMismatch,
}

impl fmt::Display for CodecError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CodecError::InvalidMagic => write!(f, "invalid `.meshb` magic header"),
            CodecError::UnsupportedVersion {
                format_version,
                schema_version,
            } => write!(
                f,
                "unsupported `.meshb` version: format={format_version}, schema={schema_version}"
            ),
            CodecError::UnexpectedEof => write!(f, "unexpected end of `.meshb` buffer"),
            CodecError::TrailingBytes(n) => {
                write!(f, "unexpected {n} trailing byte(s) after `.meshb` payload")
            }
            CodecError::InvalidUtf8 => write!(f, "invalid UTF-8 string in `.meshb` payload"),
            CodecError::UnknownCapabilityId(id) => write!(f, "unknown capability id {id}"),
            CodecError::InvalidOpcode(op) => write!(f, "invalid bytecode opcode 0x{op:02x}"),
            CodecError::InvalidTag { kind, tag } => {
                write!(f, "invalid {kind} tag 0x{tag:02x}")
            }
            CodecError::OutOfBoundsConstantIndex { index, pool_len } => write!(
                f,
                "constant index {index} out of bounds (pool len {pool_len})"
            ),
            CodecError::OutOfBoundsFunctionIndex { index, fn_count } => write!(
                f,
                "function index {index} out of bounds (function count {fn_count})"
            ),
            CodecError::OutOfBoundsJumpTarget { target, instr_len } => write!(
                f,
                "jump target {target} out of bounds (instruction count {instr_len})"
            ),
            CodecError::OutOfBoundsEntryPc {
                context,
                pc,
                instr_len,
            } => write!(
                f,
                "{context} entry PC {pc} out of bounds (instruction count {instr_len})"
            ),
            CodecError::RecursionLimitExceeded => {
                write!(f, "maximum nesting depth exceeded while decoding `.meshb`")
            }
            CodecError::LengthLimitExceeded(ctx) => {
                write!(f, "length limit exceeded while encoding/decoding {ctx}")
            }
            CodecError::ChecksumMismatch => {
                write!(f, "`.meshb` SHA-256 integrity checksum mismatch")
            }
        }
    }
}

impl std::error::Error for CodecError {}

impl CompiledModule {
    /// Serializes this `CompiledModule` into the versioned `.meshb` v1 binary format
    /// with a trailing 32-byte SHA-256 integrity checksum.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut buf = Vec::with_capacity(256);

        // 1. Header
        buf.extend_from_slice(&MESHB_MAGIC);
        write_u16(&mut buf, self.format_version);
        write_u16(&mut buf, self.schema_version);
        write_u32(&mut buf, self.flags);
        write_str(&mut buf, &self.module_name);

        // 2. Capability manifest
        write_u32(&mut buf, self.capabilities.len() as u32);
        for cap in &self.capabilities {
            write_u16(&mut buf, cap.id());
        }

        // 3. Constant pool
        write_u32(&mut buf, self.constants.len() as u32);
        for val in &self.constants {
            write_value(&mut buf, val);
        }

        // 4. Functions table
        write_u32(&mut buf, self.functions.len() as u32);
        for func in &self.functions {
            write_str(&mut buf, &func.name);
            write_u16(&mut buf, func.params.len() as u16);
            for (pname, pty) in &func.params {
                write_str(&mut buf, pname);
                write_type(&mut buf, pty);
            }
            write_type(&mut buf, &func.return_type);
            write_u32(&mut buf, func.entry_pc);
            write_u16(&mut buf, func.local_count);
            write_u16(&mut buf, func.required_capabilities.len() as u16);
            for cap in &func.required_capabilities {
                write_u16(&mut buf, cap.id());
            }
        }

        // 5. Handlers table
        write_u32(&mut buf, self.handlers.len() as u32);
        for handler in &self.handlers {
            write_str(&mut buf, &handler.topic);
            write_str(&mut buf, &handler.param_name);
            write_type(&mut buf, &handler.param_type);
            write_u32(&mut buf, handler.entry_pc);
            write_u16(&mut buf, handler.local_count);
            write_u16(&mut buf, handler.required_capabilities.len() as u16);
            for cap in &handler.required_capabilities {
                write_u16(&mut buf, cap.id());
            }
        }

        // 6. Streams table
        write_u32(&mut buf, self.streams.len() as u32);
        for stream in &self.streams {
            write_str(&mut buf, &stream.name);
            write_type(&mut buf, &stream.element_type);
            write_u32(&mut buf, stream.init_pc);
            write_u16(&mut buf, stream.local_count);
        }

        // 7. Widgets table
        write_u32(&mut buf, self.widgets.len() as u32);
        for widget in &self.widgets {
            write_str(&mut buf, &widget.name);
            write_i64(&mut buf, widget.width);
            write_i64(&mut buf, widget.height);
            write_i64(&mut buf, widget.x);
            write_i64(&mut buf, widget.y);
            buf.push(if widget.always_on_top { 1 } else { 0 });

            write_u32(&mut buf, widget.state_fields.len() as u32);
            for sf in &widget.state_fields {
                write_str(&mut buf, &sf.name);
                write_type(&mut buf, &sf.ty);
                write_u32(&mut buf, sf.default_pc);
                write_u16(&mut buf, sf.local_count);
            }

            write_u32(&mut buf, widget.view.len() as u32);
            for node in &widget.view {
                write_view_node(&mut buf, node);
            }
        }

        // 8. Instruction stream
        write_u32(&mut buf, self.instructions.len() as u32);
        for instr in &self.instructions {
            write_instruction(&mut buf, instr);
        }

        // 9. Integrity checksum (SHA-256 over all preceding bytes)
        let digest = sha256_bytes(&buf);
        buf.extend_from_slice(&digest);
        buf
    }

    /// Decodes and strictly validates a `.meshb` v1 binary artifact.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self, CodecError> {
        if bytes.len() < 5 {
            return Err(CodecError::UnexpectedEof);
        }
        if bytes[0..5] != MESHB_MAGIC {
            return Err(CodecError::InvalidMagic);
        }
        if bytes.len() < 9 {
            return Err(CodecError::UnexpectedEof);
        }
        let format_version = u16::from_le_bytes([bytes[5], bytes[6]]);
        let schema_version = u16::from_le_bytes([bytes[7], bytes[8]]);
        if format_version != FORMAT_VERSION_V1 || schema_version != SCHEMA_VERSION_V1 {
            return Err(CodecError::UnsupportedVersion {
                format_version,
                schema_version,
            });
        }
        if bytes.len() < 9 + 32 {
            return Err(CodecError::UnexpectedEof);
        }

        let payload_end = bytes.len() - 32;
        let payload = &bytes[..payload_end];
        let expected_digest = &bytes[payload_end..];
        let actual_digest = sha256_bytes(payload);
        if actual_digest != expected_digest {
            return Err(CodecError::ChecksumMismatch);
        }

        let mut reader = ByteReader::new(&payload[9..]);
        let flags = reader.read_u32()?;
        let module_name = reader.read_str()?;

        // 2. Capabilities
        let cap_count = reader.read_u32()? as usize;
        if cap_count * 2 > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut capabilities = Vec::with_capacity(cap_count);
        for _ in 0..cap_count {
            capabilities.push(reader.read_capability()?);
        }

        // 3. Constant pool
        let const_count = reader.read_u32()? as usize;
        if const_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut constants = Vec::with_capacity(const_count);
        for _ in 0..const_count {
            constants.push(reader.read_value(0)?);
        }

        // 4. Functions
        let fn_count = reader.read_u32()? as usize;
        if fn_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut functions = Vec::with_capacity(fn_count);
        for _ in 0..fn_count {
            let name = reader.read_str()?;
            let param_count = reader.read_u16()? as usize;
            if param_count > reader.remaining() {
                return Err(CodecError::UnexpectedEof);
            }
            let mut params = Vec::with_capacity(param_count);
            for _ in 0..param_count {
                let pname = reader.read_str()?;
                let pty = reader.read_type(0)?;
                params.push((pname, pty));
            }
            let return_type = reader.read_type(0)?;
            let entry_pc = reader.read_u32()?;
            let local_count = reader.read_u16()?;
            let req_cap_count = reader.read_u16()? as usize;
            if req_cap_count * 2 > reader.remaining() {
                return Err(CodecError::UnexpectedEof);
            }
            let mut required_capabilities = Vec::with_capacity(req_cap_count);
            for _ in 0..req_cap_count {
                required_capabilities.push(reader.read_capability()?);
            }
            functions.push(CompiledFn {
                name,
                params,
                return_type,
                entry_pc,
                local_count,
                required_capabilities,
            });
        }

        // 5. Handlers
        let handler_count = reader.read_u32()? as usize;
        if handler_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut handlers = Vec::with_capacity(handler_count);
        for _ in 0..handler_count {
            let topic = reader.read_str()?;
            let param_name = reader.read_str()?;
            let param_type = reader.read_type(0)?;
            let entry_pc = reader.read_u32()?;
            let local_count = reader.read_u16()?;
            let req_cap_count = reader.read_u16()? as usize;
            if req_cap_count * 2 > reader.remaining() {
                return Err(CodecError::UnexpectedEof);
            }
            let mut required_capabilities = Vec::with_capacity(req_cap_count);
            for _ in 0..req_cap_count {
                required_capabilities.push(reader.read_capability()?);
            }
            handlers.push(CompiledHandler {
                topic,
                param_name,
                param_type,
                entry_pc,
                local_count,
                required_capabilities,
            });
        }

        // 6. Streams
        let stream_count = reader.read_u32()? as usize;
        if stream_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut streams = Vec::with_capacity(stream_count);
        for _ in 0..stream_count {
            let name = reader.read_str()?;
            let element_type = reader.read_type(0)?;
            let init_pc = reader.read_u32()?;
            let local_count = reader.read_u16()?;
            streams.push(CompiledStream {
                name,
                element_type,
                init_pc,
                local_count,
            });
        }

        // 7. Widgets
        let widget_count = reader.read_u32()? as usize;
        if widget_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut widgets = Vec::with_capacity(widget_count);
        for _ in 0..widget_count {
            let name = reader.read_str()?;
            let width = reader.read_i64()?;
            let height = reader.read_i64()?;
            let x = reader.read_i64()?;
            let y = reader.read_i64()?;
            let always_on_top = reader.read_bool("always_on_top")?;

            let sf_count = reader.read_u32()? as usize;
            if sf_count > reader.remaining() {
                return Err(CodecError::UnexpectedEof);
            }
            let mut state_fields = Vec::with_capacity(sf_count);
            for _ in 0..sf_count {
                let sf_name = reader.read_str()?;
                let ty = reader.read_type(0)?;
                let default_pc = reader.read_u32()?;
                let local_count = reader.read_u16()?;
                state_fields.push(CompiledStateField {
                    name: sf_name,
                    ty,
                    default_pc,
                    local_count,
                });
            }

            let view_count = reader.read_u32()? as usize;
            if view_count > reader.remaining() {
                return Err(CodecError::UnexpectedEof);
            }
            let mut view = Vec::with_capacity(view_count);
            for _ in 0..view_count {
                view.push(reader.read_view_node(0)?);
            }

            widgets.push(CompiledWidget {
                name,
                width,
                height,
                x,
                y,
                always_on_top,
                state_fields,
                view,
            });
        }

        // 8. Instructions
        let instr_count = reader.read_u32()? as usize;
        if instr_count > reader.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut instructions = Vec::with_capacity(instr_count);
        for _ in 0..instr_count {
            instructions.push(reader.read_instruction()?);
        }

        if reader.remaining() != 0 {
            return Err(CodecError::TrailingBytes(reader.remaining()));
        }

        let module = Self {
            format_version,
            schema_version,
            flags,
            module_name,
            capabilities,
            constants,
            functions,
            handlers,
            streams,
            widgets,
            instructions,
        };

        module.validate_indices()?;
        Ok(module)
    }

    /// Validates that all constant, function, jump, and entry-PC indices are in bounds.
    pub fn validate_indices(&self) -> Result<(), CodecError> {
        let instr_len = self.instructions.len();
        let const_len = self.constants.len();
        let fn_count = self.functions.len();

        for func in &self.functions {
            if (func.entry_pc as usize) >= instr_len {
                return Err(CodecError::OutOfBoundsEntryPc {
                    context: format!("function `{}`", func.name),
                    pc: func.entry_pc,
                    instr_len,
                });
            }
        }
        for handler in &self.handlers {
            if (handler.entry_pc as usize) >= instr_len {
                return Err(CodecError::OutOfBoundsEntryPc {
                    context: format!("handler `{}`", handler.topic),
                    pc: handler.entry_pc,
                    instr_len,
                });
            }
        }
        for stream in &self.streams {
            if (stream.init_pc as usize) >= instr_len {
                return Err(CodecError::OutOfBoundsEntryPc {
                    context: format!("stream `{}`", stream.name),
                    pc: stream.init_pc,
                    instr_len,
                });
            }
        }
        for widget in &self.widgets {
            for sf in &widget.state_fields {
                if (sf.default_pc as usize) >= instr_len {
                    return Err(CodecError::OutOfBoundsEntryPc {
                        context: format!("widget `{}` state `{}`", widget.name, sf.name),
                        pc: sf.default_pc,
                        instr_len,
                    });
                }
            }
            for node in &widget.view {
                validate_view_node_pcs(&widget.name, node, instr_len)?;
            }
        }

        for instr in &self.instructions {
            match instr {
                Instruction::PushConst(idx) if (*idx as usize) >= const_len => {
                    return Err(CodecError::OutOfBoundsConstantIndex {
                        index: *idx,
                        pool_len: const_len,
                    });
                }
                Instruction::CallFn(idx, _) | Instruction::SpawnTask(idx, _)
                    if (*idx as usize) >= fn_count =>
                {
                    return Err(CodecError::OutOfBoundsFunctionIndex {
                        index: *idx,
                        fn_count,
                    });
                }
                Instruction::Jump(pc) | Instruction::JumpIfFalse(pc)
                    if (*pc as usize) >= instr_len =>
                {
                    return Err(CodecError::OutOfBoundsJumpTarget {
                        target: *pc,
                        instr_len,
                    });
                }
                _ => {}
            }
        }

        Ok(())
    }
}

fn validate_view_node_pcs(
    widget_name: &str,
    node: &CompiledViewNode,
    instr_len: usize,
) -> Result<(), CodecError> {
    for prop in &node.props {
        if (prop.expr_pc as usize) >= instr_len {
            return Err(CodecError::OutOfBoundsEntryPc {
                context: format!(
                    "widget `{widget_name}` view `{}` prop `{}`",
                    node.kind, prop.name
                ),
                pc: prop.expr_pc,
                instr_len,
            });
        }
    }
    if let Some(act) = &node.action {
        if (act.entry_pc as usize) >= instr_len {
            return Err(CodecError::OutOfBoundsEntryPc {
                context: format!("widget `{widget_name}` view `{}` action", node.kind),
                pc: act.entry_pc,
                instr_len,
            });
        }
    }
    for child in &node.children {
        validate_view_node_pcs(widget_name, child, instr_len)?;
    }
    Ok(())
}

// ============================================================================
// Binary Writers
// ============================================================================

fn write_u16(buf: &mut Vec<u8>, v: u16) {
    buf.extend_from_slice(&v.to_le_bytes());
}

fn write_u32(buf: &mut Vec<u8>, v: u32) {
    buf.extend_from_slice(&v.to_le_bytes());
}

fn write_i64(buf: &mut Vec<u8>, v: i64) {
    buf.extend_from_slice(&v.to_le_bytes());
}

fn write_str(buf: &mut Vec<u8>, s: &str) {
    write_u32(buf, s.len() as u32);
    buf.extend_from_slice(s.as_bytes());
}

fn write_value(buf: &mut Vec<u8>, val: &Value) {
    match val {
        Value::Unit => buf.push(0),
        Value::Int(i) => {
            buf.push(1);
            write_i64(buf, *i);
        }
        Value::Float(f) => {
            buf.push(2);
            buf.extend_from_slice(&f.to_bits().to_le_bytes());
        }
        Value::Bool(b) => {
            buf.push(3);
            buf.push(if *b { 1 } else { 0 });
        }
        Value::String(s) => {
            buf.push(4);
            write_str(buf, s);
        }
        Value::Option(None) => {
            buf.push(5);
            buf.push(0);
        }
        Value::Option(Some(inner)) => {
            buf.push(5);
            buf.push(1);
            write_value(buf, inner);
        }
        Value::List(items) => {
            buf.push(6);
            write_u32(buf, items.len() as u32);
            for item in items {
                write_value(buf, item);
            }
        }
        Value::Record { type_name, fields } => {
            buf.push(7);
            write_str(buf, type_name);
            write_u32(buf, fields.len() as u32);
            for (k, v) in fields {
                write_str(buf, k);
                write_value(buf, v);
            }
        }
    }
}

fn write_type(buf: &mut Vec<u8>, ty: &Type) {
    match ty {
        Type::Int => buf.push(0),
        Type::Float => buf.push(1),
        Type::Bool => buf.push(2),
        Type::String => buf.push(3),
        Type::Unit => buf.push(4),
        Type::Option(inner) => {
            buf.push(5);
            write_type(buf, inner);
        }
        Type::List(inner) => {
            buf.push(6);
            write_type(buf, inner);
        }
        Type::Record(name, fields) => {
            buf.push(7);
            write_str(buf, name);
            write_u32(buf, fields.len() as u32);
            for (k, v) in fields {
                write_str(buf, k);
                write_type(buf, v);
            }
        }
        Type::Stream(inner) => {
            buf.push(8);
            write_type(buf, inner);
        }
        Type::Function(params, ret) => {
            buf.push(9);
            write_u16(buf, params.len() as u16);
            for p in params {
                write_type(buf, p);
            }
            write_type(buf, ret);
        }
        Type::Named(name) => {
            buf.push(10);
            write_str(buf, name);
        }
    }
}

fn write_view_node(buf: &mut Vec<u8>, node: &CompiledViewNode) {
    write_str(buf, &node.kind);
    write_u32(buf, node.props.len() as u32);
    for prop in &node.props {
        write_str(buf, &prop.name);
        write_u32(buf, prop.expr_pc);
        write_u16(buf, prop.local_count);
    }
    match &node.action {
        None => buf.push(0),
        Some(act) => {
            buf.push(1);
            write_u32(buf, act.entry_pc);
            write_u16(buf, act.local_count);
        }
    }
    write_u32(buf, node.children.len() as u32);
    for child in &node.children {
        write_view_node(buf, child);
    }
}

fn write_instruction(buf: &mut Vec<u8>, instr: &Instruction) {
    buf.push(instr.opcode().tag());
    match instr {
        Instruction::PushConst(idx) => write_u32(buf, *idx),
        Instruction::Pop
        | Instruction::Dup
        | Instruction::Add
        | Instruction::Sub
        | Instruction::Mul
        | Instruction::Div
        | Instruction::Mod
        | Instruction::Neg
        | Instruction::Eq
        | Instruction::Ne
        | Instruction::Lt
        | Instruction::Le
        | Instruction::Gt
        | Instruction::Ge
        | Instruction::Not
        | Instruction::And
        | Instruction::Or
        | Instruction::Return
        | Instruction::MakeSome
        | Instruction::MakeNone
        | Instruction::IsSome
        | Instruction::UnwrapOption
        | Instruction::AwaitTask
        | Instruction::Halt => {}
        Instruction::LoadLocal(slot) | Instruction::StoreLocal(slot) => write_u16(buf, *slot),
        Instruction::LoadState(field) | Instruction::StoreState(field) => write_str(buf, field),
        Instruction::Jump(pc) | Instruction::JumpIfFalse(pc) => write_u32(buf, *pc),
        Instruction::CallFn(idx, argc) | Instruction::SpawnTask(idx, argc) => {
            write_u16(buf, *idx);
            buf.push(*argc);
        }
        Instruction::MakeList(len) => write_u16(buf, *len),
        Instruction::MakeRecord(type_name, fields) => {
            write_str(buf, type_name);
            write_u16(buf, fields.len() as u16);
            for field in fields {
                write_str(buf, field);
            }
        }
        Instruction::GetField(field) => write_str(buf, field),
        Instruction::EmitEvent(topic) => write_str(buf, topic),
        Instruction::CallCapability {
            cap,
            module,
            func,
            argc,
        } => {
            write_u16(buf, cap.map(|c| c.id()).unwrap_or(0));
            write_str(buf, module);
            write_str(buf, func);
            buf.push(*argc);
        }
        Instruction::CallBuiltin { name, argc } => {
            write_str(buf, name);
            buf.push(*argc);
        }
    }
}

// ============================================================================
// Bounds-Checked Binary Reader
// ============================================================================

struct ByteReader<'a> {
    data: &'a [u8],
    pos: usize,
}

impl<'a> ByteReader<'a> {
    fn new(data: &'a [u8]) -> Self {
        Self { data, pos: 0 }
    }

    fn remaining(&self) -> usize {
        self.data.len().saturating_sub(self.pos)
    }

    fn read_bytes(&mut self, len: usize) -> Result<&'a [u8], CodecError> {
        let end = self.pos.checked_add(len).ok_or(CodecError::UnexpectedEof)?;
        if end > self.data.len() {
            return Err(CodecError::UnexpectedEof);
        }
        let slice = &self.data[self.pos..end];
        self.pos = end;
        Ok(slice)
    }

    fn read_u8(&mut self) -> Result<u8, CodecError> {
        let slice = self.read_bytes(1)?;
        Ok(slice[0])
    }

    fn read_bool(&mut self, kind: &'static str) -> Result<bool, CodecError> {
        match self.read_u8()? {
            0 => Ok(false),
            1 => Ok(true),
            tag => Err(CodecError::InvalidTag { kind, tag }),
        }
    }

    fn read_u16(&mut self) -> Result<u16, CodecError> {
        let slice = self.read_bytes(2)?;
        Ok(u16::from_le_bytes([slice[0], slice[1]]))
    }

    fn read_u32(&mut self) -> Result<u32, CodecError> {
        let slice = self.read_bytes(4)?;
        Ok(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
    }

    fn read_i64(&mut self) -> Result<i64, CodecError> {
        let slice = self.read_bytes(8)?;
        Ok(i64::from_le_bytes([
            slice[0], slice[1], slice[2], slice[3], slice[4], slice[5], slice[6], slice[7],
        ]))
    }

    fn read_u64(&mut self) -> Result<u64, CodecError> {
        let slice = self.read_bytes(8)?;
        Ok(u64::from_le_bytes([
            slice[0], slice[1], slice[2], slice[3], slice[4], slice[5], slice[6], slice[7],
        ]))
    }

    fn read_str(&mut self) -> Result<String, CodecError> {
        let len = self.read_u32()? as usize;
        let bytes = self.read_bytes(len)?;
        std::str::from_utf8(bytes)
            .map(str::to_string)
            .map_err(|_| CodecError::InvalidUtf8)
    }

    fn read_capability(&mut self) -> Result<Capability, CodecError> {
        let id = self.read_u16()?;
        Capability::from_id(id).ok_or(CodecError::UnknownCapabilityId(id))
    }

    fn read_value(&mut self, depth: usize) -> Result<Value, CodecError> {
        if depth > MAX_RECURSION_DEPTH {
            return Err(CodecError::RecursionLimitExceeded);
        }
        let tag = self.read_u8()?;
        match tag {
            0 => Ok(Value::Unit),
            1 => Ok(Value::Int(self.read_i64()?)),
            2 => Ok(Value::Float(f64::from_bits(self.read_u64()?))),
            3 => Ok(Value::Bool(self.read_bool("Value::Bool")?)),
            4 => Ok(Value::String(self.read_str()?)),
            5 => {
                let present = self.read_bool("Value::Option")?;
                if present {
                    Ok(Value::Option(Some(Box::new(self.read_value(depth + 1)?))))
                } else {
                    Ok(Value::Option(None))
                }
            }
            6 => {
                let count = self.read_u32()? as usize;
                if count > self.remaining() {
                    return Err(CodecError::UnexpectedEof);
                }
                let mut items = Vec::with_capacity(count);
                for _ in 0..count {
                    items.push(self.read_value(depth + 1)?);
                }
                Ok(Value::List(items))
            }
            7 => {
                let type_name = self.read_str()?;
                let count = self.read_u32()? as usize;
                if count > self.remaining() {
                    return Err(CodecError::UnexpectedEof);
                }
                let mut fields = BTreeMap::new();
                for _ in 0..count {
                    let k = self.read_str()?;
                    let v = self.read_value(depth + 1)?;
                    fields.insert(k, v);
                }
                Ok(Value::Record { type_name, fields })
            }
            _ => Err(CodecError::InvalidTag { kind: "Value", tag }),
        }
    }

    fn read_type(&mut self, depth: usize) -> Result<Type, CodecError> {
        if depth > MAX_RECURSION_DEPTH {
            return Err(CodecError::RecursionLimitExceeded);
        }
        let tag = self.read_u8()?;
        match tag {
            0 => Ok(Type::Int),
            1 => Ok(Type::Float),
            2 => Ok(Type::Bool),
            3 => Ok(Type::String),
            4 => Ok(Type::Unit),
            5 => Ok(Type::Option(Box::new(self.read_type(depth + 1)?))),
            6 => Ok(Type::List(Box::new(self.read_type(depth + 1)?))),
            7 => {
                let name = self.read_str()?;
                let count = self.read_u32()? as usize;
                if count > self.remaining() {
                    return Err(CodecError::UnexpectedEof);
                }
                let mut fields = Vec::with_capacity(count);
                for _ in 0..count {
                    let fname = self.read_str()?;
                    let fty = self.read_type(depth + 1)?;
                    fields.push((fname, fty));
                }
                Ok(Type::Record(name, fields))
            }
            8 => Ok(Type::Stream(Box::new(self.read_type(depth + 1)?))),
            9 => {
                let count = self.read_u16()? as usize;
                if count > self.remaining() {
                    return Err(CodecError::UnexpectedEof);
                }
                let mut params = Vec::with_capacity(count);
                for _ in 0..count {
                    params.push(self.read_type(depth + 1)?);
                }
                let ret = Box::new(self.read_type(depth + 1)?);
                Ok(Type::Function(params, ret))
            }
            10 => Ok(Type::Named(self.read_str()?)),
            _ => Err(CodecError::InvalidTag { kind: "Type", tag }),
        }
    }

    fn read_view_node(&mut self, depth: usize) -> Result<CompiledViewNode, CodecError> {
        if depth > MAX_RECURSION_DEPTH {
            return Err(CodecError::RecursionLimitExceeded);
        }
        let kind = self.read_str()?;
        let prop_count = self.read_u32()? as usize;
        if prop_count > self.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut props = Vec::with_capacity(prop_count);
        for _ in 0..prop_count {
            let name = self.read_str()?;
            let expr_pc = self.read_u32()?;
            let local_count = self.read_u16()?;
            props.push(CompiledViewProp {
                name,
                expr_pc,
                local_count,
            });
        }
        let action = if self.read_bool("ViewAction")? {
            let entry_pc = self.read_u32()?;
            let local_count = self.read_u16()?;
            Some(CompiledAction {
                entry_pc,
                local_count,
            })
        } else {
            None
        };
        let child_count = self.read_u32()? as usize;
        if child_count > self.remaining() {
            return Err(CodecError::UnexpectedEof);
        }
        let mut children = Vec::with_capacity(child_count);
        for _ in 0..child_count {
            children.push(self.read_view_node(depth + 1)?);
        }
        Ok(CompiledViewNode {
            kind,
            props,
            action,
            children,
        })
    }

    fn read_instruction(&mut self) -> Result<Instruction, CodecError> {
        let raw_op = self.read_u8()?;
        let op = OpCode::from_u8(raw_op).ok_or(CodecError::InvalidOpcode(raw_op))?;
        Ok(match op {
            OpCode::PushConst => Instruction::PushConst(self.read_u32()?),
            OpCode::Pop => Instruction::Pop,
            OpCode::Dup => Instruction::Dup,
            OpCode::LoadLocal => Instruction::LoadLocal(self.read_u16()?),
            OpCode::StoreLocal => Instruction::StoreLocal(self.read_u16()?),
            OpCode::LoadState => Instruction::LoadState(self.read_str()?),
            OpCode::StoreState => Instruction::StoreState(self.read_str()?),
            OpCode::Add => Instruction::Add,
            OpCode::Sub => Instruction::Sub,
            OpCode::Mul => Instruction::Mul,
            OpCode::Div => Instruction::Div,
            OpCode::Mod => Instruction::Mod,
            OpCode::Neg => Instruction::Neg,
            OpCode::Eq => Instruction::Eq,
            OpCode::Ne => Instruction::Ne,
            OpCode::Lt => Instruction::Lt,
            OpCode::Le => Instruction::Le,
            OpCode::Gt => Instruction::Gt,
            OpCode::Ge => Instruction::Ge,
            OpCode::Not => Instruction::Not,
            OpCode::And => Instruction::And,
            OpCode::Or => Instruction::Or,
            OpCode::Jump => Instruction::Jump(self.read_u32()?),
            OpCode::JumpIfFalse => Instruction::JumpIfFalse(self.read_u32()?),
            OpCode::CallFn => Instruction::CallFn(self.read_u16()?, self.read_u8()?),
            OpCode::Return => Instruction::Return,
            OpCode::MakeSome => Instruction::MakeSome,
            OpCode::MakeNone => Instruction::MakeNone,
            OpCode::IsSome => Instruction::IsSome,
            OpCode::UnwrapOption => Instruction::UnwrapOption,
            OpCode::MakeList => Instruction::MakeList(self.read_u16()?),
            OpCode::MakeRecord => {
                let type_name = self.read_str()?;
                let field_count = self.read_u16()? as usize;
                if field_count > self.remaining() {
                    return Err(CodecError::UnexpectedEof);
                }
                let mut fields = Vec::with_capacity(field_count);
                for _ in 0..field_count {
                    fields.push(self.read_str()?);
                }
                Instruction::MakeRecord(type_name, fields)
            }
            OpCode::GetField => Instruction::GetField(self.read_str()?),
            OpCode::EmitEvent => Instruction::EmitEvent(self.read_str()?),
            OpCode::SpawnTask => Instruction::SpawnTask(self.read_u16()?, self.read_u8()?),
            OpCode::AwaitTask => Instruction::AwaitTask,
            OpCode::CallCapability => {
                let cap_id = self.read_u16()?;
                let cap = if cap_id == 0 {
                    None
                } else {
                    Some(
                        Capability::from_id(cap_id)
                            .ok_or(CodecError::UnknownCapabilityId(cap_id))?,
                    )
                };
                let module = self.read_str()?;
                let func = self.read_str()?;
                let argc = self.read_u8()?;
                Instruction::CallCapability {
                    cap,
                    module,
                    func,
                    argc,
                }
            }
            OpCode::CallBuiltin => {
                let name = self.read_str()?;
                let argc = self.read_u8()?;
                Instruction::CallBuiltin { name, argc }
            }
            OpCode::Halt => Instruction::Halt,
        })
    }
}
