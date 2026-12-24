use mesh_core::Span;

#[derive(Debug, Clone, PartialEq)]
pub struct DottedIdent {
    pub parts: Vec<String>,
    pub span: Span,
}

impl DottedIdent {
    pub fn joined(&self) -> String {
        self.parts.join(".")
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ModuleAst {
    pub file: String,
    pub module_decl: Option<ModuleDecl>,
    pub uses: Vec<UseDecl>,
    pub capabilities: Vec<CapabilityDecl>,
    pub records: Vec<RecordDecl>,
    pub functions: Vec<FnDecl>,
    pub streams: Vec<StreamDecl>,
    pub handlers: Vec<OnDecl>,
    pub widgets: Vec<WidgetDecl>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ModuleDecl {
    pub name: DottedIdent,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct UseDecl {
    pub path: DottedIdent,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CapabilityDecl {
    pub capability: DottedIdent,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RecordDecl {
    pub name: String,
    pub fields: Vec<FieldDecl>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FieldDecl {
    pub name: String,
    pub ty: TypeExpr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FnDecl {
    pub name: String,
    pub params: Vec<ParamDecl>,
    pub return_type: Option<TypeExpr>,
    pub body: Block,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ParamDecl {
    pub name: String,
    pub ty: TypeExpr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StreamDecl {
    pub name: String,
    pub ty: Option<TypeExpr>,
    pub init: Expr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct OnDecl {
    pub topic: DottedIdent,
    pub param_name: String,
    pub param_type: Option<TypeExpr>,
    pub body: Block,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WidgetDecl {
    pub name: String,
    pub props: Vec<WidgetProp>,
    pub state_fields: Vec<StateFieldDecl>,
    pub view: Vec<ViewNode>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct WidgetProp {
    pub name: String,
    pub value: Expr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StateFieldDecl {
    pub name: String,
    pub ty: TypeExpr,
    pub default: Expr,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ViewNode {
    pub kind: String,
    pub props: Vec<WidgetProp>,
    pub action: Option<Block>,
    pub children: Vec<ViewNode>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub enum TypeExpr {
    Named {
        path: Vec<String>,
        generics: Vec<TypeExpr>,
        span: Span,
    },
    Unit(Span),
    Fn {
        params: Vec<TypeExpr>,
        ret: Box<TypeExpr>,
        span: Span,
    },
}

impl TypeExpr {
    pub fn span(&self) -> &Span {
        match self {
            TypeExpr::Named { span, .. } | TypeExpr::Unit(span) | TypeExpr::Fn { span, .. } => span,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Block {
    pub stmts: Vec<Stmt>,
    pub tail: Option<Box<Expr>>,
    pub span: Span,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Stmt {
    Let {
        name: String,
        ty: Option<TypeExpr>,
        value: Expr,
        span: Span,
    },
    Assign {
        target: AssignTarget,
        value: Expr,
        span: Span,
    },
    Return {
        value: Option<Expr>,
        span: Span,
    },
    Emit {
        topic: DottedIdent,
        payload: Expr,
        span: Span,
    },
    If {
        cond: Box<Expr>,
        then_block: Box<Block>,
        else_block: Option<Box<Block>>,
        span: Span,
    },
    Expr(Expr),
}

#[derive(Debug, Clone, PartialEq)]
pub enum AssignTarget {
    Var(String, Span),
    Field {
        object: String,
        field: String,
        span: Span,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnaryOp {
    Neg,
    Not,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BinaryOp {
    Add,
    Sub,
    Mul,
    Div,
    Mod,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    And,
    Or,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Expr {
    Int(i64, Span),
    Float(f64, Span),
    Bool(bool, Span),
    String(String, Span),
    Unit(Span),
    Tuple(Vec<Expr>, Span),
    None(Span),
    Some(Box<Expr>, Span),
    Ident(String, Span),
    StateRef(Span),
    List(Vec<Expr>, Span),
    RecordInit {
        name: String,
        fields: Vec<(String, Expr, Span)>,
        span: Span,
    },
    FieldAccess {
        object: Box<Expr>,
        field: String,
        span: Span,
    },
    Call {
        callee: Box<Expr>,
        args: Vec<Expr>,
        span: Span,
    },
    Unary {
        op: UnaryOp,
        expr: Box<Expr>,
        span: Span,
    },
    Binary {
        op: BinaryOp,
        left: Box<Expr>,
        right: Box<Expr>,
        span: Span,
    },
    If {
        cond: Box<Expr>,
        then_block: Box<Block>,
        else_block: Option<Box<Block>>,
        span: Span,
    },
}

impl Expr {
    pub fn span(&self) -> &Span {
        match self {
            Expr::Int(_, s)
            | Expr::Float(_, s)
            | Expr::Bool(_, s)
            | Expr::String(_, s)
            | Expr::Unit(s)
            | Expr::Tuple(_, s)
            | Expr::None(s)
            | Expr::Some(_, s)
            | Expr::Ident(_, s)
            | Expr::StateRef(s)
            | Expr::List(_, s)
            | Expr::RecordInit { span: s, .. }
            | Expr::FieldAccess { span: s, .. }
            | Expr::Call { span: s, .. }
            | Expr::Unary { span: s, .. }
            | Expr::Binary { span: s, .. }
            | Expr::If { span: s, .. } => s,
        }
    }
}
