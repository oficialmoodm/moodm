use std::fmt;

use mesh_core::Capability;

/// Single-byte binary opcode tags for the `.meshb` v1 instruction set.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum OpCode {
    PushConst = 0x01,
    Pop = 0x02,
    Dup = 0x03,
    LoadLocal = 0x04,
    StoreLocal = 0x05,
    LoadState = 0x06,
    StoreState = 0x07,

    Add = 0x10,
    Sub = 0x11,
    Mul = 0x12,
    Div = 0x13,
    Mod = 0x14,
    Neg = 0x15,

    Eq = 0x16,
    Ne = 0x17,
    Lt = 0x18,
    Le = 0x19,
    Gt = 0x1A,
    Ge = 0x1B,

    Not = 0x1C,
    And = 0x1D,
    Or = 0x1E,

    Jump = 0x20,
    JumpIfFalse = 0x21,
    CallFn = 0x22,
    Return = 0x23,

    MakeSome = 0x24,
    MakeNone = 0x25,
    IsSome = 0x26,
    UnwrapOption = 0x27,
    MakeList = 0x28,
    MakeRecord = 0x29,
    GetField = 0x2A,

    EmitEvent = 0x2B,
    SpawnTask = 0x2C,
    AwaitTask = 0x2D,

    CallCapability = 0x2E,
    CallBuiltin = 0x2F,

    Halt = 0xFF,
}

impl OpCode {
    pub fn from_u8(byte: u8) -> Option<Self> {
        match byte {
            0x01 => Some(OpCode::PushConst),
            0x02 => Some(OpCode::Pop),
            0x03 => Some(OpCode::Dup),
            0x04 => Some(OpCode::LoadLocal),
            0x05 => Some(OpCode::StoreLocal),
            0x06 => Some(OpCode::LoadState),
            0x07 => Some(OpCode::StoreState),

            0x10 => Some(OpCode::Add),
            0x11 => Some(OpCode::Sub),
            0x12 => Some(OpCode::Mul),
            0x13 => Some(OpCode::Div),
            0x14 => Some(OpCode::Mod),
            0x15 => Some(OpCode::Neg),

            0x16 => Some(OpCode::Eq),
            0x17 => Some(OpCode::Ne),
            0x18 => Some(OpCode::Lt),
            0x19 => Some(OpCode::Le),
            0x1A => Some(OpCode::Gt),
            0x1B => Some(OpCode::Ge),

            0x1C => Some(OpCode::Not),
            0x1D => Some(OpCode::And),
            0x1E => Some(OpCode::Or),

            0x20 => Some(OpCode::Jump),
            0x21 => Some(OpCode::JumpIfFalse),
            0x22 => Some(OpCode::CallFn),
            0x23 => Some(OpCode::Return),

            0x24 => Some(OpCode::MakeSome),
            0x25 => Some(OpCode::MakeNone),
            0x26 => Some(OpCode::IsSome),
            0x27 => Some(OpCode::UnwrapOption),
            0x28 => Some(OpCode::MakeList),
            0x29 => Some(OpCode::MakeRecord),
            0x2A => Some(OpCode::GetField),

            0x2B => Some(OpCode::EmitEvent),
            0x2C => Some(OpCode::SpawnTask),
            0x2D => Some(OpCode::AwaitTask),

            0x2E => Some(OpCode::CallCapability),
            0x2F => Some(OpCode::CallBuiltin),

            0xFF => Some(OpCode::Halt),
            _ => None,
        }
    }

    pub fn tag(self) -> u8 {
        self as u8
    }
}

/// Decoded MESH VM instruction with typed operands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Instruction {
    // Constants & stack ops
    PushConst(u32),
    Pop,
    Dup,

    // Locals & module/widget state
    LoadLocal(u16),
    StoreLocal(u16),
    LoadState(String),
    StoreState(String),

    // Arithmetic
    Add,
    Sub,
    Mul,
    Div,
    Mod,
    Neg,

    // Comparisons
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,

    // Logic
    Not,
    And,
    Or,

    // Control flow
    Jump(u32),
    JumpIfFalse(u32),
    CallFn(u16, u8),
    Return,

    // Structured values
    MakeSome,
    MakeNone,
    IsSome,
    UnwrapOption,
    MakeList(u16),
    MakeRecord(String, Vec<String>),
    GetField(String),

    // Reactive & async ops
    EmitEvent(String),
    SpawnTask(u16, u8),
    AwaitTask,

    // Capability-checked host invocation & pure builtins
    CallCapability {
        cap: Option<Capability>,
        module: String,
        func: String,
        argc: u8,
    },
    CallBuiltin {
        name: String,
        argc: u8,
    },

    Halt,
}

