use mesh_core::{Capability, Span, Type};

use crate::ast::{BinaryOp, UnaryOp};

/// Lowered, typechecked, capability-verified Intermediate Representation of a MESH module.
#[derive(Debug, Clone, PartialEq)]
pub struct TypedModule {
    pub name: String,
    pub imports: Vec<String>,
    pub capabilities: Vec<Capability>,
    pub records: Vec<IrRecord>,
    pub functions: Vec<IrFunction>,
    pub streams: Vec<IrStream>,
    pub handlers: Vec<IrHandler>,
    pub widgets: Vec<IrWidget>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrRecord {
    pub name: String,
    pub fields: Vec<(String, Type)>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrFunction {
    pub name: String,
    pub params: Vec<(String, Type)>,
    pub return_type: Type,
    pub body: IrBlock,
    pub required_capabilities: Vec<Capability>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrStream {
    pub name: String,
    pub element_type: Type,
    pub init: IrExpr,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrHandler {
    pub topic: String,
    pub param_name: String,
    pub param_type: Type,
    pub body: IrBlock,
    pub required_capabilities: Vec<Capability>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrWidget {
    pub name: String,
    pub width: i64,
    pub height: i64,
    pub x: i64,
    pub y: i64,
    pub always_on_top: bool,
    pub state_fields: Vec<IrStateField>,
    pub view: Vec<IrViewNode>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrStateField {
    pub name: String,
    pub ty: Type,
    pub default: IrExpr,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrViewNode {
    pub kind: String,
    pub props: Vec<(String, IrExpr)>,
    pub action: Option<IrBlock>,
    pub children: Vec<IrViewNode>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrBlock {
    pub stmts: Vec<IrStmt>,
    pub tail: Option<Box<IrExpr>>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum IrAssignTarget {
    Var(String),
    StateField(String),
}

#[derive(Debug, Clone, PartialEq)]
pub enum IrStmt {
    Let {
        name: String,
        ty: Type,
        value: IrExpr,
    },
    Assign {
        target: IrAssignTarget,
        value: IrExpr,
    },
    Return(Option<IrExpr>),
    Emit {
        topic: String,
        payload: IrExpr,
        payload_type: Type,
    },
    If {
        cond: IrExpr,
        then_block: Box<IrBlock>,
        else_block: Option<Box<IrBlock>>,
    },
    Expr(IrExpr),
}

#[derive(Debug, Clone, PartialEq)]
pub enum IrCallee {
    Local(String),
    Builtin {
        name: String,
    },
    HostCapability {
        module: String,
        func: String,
        capability: Option<Capability>,
    },
}

#[derive(Debug, Clone, PartialEq)]
pub struct IrExpr {
    pub kind: IrExprKind,
    pub ty: Type,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub enum IrExprKind {
    Int(i64),
    Float(f64),
    Bool(bool),
    String(String),
    Unit,
    Tuple(Vec<IrExpr>),
    Some(Box<IrExpr>),
    None,
    Var(String),
    StateField(String),
    List(Vec<IrExpr>),
    RecordInit {
        type_name: String,
        fields: Vec<(String, IrExpr)>,
    },
    FieldAccess {
        object: Box<IrExpr>,
        field: String,
    },
    Call {
        callee: IrCallee,
        args: Vec<IrExpr>,
    },
    Unary {
        op: UnaryOp,
        expr: Box<IrExpr>,
    },
    Binary {
        op: BinaryOp,
        left: Box<IrExpr>,
        right: Box<IrExpr>,
    },
    If {
        cond: Box<IrExpr>,
        then_block: Box<IrBlock>,
        else_block: Option<Box<IrBlock>>,
    },
}