impl Instruction {
    pub fn opcode(&self) -> OpCode {
        match self {
            Instruction::PushConst(_) => OpCode::PushConst,
            Instruction::Pop => OpCode::Pop,
            Instruction::Dup => OpCode::Dup,
            Instruction::LoadLocal(_) => OpCode::LoadLocal,
            Instruction::StoreLocal(_) => OpCode::StoreLocal,
            Instruction::LoadState(_) => OpCode::LoadState,
            Instruction::StoreState(_) => OpCode::StoreState,
            Instruction::Add => OpCode::Add,
            Instruction::Sub => OpCode::Sub,
            Instruction::Mul => OpCode::Mul,
            Instruction::Div => OpCode::Div,
            Instruction::Mod => OpCode::Mod,
            Instruction::Neg => OpCode::Neg,
            Instruction::Eq => OpCode::Eq,
            Instruction::Ne => OpCode::Ne,
            Instruction::Lt => OpCode::Lt,
            Instruction::Le => OpCode::Le,
            Instruction::Gt => OpCode::Gt,
            Instruction::Ge => OpCode::Ge,
            Instruction::Not => OpCode::Not,
            Instruction::And => OpCode::And,
            Instruction::Or => OpCode::Or,
            Instruction::Jump(_) => OpCode::Jump,
            Instruction::JumpIfFalse(_) => OpCode::JumpIfFalse,
            Instruction::CallFn(_, _) => OpCode::CallFn,
            Instruction::Return => OpCode::Return,
            Instruction::MakeSome => OpCode::MakeSome,
            Instruction::MakeNone => OpCode::MakeNone,
            Instruction::IsSome => OpCode::IsSome,
            Instruction::UnwrapOption => OpCode::UnwrapOption,
            Instruction::MakeList(_) => OpCode::MakeList,
            Instruction::MakeRecord(_, _) => OpCode::MakeRecord,
            Instruction::GetField(_) => OpCode::GetField,
            Instruction::EmitEvent(_) => OpCode::EmitEvent,
            Instruction::SpawnTask(_, _) => OpCode::SpawnTask,
            Instruction::AwaitTask => OpCode::AwaitTask,
            Instruction::CallCapability { .. } => OpCode::CallCapability,
            Instruction::CallBuiltin { .. } => OpCode::CallBuiltin,
            Instruction::Halt => OpCode::Halt,
        }
    }
}

impl fmt::Display for Instruction {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Instruction::PushConst(idx) => write!(f, "PushConst({idx})"),
            Instruction::Pop => write!(f, "Pop"),
            Instruction::Dup => write!(f, "Dup"),
            Instruction::LoadLocal(slot) => write!(f, "LoadLocal({slot})"),
            Instruction::StoreLocal(slot) => write!(f, "StoreLocal({slot})"),
            Instruction::LoadState(field) => write!(f, "LoadState(\"{field}\")"),
            Instruction::StoreState(field) => write!(f, "StoreState(\"{field}\")"),
            Instruction::Add => write!(f, "Add"),
            Instruction::Sub => write!(f, "Sub"),
            Instruction::Mul => write!(f, "Mul"),
            Instruction::Div => write!(f, "Div"),
            Instruction::Mod => write!(f, "Mod"),
            Instruction::Neg => write!(f, "Neg"),
            Instruction::Eq => write!(f, "Eq"),
            Instruction::Ne => write!(f, "Ne"),
            Instruction::Lt => write!(f, "Lt"),
            Instruction::Le => write!(f, "Le"),
            Instruction::Gt => write!(f, "Gt"),
            Instruction::Ge => write!(f, "Ge"),
            Instruction::Not => write!(f, "Not"),
            Instruction::And => write!(f, "And"),
            Instruction::Or => write!(f, "Or"),
            Instruction::Jump(pc) => write!(f, "Jump({pc})"),
            Instruction::JumpIfFalse(pc) => write!(f, "JumpIfFalse({pc})"),
            Instruction::CallFn(idx, argc) => write!(f, "CallFn(fn#{idx}, argc={argc})"),
            Instruction::Return => write!(f, "Return"),
            Instruction::MakeSome => write!(f, "MakeSome"),
            Instruction::MakeNone => write!(f, "MakeNone"),
            Instruction::IsSome => write!(f, "IsSome"),
            Instruction::UnwrapOption => write!(f, "UnwrapOption"),
            Instruction::MakeList(len) => write!(f, "MakeList({len})"),
            Instruction::MakeRecord(name, fields) => {
                write!(f, "MakeRecord({name}, [{}])", fields.join(", "))
            }
            Instruction::GetField(field) => write!(f, "GetField(\"{field}\")"),
            Instruction::EmitEvent(topic) => write!(f, "EmitEvent(\"{topic}\")"),
            Instruction::SpawnTask(idx, argc) => write!(f, "SpawnTask(fn#{idx}, argc={argc})"),
            Instruction::AwaitTask => write!(f, "AwaitTask"),
            Instruction::CallCapability {
                cap,
                module,
                func,
                argc,
            } => {
                let cap_str = cap.map(|c| c.as_str()).unwrap_or("none");
                write!(
                    f,
                    "CallCapability(cap={cap_str}, target={module}.{func}, argc={argc})"
                )
            }
            Instruction::CallBuiltin { name, argc } => {
                write!(f, "CallBuiltin({name}, argc={argc})")
            }
            Instruction::Halt => write!(f, "Halt"),
        }
    }
}
