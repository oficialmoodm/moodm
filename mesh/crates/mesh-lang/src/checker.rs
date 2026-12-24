use std::collections::{BTreeMap, BTreeSet};

use mesh_core::{Capability, Diagnostic, Span, Type};

use crate::ast::*;
use crate::ir::*;
use crate::stdlib_sigs::{BuiltinFnSig, StdlibRegistry};

#[derive(Debug, Clone, PartialEq)]
pub(crate) enum CheckType {
    Int,
    Float,
    Bool,
    String,
    Unit,
    Option(Box<CheckType>),
    List(Box<CheckType>),
    Record(String, Vec<(String, CheckType)>),
    Stream(Box<CheckType>),
    Function(Vec<CheckType>, Box<CheckType>),
    Tuple(Vec<CheckType>),
    ModuleNamespace(String),
    WidgetState,
    Never,
    Unknown,
}

impl CheckType {
    pub fn from_core(ty: &Type) -> Self {
        match ty {
            Type::Int => CheckType::Int,
            Type::Float => CheckType::Float,
            Type::Bool => CheckType::Bool,
            Type::String => CheckType::String,
            Type::Unit => CheckType::Unit,
            Type::Option(inner) => CheckType::Option(Box::new(Self::from_core(inner))),
            Type::List(inner) => CheckType::List(Box::new(Self::from_core(inner))),
            Type::Record(name, fields) => CheckType::Record(
                name.clone(),
                fields
                    .iter()
                    .map(|(k, v)| (k.clone(), Self::from_core(v)))
                    .collect(),
            ),
            Type::Stream(inner) => CheckType::Stream(Box::new(Self::from_core(inner))),
            Type::Function(params, ret) => CheckType::Function(
                params.iter().map(Self::from_core).collect(),
                Box::new(Self::from_core(ret)),
            ),
            Type::Named(name) => CheckType::Record(name.clone(), Vec::new()),
        }
    }

    pub fn to_core(&self) -> Type {
        match self {
            CheckType::Int => Type::Int,
            CheckType::Float => Type::Float,
            CheckType::Bool => Type::Bool,
            CheckType::String => Type::String,
            CheckType::Unit => Type::Unit,
            CheckType::Option(inner) => Type::Option(Box::new(inner.to_core())),
            CheckType::List(inner) => Type::List(Box::new(inner.to_core())),
            CheckType::Record(name, fields) => Type::Record(
                name.clone(),
                fields
                    .iter()
                    .map(|(k, v)| (k.clone(), v.to_core()))
                    .collect(),
            ),
            CheckType::Stream(inner) => Type::Stream(Box::new(inner.to_core())),
            CheckType::Function(params, ret) => Type::Function(
                params.iter().map(CheckType::to_core).collect(),
                Box::new(ret.to_core()),
            ),
            CheckType::Tuple(_) => Type::Unit,
            CheckType::ModuleNamespace(n) => Type::Named(n.clone()),
            CheckType::WidgetState => Type::Named("state".to_string()),
            CheckType::Never | CheckType::Unknown => Type::Unit,
        }
    }

    pub fn display_name(&self) -> String {
        match self {
            CheckType::Int => "Int".into(),
            CheckType::Float => "Float".into(),
            CheckType::Bool => "Bool".into(),
            CheckType::String => "String".into(),
            CheckType::Unit => "Unit".into(),
            CheckType::Option(i) => format!("Option<{}>", i.display_name()),
            CheckType::List(i) => format!("List<{}>", i.display_name()),
            CheckType::Record(n, _) => n.clone(),
            CheckType::Stream(i) => format!("Stream<{}>", i.display_name()),
            CheckType::Function(p, r) => {
                let ps: Vec<String> = p.iter().map(CheckType::display_name).collect();
                format!("fn({}) -> {}", ps.join(", "), r.display_name())
            }
            CheckType::Tuple(items) => {
                let ps: Vec<String> = items.iter().map(CheckType::display_name).collect();
                format!("({})", ps.join(", "))
            }
            CheckType::ModuleNamespace(n) => format!("module {n}"),
            CheckType::WidgetState => "state".into(),
            CheckType::Never => "Never".into(),
            CheckType::Unknown => "<unknown>".into(),
        }
    }

    pub fn is_compatible(&self, expected: &CheckType) -> bool {
        match (self, expected) {
            (CheckType::Never, _) | (_, CheckType::Never) => true,
            (CheckType::Unknown, _) | (_, CheckType::Unknown) => true,
            (CheckType::Int, CheckType::Int)
            | (CheckType::Float, CheckType::Float)
            | (CheckType::Bool, CheckType::Bool)
            | (CheckType::String, CheckType::String)
            | (CheckType::Unit, CheckType::Unit) => true,
            (CheckType::Option(a), CheckType::Option(b)) => a.is_compatible(b),
            (CheckType::List(a), CheckType::List(b)) => a.is_compatible(b),
            (CheckType::Stream(a), CheckType::Stream(b)) => a.is_compatible(b),
            (CheckType::Record(na, _), CheckType::Record(nb, _)) => na == nb,
            (CheckType::Tuple(a), CheckType::Tuple(b)) => {
                a.len() == b.len() && a.iter().zip(b.iter()).all(|(x, y)| x.is_compatible(y))
            }
            (CheckType::Function(pa, ra), CheckType::Function(pb, rb)) => {
                pa.len() == pb.len()
                    && pa.iter().zip(pb.iter()).all(|(x, y)| x.is_compatible(y))
                    && ra.is_compatible(rb)
            }
            _ => false,
        }
    }

    pub fn resolve_with_expected(&self, expected: &CheckType) -> CheckType {
        match (self, expected) {
            (CheckType::Never, CheckType::Never) => CheckType::Never,
            (CheckType::Never, other) => other.clone(),
            (other, CheckType::Never) => other.clone(),
            (CheckType::Unknown, other) => other.clone(),
            (CheckType::Option(a), CheckType::Option(b)) => {
                CheckType::Option(Box::new(a.resolve_with_expected(b)))
            }
            (CheckType::List(a), CheckType::List(b)) => {
                CheckType::List(Box::new(a.resolve_with_expected(b)))
            }
            (CheckType::Tuple(a), CheckType::Tuple(b)) if a.len() == b.len() => CheckType::Tuple(
                a.iter()
                    .zip(b.iter())
                    .map(|(x, y)| x.resolve_with_expected(y))
                    .collect(),
            ),
            _ => self.clone(),
        }
    }

    pub fn has_unknown(&self) -> bool {
        match self {
            CheckType::Unknown => true,
            CheckType::Option(i) | CheckType::List(i) | CheckType::Stream(i) => i.has_unknown(),
            CheckType::Tuple(items) => items.iter().any(CheckType::has_unknown),
            CheckType::Function(p, r) => p.iter().any(CheckType::has_unknown) || r.has_unknown(),
            _ => false,
        }
    }
}

#[derive(Debug, Clone)]
pub(crate) struct LocalFnSig {
    params: Vec<(String, CheckType)>,
    return_type: CheckType,
}

const MAX_CHECK_DEPTH: usize = 300;

pub(crate) struct Checker<'a> {
    pub registry: &'a StdlibRegistry,
    pub module_name: String,
    pub imports: Vec<String>,
    pub imported_set: BTreeSet<String>,
    pub declared_caps: BTreeSet<Capability>,
    pub cap_list: Vec<Capability>,
    pub records: BTreeMap<String, Vec<(String, CheckType)>>,
    pub local_records: Vec<IrRecord>,
    pub local_fns: BTreeMap<String, LocalFnSig>,
    pub widget_state: BTreeMap<String, CheckType>,
    pub module_streams: BTreeMap<String, CheckType>,
    pub custom_topics: BTreeMap<String, CheckType>,
    pub active_return_type: Option<CheckType>,
    pub depth: usize,
    pub depth_exceeded: bool,
    pub errors: Vec<Diagnostic>,
}

impl<'a> Checker<'a> {
    pub fn new(registry: &'a StdlibRegistry) -> Self {
        Self {
            registry,
            module_name: String::new(),
            imports: Vec::new(),
            imported_set: BTreeSet::new(),
            declared_caps: BTreeSet::new(),
            cap_list: Vec::new(),
            records: BTreeMap::new(),
            local_records: Vec::new(),
            local_fns: BTreeMap::new(),
            widget_state: BTreeMap::new(),
            module_streams: BTreeMap::new(),
            custom_topics: BTreeMap::new(),
            active_return_type: None,
            depth: 0,
            depth_exceeded: false,
            errors: Vec::new(),
        }
    }

    fn report_depth_exceeded(&mut self, span: &Span) {
        if !self.depth_exceeded {
            self.depth_exceeded = true;
            self.errors.push(Diagnostic::error(
                "E2022",
                format!("maximum type-check nesting depth ({MAX_CHECK_DEPTH}) exceeded"),
                span.clone(),
            ));
        }
    }

    pub fn check_and_lower_headers(&mut self, ast: &ModuleAst) {
        match &ast.module_decl {
            Some(m) => {
                self.module_name = m.name.joined();
            }
            None => {
                self.errors.push(
                    Diagnostic::error(
                        "E2001",
                        "missing `module <name>` declaration at top of file",
                        Span::synthetic(&ast.file),
                    )
                    .with_hint("add e.g. `module app.main`"),
                );
                self.module_name = "anonymous".to_string();
            }
        }

        // 1. Validate imports (`use ...`)
        for u in &ast.uses {
            let mod_path = u.path.joined();
            if let Some(sig) = self.registry.get_module(&mod_path) {
                if self.imported_set.insert(mod_path.clone()) {
                    if let Some(leaf) = mod_path.strip_prefix("mesh.") {
                        if self.registry.has_module(leaf) {
                            self.imported_set.insert(leaf.to_string());
                        }
                    }
                    self.imports.push(mod_path);
                    for (rname, rfields) in &sig.records {
                        let fields = rfields
                            .iter()
                            .map(|(k, v)| (k.clone(), CheckType::from_core(v)))
                            .collect();
                        self.records.insert(rname.clone(), fields);
                    }
                }
            } else {
                self.errors.push(
                    Diagnostic::error(
                        "E2002",
                        format!("unknown module `{mod_path}` in `use` declaration"),
                        u.span.clone(),
                    )
                    .with_hint(
                        "available stdlib modules: `music`, `windows`, `widgets`, `intelligence`",
                    ),
                );
            }
        }

        // 2. Validate capabilities (`capability ...`)
        for cap_decl in &ast.capabilities {
            let cap_str = cap_decl.capability.joined();
            match Capability::from_str(&cap_str) {
                Some(cap) => {
                    if self.declared_caps.insert(cap) {
                        self.cap_list.push(cap);
                    }
                }
                None => {
                    self.errors.push(
                        Diagnostic::error(
                            "E2003",
                            format!("unknown capability `{cap_str}`"),
                            cap_decl.span.clone(),
                        )
                        .with_hint("valid capabilities: `media.observe`, `media.control`, `ui.overlay`, `history.write`, `analysis.read`, `lyrics.read`"),
                    );
                }
            }
        }

        // 3. Collect local record names first (allows forward references between records)
        for rec in &ast.records {
            if self.records.contains_key(&rec.name) {
                self.errors.push(Diagnostic::error(
                    "E2005",
                    format!("duplicate record definition `{}`", rec.name),
                    rec.span.clone(),
                ));
            } else {
                self.records.insert(rec.name.clone(), Vec::new());
            }
        }

        // 4. Resolve local record field types
        for rec in &ast.records {
            let mut seen_fields = BTreeSet::new();
            let mut resolved_fields = Vec::new();
            for field in &rec.fields {
                if !seen_fields.insert(field.name.clone()) {
                    self.errors.push(Diagnostic::error(
                        "E2006",
                        format!("duplicate field `{}` in record `{}`", field.name, rec.name),
                        field.span.clone(),
                    ));
                    continue;
                }
                let ty = self.resolve_type_expr(&field.ty);
                resolved_fields.push((field.name.clone(), ty));
            }
            self.records
                .insert(rec.name.clone(), resolved_fields.clone());
            self.local_records.push(IrRecord {
                name: rec.name.clone(),
                fields: resolved_fields
                    .into_iter()
                    .map(|(k, v)| (k, v.to_core()))
                    .collect(),
            });
        }

        // Refresh record field types if any referenced each other
        let snapshot_records = self.records.clone();
        for rec in &mut self.local_records {
            for (_, ty) in &mut rec.fields {
                if let Type::Record(rname, fields) = ty {
                    if fields.is_empty() {
                        if let Some(full) = snapshot_records.get(rname) {
                            *fields = full.iter().map(|(k, v)| (k.clone(), v.to_core())).collect();
                        }
                    }
                }
            }
        }

        // 5. Collect local function signatures (allows mutual/forward calls)
        for func in &ast.functions {
            if self.local_fns.contains_key(&func.name) {
                self.errors.push(Diagnostic::error(
                    "E2007",
                    format!("duplicate function definition `{}`", func.name),
                    func.span.clone(),
                ));
                continue;
            }
            let mut params = Vec::new();
            for p in &func.params {
                params.push((p.name.clone(), self.resolve_type_expr(&p.ty)));
            }
            let ret = func
                .return_type
                .as_ref()
                .map(|t| self.resolve_type_expr(t))
                .unwrap_or(CheckType::Unit);
            self.local_fns.insert(
                func.name.clone(),
                LocalFnSig {
                    params,
                    return_type: ret,
                },
            );
        }

        // 6. Pre-register widget state fields (at most one active state namespace per module, or merged)
        for widget in &ast.widgets {
            for sf in &widget.state_fields {
                if self.widget_state.contains_key(&sf.name) {
                    self.errors.push(Diagnostic::error(
                        "E2008",
                        format!("duplicate widget state field `{}`", sf.name),
                        sf.span.clone(),
                    ));
                } else {
                    let ty = self.resolve_type_expr(&sf.ty);
                    self.widget_state.insert(sf.name.clone(), ty);
                }
            }
        }
    }

    pub fn resolve_type_expr(&mut self, te: &TypeExpr) -> CheckType {
        if self.depth >= MAX_CHECK_DEPTH {
            self.report_depth_exceeded(te.span());
            return CheckType::Unknown;
        }
        self.depth += 1;
        let res = self.resolve_type_expr_inner(te);
        self.depth -= 1;
        res
    }

    fn resolve_type_expr_inner(&mut self, te: &TypeExpr) -> CheckType {
        match te {
            TypeExpr::Unit(_) => CheckType::Unit,
            TypeExpr::Fn { params, ret, .. } => {
                let ps = params.iter().map(|p| self.resolve_type_expr(p)).collect();
                let r = self.resolve_type_expr(ret);
                CheckType::Function(ps, Box::new(r))
            }
            TypeExpr::Named {
                path,
                generics,
                span,
            } => {
                if path.len() == 2 {
                    let mod_name = &path[0];
                    let type_name = &path[1];
                    if let Some(mod_sig) = self.registry.get_module(mod_name) {
                        if !self.imported_set.contains(mod_name) {
                            self.errors.push(
                                Diagnostic::error(
                                    "E2002",
                                    format!("module `{mod_name}` is not imported"),
                                    span.clone(),
                                )
                                .with_hint(format!(
                                    "add `use {mod_name}` at the top of the module"
                                )),
                            );
                        }
                        if let Some(fields) = mod_sig.records.get(type_name) {
                            return CheckType::Record(
                                type_name.clone(),
                                fields
                                    .iter()
                                    .map(|(k, v)| (k.clone(), CheckType::from_core(v)))
                                    .collect(),
                            );
                        }
                    }
                    self.errors.push(Diagnostic::error(
                        "E2004",
                        format!("unknown qualified type `{}`", path.join(".")),
                        span.clone(),
                    ));
                    return CheckType::Unknown;
                }

                let name = path.last().map(String::as_str).unwrap_or("");
                match name {
                    "Int" => {
                        if !generics.is_empty() {
                            self.errors.push(Diagnostic::error(
                                "E2004",
                                "`Int` does not take type arguments",
                                span.clone(),
                            ));
                        }
                        CheckType::Int
                    }
                    "Float" => CheckType::Float,
                    "Bool" => CheckType::Bool,
                    "String" => CheckType::String,
                    "Unit" => CheckType::Unit,
                    "Option" => {
                        if generics.len() != 1 {
                            self.errors.push(Diagnostic::error(
                                "E2004",
                                "`Option<T>` requires exactly 1 type argument",
                                span.clone(),
                            ));
                            return CheckType::Option(Box::new(CheckType::Unknown));
                        }
                        CheckType::Option(Box::new(self.resolve_type_expr(&generics[0])))
                    }
                    "List" => {
                        if generics.len() != 1 {
                            self.errors.push(Diagnostic::error(
                                "E2004",
                                "`List<T>` requires exactly 1 type argument",
                                span.clone(),
                            ));
                            return CheckType::List(Box::new(CheckType::Unknown));
                        }
                        CheckType::List(Box::new(self.resolve_type_expr(&generics[0])))
                    }
                    "Stream" => {
                        if generics.len() != 1 {
                            self.errors.push(Diagnostic::error(
                                "E2004",
                                "`Stream<T>` requires exactly 1 type argument",
                                span.clone(),
                            ));
                            return CheckType::Stream(Box::new(CheckType::Unknown));
                        }
                        CheckType::Stream(Box::new(self.resolve_type_expr(&generics[0])))
                    }
                    other => {
                        if let Some(fields) = self.records.get(other) {
                            CheckType::Record(other.to_string(), fields.clone())
                        } else {
                            let mut diag = Diagnostic::error(
                                "E2004",
                                format!("unknown type `{other}`"),
                                span.clone(),
                            );
                            if let Some(mod_hint) = self.find_module_owning_type(other) {
                                diag = diag.with_hint(format!(
                                    "type `{other}` is defined in `{mod_hint}`; add `use {mod_hint}`"
                                ));
                            }
                            self.errors.push(diag);
                            CheckType::Unknown
                        }
                    }
                }
            }
        }
    }

    fn find_module_owning_type(&self, type_name: &str) -> Option<String> {
        for (mod_name, sig) in &self.registry.modules {
            if sig.records.contains_key(type_name) {
                return Some(mod_name.clone());
            }
        }
        None
    }

    pub fn require_capability(&mut self, cap: Capability, context: &str, span: &Span) {
        if !self.declared_caps.contains(&cap) {
            self.errors.push(
                Diagnostic::error(
                    "E2020",
                    format!(
                        "{context} requires undeclared capability `{}`",
                        cap.as_str()
                    ),
                    span.clone(),
                )
                .with_hint(format!("add `capability {}` to the module", cap.as_str())),
            );
        }
    }

    pub fn require_topic_capability(
        &mut self,
        topic: &str,
        context: &str,
        span: &Span,
        used_caps: &mut BTreeSet<Capability>,
    ) {
        if let Some(allowed) = self.registry.topic_allowed_capabilities(topic) {
            if let Some(&matched) = allowed.iter().find(|c| self.declared_caps.contains(c)) {
                used_caps.insert(matched);
            } else if let Some(&primary) = allowed.first() {
                used_caps.insert(primary);
                let labels: Vec<&str> = allowed.iter().map(Capability::as_str).collect();
                self.errors.push(
                    Diagnostic::error(
                        "E2020",
                        format!(
                            "{context} requires undeclared capability `{}`",
                            labels.join("` or `")
                        ),
                        span.clone(),
                    )
                    .with_hint(format!(
                        "add `capability {}` to the module",
                        primary.as_str()
                    )),
                );
            }
        }
    }

    pub fn check_block(
        &mut self,
        block: &Block,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected_return: Option<&CheckType>,
        expected_tail: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrBlock, CheckType) {
        if self.depth >= MAX_CHECK_DEPTH {
            self.report_depth_exceeded(&block.span);
            return (
                IrBlock {
                    stmts: Vec::new(),
                    tail: None,
                },
                CheckType::Unknown,
            );
        }
        self.depth += 1;
        let res = self.check_block_inner(block, env, expected_return, expected_tail, used_caps);
        self.depth -= 1;
        res
    }

    #[inline(never)]
    fn check_block_inner(
        &mut self,
        block: &Block,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected_return: Option<&CheckType>,
        expected_tail: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrBlock, CheckType) {
        let prev_return = self.active_return_type.clone();
        if let Some(er) = expected_return {
            self.active_return_type = Some(er.clone());
        }

        env.push(BTreeMap::new());
        let mut ir_stmts = Vec::new();
        let mut did_return = false;

        for stmt in &block.stmts {
            match stmt {
                Stmt::Let {
                    name,
                    ty,
                    value,
                    span,
                } => {
                    ir_stmts.push(self.check_stmt_let(
                        name,
                        ty.as_ref(),
                        value,
                        span,
                        env,
                        used_caps,
                    ));
                }
                Stmt::Assign {
                    target,
                    value,
                    span,
                } => {
                    ir_stmts.push(self.check_stmt_assign(target, value, span, env, used_caps));
                }
                Stmt::Return { value, span } => {
                    did_return = true;
                    ir_stmts.push(self.check_stmt_return(value.as_ref(), span, env, used_caps));
                }
                Stmt::Emit {
                    topic,
                    payload,
                    span,
                } => {
                    ir_stmts.push(self.check_stmt_emit(topic, payload, span, env, used_caps));
                }
                Stmt::If {
                    cond,
                    then_block,
                    else_block,
                    span,
                } => {
                    let (ir_stmt, returns) = self.check_stmt_if(
                        cond,
                        then_block,
                        else_block.as_deref(),
                        span,
                        env,
                        used_caps,
                    );
                    if returns {
                        did_return = true;
                    }
                    ir_stmts.push(ir_stmt);
                }
                Stmt::Expr(expr) => {
                    let (ir_e, _) = self.check_expr(expr, env, None, used_caps);
                    ir_stmts.push(IrStmt::Expr(ir_e));
                }
            }
        }

        let (ir_tail, tail_ty) = if let Some(tail_expr) = &block.tail {
            let (mut ir_e, ty) = self.check_expr(tail_expr, env, expected_tail, used_caps);
            if let Some(exp) = expected_tail {
                if *exp != CheckType::Unit && !ty.is_compatible(exp) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "block tail type mismatch: expected `{}`, found `{}`",
                            exp.display_name(),
                            ty.display_name()
                        ),
                        tail_expr.span().clone(),
                    ));
                } else if ty.is_compatible(exp) {
                    let resolved = ty.resolve_with_expected(exp);
                    ir_e.ty = resolved.to_core();
                }
            }
            (Some(Box::new(ir_e)), ty)
        } else {
            let ty = if did_return {
                CheckType::Never
            } else {
                CheckType::Unit
            };
            (None, ty)
        };

        env.pop();
        self.active_return_type = prev_return;
        (
            IrBlock {
                stmts: ir_stmts,
                tail: ir_tail,
            },
            tail_ty,
        )
    }

    #[inline(never)]
    fn check_stmt_let(
        &mut self,
        name: &str,
        ty: Option<&TypeExpr>,
        value: &Expr,
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> IrStmt {
        let annot = ty.map(|t| self.resolve_type_expr(t));
        let (mut ir_val, mut val_ty) = self.check_expr(value, env, annot.as_ref(), used_caps);
        if let Some(expected_ty) = annot {
            if !val_ty.is_compatible(&expected_ty) {
                self.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "type mismatch in `let {name}`: expected `{}`, found `{}`",
                        expected_ty.display_name(),
                        val_ty.display_name()
                    ),
                    span.clone(),
                ));
            } else {
                val_ty = val_ty.resolve_with_expected(&expected_ty);
                ir_val.ty = val_ty.to_core();
            }
        } else if val_ty.has_unknown() {
            self.errors.push(
                Diagnostic::error(
                    "E2011",
                    format!("cannot infer concrete type for `{name}`"),
                    span.clone(),
                )
                .with_hint("add an explicit type annotation, e.g. `let x: Option<Int> = None`"),
            );
        }
        env.last_mut()
            .unwrap()
            .insert(name.to_string(), val_ty.clone());
        IrStmt::Let {
            name: name.to_string(),
            ty: val_ty.to_core(),
            value: ir_val,
        }
    }

    #[inline(never)]
    fn check_stmt_assign(
        &mut self,
        target: &AssignTarget,
        value: &Expr,
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> IrStmt {
        match target {
            AssignTarget::Var(name, vspan) => {
                let existing = lookup_var(env, name).cloned();
                if let Some(expected_ty) = existing {
                    let (mut ir_val, val_ty) =
                        self.check_expr(value, env, Some(&expected_ty), used_caps);
                    if !val_ty.is_compatible(&expected_ty) {
                        self.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "cannot assign `{}` to `{name}` of type `{}`",
                                val_ty.display_name(),
                                expected_ty.display_name()
                            ),
                            span.clone(),
                        ));
                    } else {
                        ir_val.ty = val_ty.resolve_with_expected(&expected_ty).to_core();
                    }
                    IrStmt::Assign {
                        target: IrAssignTarget::Var(name.clone()),
                        value: ir_val,
                    }
                } else {
                    self.errors.push(Diagnostic::error(
                        "E2012",
                        format!("cannot assign to undeclared variable `{name}`"),
                        vspan.clone(),
                    ));
                    IrStmt::Assign {
                        target: IrAssignTarget::Var(name.clone()),
                        value: IrExpr {
                            kind: IrExprKind::Unit,
                            ty: Type::Unit,
                            span: span.clone(),
                        },
                    }
                }
            }
            AssignTarget::Field {
                object,
                field,
                span: fspan,
            } => {
                if object == "state" {
                    if let Some(expected_ty) = self.widget_state.get(field).cloned() {
                        let (mut ir_val, val_ty) =
                            self.check_expr(value, env, Some(&expected_ty), used_caps);
                        if !val_ty.is_compatible(&expected_ty) {
                            self.errors.push(Diagnostic::error(
                                "E2010",
                                format!(
                                    "cannot assign `{}` to `state.{field}` of type `{}`",
                                    val_ty.display_name(),
                                    expected_ty.display_name()
                                ),
                                span.clone(),
                            ));
                        } else {
                            ir_val.ty = val_ty.resolve_with_expected(&expected_ty).to_core();
                        }
                        IrStmt::Assign {
                            target: IrAssignTarget::StateField(field.clone()),
                            value: ir_val,
                        }
                    } else {
                        self.errors.push(Diagnostic::error(
                            "E2015",
                            format!("unknown widget state field `state.{field}`"),
                            fspan.clone(),
                        ));
                        IrStmt::Assign {
                            target: IrAssignTarget::StateField(field.clone()),
                            value: IrExpr {
                                kind: IrExprKind::Unit,
                                ty: Type::Unit,
                                span: span.clone(),
                            },
                        }
                    }
                } else {
                    self.errors.push(Diagnostic::error(
                        "E2015",
                        format!("cannot mutate field `{object}.{field}`; only `state.<field>` is mutable"),
                        fspan.clone(),
                    ));
                    IrStmt::Assign {
                        target: IrAssignTarget::StateField(field.clone()),
                        value: IrExpr {
                            kind: IrExprKind::Unit,
                            ty: Type::Unit,
                            span: span.clone(),
                        },
                    }
                }
            }
        }
    }

    #[inline(never)]
    fn check_stmt_return(
        &mut self,
        value: Option<&Expr>,
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> IrStmt {
        let active_ret = self.active_return_type.clone();
        match (value, active_ret.as_ref()) {
            (Some(expr), Some(exp)) => {
                let (mut ir_val, val_ty) = self.check_expr(expr, env, Some(exp), used_caps);
                if !val_ty.is_compatible(exp) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "return type mismatch: expected `{}`, found `{}`",
                            exp.display_name(),
                            val_ty.display_name()
                        ),
                        span.clone(),
                    ));
                } else {
                    ir_val.ty = val_ty.resolve_with_expected(exp).to_core();
                }
                IrStmt::Return(Some(ir_val))
            }
            (Some(expr), None) => {
                let (ir_val, _) = self.check_expr(expr, env, None, used_caps);
                IrStmt::Return(Some(ir_val))
            }
            (None, Some(exp)) if *exp != CheckType::Unit => {
                self.errors.push(Diagnostic::error(
                    "E2010",
                    format!("expected return value of type `{}`", exp.display_name()),
                    span.clone(),
                ));
                IrStmt::Return(None)
            }
            (None, _) => IrStmt::Return(None),
        }
    }

    #[inline(never)]
    fn check_stmt_emit(
        &mut self,
        topic: &DottedIdent,
        payload: &Expr,
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> IrStmt {
        let topic_name = topic.joined();
        if mesh_core::is_authoritative_host_only_topic(&topic_name) {
            self.errors.push(
                Diagnostic::error(
                    "E2021",
                    format!(
                        "cannot `emit {topic_name}`: authoritative identity and security events can only be published by the trusted authority"
                    ),
                    topic.span.clone(),
                )
                .with_hint(
                    "MESH modules may observe authoritative events via `on`, never forge them via `emit`",
                ),
            );
        } else {
            self.require_topic_capability(
                &topic_name,
                &format!("`emit {topic_name}`"),
                &topic.span,
                used_caps,
            );
        }
        let expected_topic_ty = self.resolve_topic_type(&topic_name, &topic.span);
        let (mut ir_payload, actual_ty) =
            self.check_expr(payload, env, expected_topic_ty.as_ref(), used_caps);

        let final_ty = match expected_topic_ty {
            Some(exp) => {
                if !actual_ty.is_compatible(&exp) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "event payload type mismatch for `emit {topic_name}`: expected `{}`, found `{}`",
                            exp.display_name(),
                            actual_ty.display_name()
                        ),
                        span.clone(),
                    ));
                    exp
                } else {
                    let resolved = actual_ty.resolve_with_expected(&exp);
                    ir_payload.ty = resolved.to_core();
                    resolved
                }
            }
            None => {
                if actual_ty.has_unknown() {
                    self.errors.push(Diagnostic::error(
                        "E2011",
                        format!("cannot infer payload type for custom topic `{topic_name}`"),
                        span.clone(),
                    ));
                } else {
                    self.custom_topics
                        .insert(topic_name.clone(), actual_ty.clone());
                }
                actual_ty
            }
        };

        IrStmt::Emit {
            topic: topic_name,
            payload: ir_payload,
            payload_type: final_ty.to_core(),
        }
    }

    #[inline(never)]
    fn check_stmt_if(
        &mut self,
        cond: &Expr,
        then_block: &Block,
        else_block: Option<&Block>,
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrStmt, bool) {
        let (ir_cond, cond_ty) = self.check_expr(cond, env, Some(&CheckType::Bool), used_caps);
        if !cond_ty.is_compatible(&CheckType::Bool) {
            self.errors.push(Diagnostic::error(
                "E2013",
                format!(
                    "`if` condition must be `Bool`, found `{}`",
                    cond_ty.display_name()
                ),
                span.clone(),
            ));
        }
        let (ir_then, then_ty) = self.check_block(then_block, env, None, None, used_caps);
        let (ir_else, else_ty) = match else_block {
            Some(eb) => {
                let (b, t) = self.check_block(eb, env, None, None, used_caps);
                (Some(Box::new(b)), Some(t))
            }
            None => (None, None),
        };
        let returns = then_ty == CheckType::Never && else_ty == Some(CheckType::Never);
        (
            IrStmt::If {
                cond: ir_cond,
                then_block: Box::new(ir_then),
                else_block: ir_else,
            },
            returns,
        )
    }

    pub fn resolve_topic_type(&mut self, topic: &str, span: &Span) -> Option<CheckType> {
        if let Some(core_ty) = self.registry.topic_payload_type(topic) {
            return Some(CheckType::from_core(core_ty));
        }
        if let Some((prefix, _)) = topic.split_once('.') {
            if self.registry.has_module(prefix) {
                self.errors.push(Diagnostic::error(
                    "E2016",
                    format!("unknown event topic `{topic}` in stdlib module `{prefix}`"),
                    span.clone(),
                ));
                return Some(CheckType::Unknown);
            }
        }
        self.custom_topics.get(topic).cloned()
    }

    pub fn check_expr(
        &mut self,
        expr: &Expr,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        if self.depth >= MAX_CHECK_DEPTH {
            let span = expr.span().clone();
            self.report_depth_exceeded(&span);
            return (
                IrExpr {
                    kind: IrExprKind::Unit,
                    ty: Type::Unit,
                    span,
                },
                CheckType::Unknown,
            );
        }
        self.depth += 1;
        let res = self.check_expr_inner(expr, env, expected, used_caps);
        self.depth -= 1;
        res
    }

    #[inline(never)]
    fn check_expr_inner(
        &mut self,
        expr: &Expr,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let span = expr.span().clone();
        match expr {
            Expr::Int(v, _) => (
                IrExpr {
                    kind: IrExprKind::Int(*v),
                    ty: Type::Int,
                    span,
                },
                CheckType::Int,
            ),
            Expr::Float(v, _) => (
                IrExpr {
                    kind: IrExprKind::Float(*v),
                    ty: Type::Float,
                    span,
                },
                CheckType::Float,
            ),
            Expr::Bool(v, _) => (
                IrExpr {
                    kind: IrExprKind::Bool(*v),
                    ty: Type::Bool,
                    span,
                },
                CheckType::Bool,
            ),
            Expr::String(v, _) => (
                IrExpr {
                    kind: IrExprKind::String(v.clone()),
                    ty: Type::String,
                    span,
                },
                CheckType::String,
            ),
            Expr::Unit(_) => (
                IrExpr {
                    kind: IrExprKind::Unit,
                    ty: Type::Unit,
                    span,
                },
                CheckType::Unit,
            ),
            Expr::Tuple(items, _) => self.check_tuple_expr(items, span, env, expected, used_caps),
            Expr::None(_) => {
                let inner_exp = match expected {
                    Some(CheckType::Option(inner)) => (**inner).clone(),
                    _ => CheckType::Unknown,
                };
                let ty = CheckType::Option(Box::new(inner_exp));
                (
                    IrExpr {
                        kind: IrExprKind::None,
                        ty: ty.to_core(),
                        span,
                    },
                    ty,
                )
            }
            Expr::Some(inner, _) => {
                let inner_exp = match expected {
                    Some(CheckType::Option(i)) => Some(&**i),
                    _ => None,
                };
                let (ir_inner, inner_ty) = self.check_expr(inner, env, inner_exp, used_caps);
                let ty = CheckType::Option(Box::new(inner_ty));
                (
                    IrExpr {
                        kind: IrExprKind::Some(Box::new(ir_inner)),
                        ty: ty.to_core(),
                        span,
                    },
                    ty,
                )
            }
            Expr::StateRef(_) => {
                if self.widget_state.is_empty() {
                    self.errors.push(Diagnostic::error(
                        "E2015",
                        "`state` referenced in a module with no `widget` state",
                        span.clone(),
                    ));
                }
                (
                    IrExpr {
                        kind: IrExprKind::Var("state".to_string()),
                        ty: Type::Named("state".to_string()),
                        span,
                    },
                    CheckType::WidgetState,
                )
            }
            Expr::Ident(name, _) => self.check_ident_expr(name, span, env),
            Expr::List(items, _) => self.check_list_expr(items, span, env, expected, used_caps),
            Expr::RecordInit { name, fields, .. } => {
                self.check_record_init_expr(name, fields, span, env, used_caps)
            }
            Expr::FieldAccess { object, field, .. } => {
                self.check_field_access_expr(object, field, span, env, used_caps)
            }
            Expr::Call { callee, args, .. } => self.check_call(callee, args, &span, env, used_caps),
            Expr::Unary {
                op, expr: inner, ..
            } => self.check_unary_expr(*op, inner, span, env, expected, used_caps),
            Expr::Binary {
                op, left, right, ..
            } => self.check_binary_expr(*op, left, right, span, env, used_caps),
            Expr::If {
                cond,
                then_block,
                else_block,
                ..
            } => self.check_if_expr(
                cond,
                then_block,
                else_block.as_deref(),
                span,
                env,
                expected,
                used_caps,
            ),
        }
    }

    #[inline(never)]
    fn check_tuple_expr(
        &mut self,
        items: &[Expr],
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let mut ir_items = Vec::new();
        let mut tys = Vec::new();
        for (i, item) in items.iter().enumerate() {
            let exp_i = match expected {
                Some(CheckType::Tuple(ts)) => ts.get(i),
                _ => None,
            };
            let (ir_i, ty_i) = self.check_expr(item, env, exp_i, used_caps);
            ir_items.push(ir_i);
            tys.push(ty_i);
        }
        let ty = CheckType::Tuple(tys);
        (
            IrExpr {
                kind: IrExprKind::Tuple(ir_items),
                ty: ty.to_core(),
                span,
            },
            ty,
        )
    }

    #[inline(never)]
    fn check_ident_expr(
        &mut self,
        name: &str,
        span: Span,
        env: &[BTreeMap<String, CheckType>],
    ) -> (IrExpr, CheckType) {
        if let Some(ty) = lookup_var(env, name).cloned() {
            return (
                IrExpr {
                    kind: IrExprKind::Var(name.to_string()),
                    ty: ty.to_core(),
                    span,
                },
                ty,
            );
        }
        if let Some(ty) = self.module_streams.get(name).cloned() {
            return (
                IrExpr {
                    kind: IrExprKind::Var(name.to_string()),
                    ty: ty.to_core(),
                    span,
                },
                ty,
            );
        }
        if self.registry.has_module(name) {
            if !self.imported_set.contains(name) {
                self.errors.push(
                    Diagnostic::error(
                        "E2002",
                        format!("module `{name}` is not imported"),
                        span.clone(),
                    )
                    .with_hint(format!("add `use {name}` at the top of the module")),
                );
            }
            let ty = CheckType::ModuleNamespace(name.to_string());
            return (
                IrExpr {
                    kind: IrExprKind::Var(name.to_string()),
                    ty: ty.to_core(),
                    span,
                },
                ty,
            );
        }
        self.errors.push(Diagnostic::error(
            "E2012",
            format!("undeclared identifier `{name}`"),
            span.clone(),
        ));
        (
            IrExpr {
                kind: IrExprKind::Var(name.to_string()),
                ty: Type::Unit,
                span,
            },
            CheckType::Unknown,
        )
    }

    #[inline(never)]
    fn check_list_expr(
        &mut self,
        items: &[Expr],
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let elem_exp = match expected {
            Some(CheckType::List(inner)) => Some((**inner).clone()),
            _ => None,
        };
        let mut ir_items = Vec::new();
        let mut elem_ty = elem_exp.clone().unwrap_or(CheckType::Unknown);
        for item in items {
            let (ir_item, item_ty) = self.check_expr(item, env, elem_exp.as_ref(), used_caps);
            if elem_ty == CheckType::Unknown {
                elem_ty = item_ty.clone();
            } else if !item_ty.is_compatible(&elem_ty) {
                self.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "list element type mismatch: expected `{}`, found `{}`",
                        elem_ty.display_name(),
                        item_ty.display_name()
                    ),
                    item.span().clone(),
                ));
            } else if elem_ty.has_unknown() && !item_ty.has_unknown() {
                elem_ty = elem_ty.resolve_with_expected(&item_ty);
            }
            ir_items.push(ir_item);
        }
        let ty = CheckType::List(Box::new(elem_ty));
        (
            IrExpr {
                kind: IrExprKind::List(ir_items),
                ty: ty.to_core(),
                span,
            },
            ty,
        )
    }

    #[inline(never)]
    fn check_record_init_expr(
        &mut self,
        name: &str,
        fields: &[(String, Expr, Span)],
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let Some(expected_fields) = self.records.get(name).cloned() else {
            let mut diag = Diagnostic::error(
                "E2004",
                format!("unknown record type `{name}`"),
                span.clone(),
            );
            if let Some(m) = self.find_module_owning_type(name) {
                diag = diag.with_hint(format!("add `use {m}` to import `{name}`"));
            }
            self.errors.push(diag);
            return (
                IrExpr {
                    kind: IrExprKind::Unit,
                    ty: Type::Unit,
                    span,
                },
                CheckType::Unknown,
            );
        };

        let expected_map: BTreeMap<String, CheckType> = expected_fields.iter().cloned().collect();
        let mut seen = BTreeSet::new();
        let mut ir_fields = Vec::new();

        for (fname, fexpr, fspan) in fields {
            if !seen.insert(fname.clone()) {
                self.errors.push(Diagnostic::error(
                    "E2006",
                    format!("duplicate field `{fname}` in `{name}` initializer"),
                    fspan.clone(),
                ));
                continue;
            }
            if let Some(exp_ty) = expected_map.get(fname) {
                let (mut ir_val, actual_ty) = self.check_expr(fexpr, env, Some(exp_ty), used_caps);
                if !actual_ty.is_compatible(exp_ty) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "field `{name}.{fname}` expected `{}`, found `{}`",
                            exp_ty.display_name(),
                            actual_ty.display_name()
                        ),
                        fspan.clone(),
                    ));
                } else {
                    ir_val.ty = actual_ty.resolve_with_expected(exp_ty).to_core();
                }
                ir_fields.push((fname.clone(), ir_val));
            } else {
                self.errors.push(Diagnostic::error(
                    "E2015",
                    format!("record `{name}` has no field `{fname}`"),
                    fspan.clone(),
                ));
            }
        }

        for (req_name, _) in &expected_fields {
            if !seen.contains(req_name) {
                self.errors.push(Diagnostic::error(
                    "E2015",
                    format!("missing field `{req_name}` in `{name}` initializer"),
                    span.clone(),
                ));
            }
        }

        let ty = CheckType::Record(name.to_string(), expected_fields);
        (
            IrExpr {
                kind: IrExprKind::RecordInit {
                    type_name: name.to_string(),
                    fields: ir_fields,
                },
                ty: ty.to_core(),
                span,
            },
            ty,
        )
    }

    #[inline(never)]
    fn check_field_access_expr(
        &mut self,
        object: &Expr,
        field: &str,
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let (ir_obj, obj_ty) = self.check_expr(object, env, None, used_caps);
        match &obj_ty {
            CheckType::WidgetState => {
                if let Some(fty) = self.widget_state.get(field).cloned() {
                    (
                        IrExpr {
                            kind: IrExprKind::StateField(field.to_string()),
                            ty: fty.to_core(),
                            span,
                        },
                        fty,
                    )
                } else {
                    self.errors.push(Diagnostic::error(
                        "E2015",
                        format!("unknown widget state field `state.{field}`"),
                        span.clone(),
                    ));
                    (
                        IrExpr {
                            kind: IrExprKind::StateField(field.to_string()),
                            ty: Type::Unit,
                            span,
                        },
                        CheckType::Unknown,
                    )
                }
            }
            CheckType::Record(rec_name, fields) => {
                let resolved_fields = if fields.is_empty() {
                    self.records.get(rec_name).cloned().unwrap_or_default()
                } else {
                    fields.clone()
                };
                if let Some((_, fty)) = resolved_fields.iter().find(|(k, _)| k == field) {
                    (
                        IrExpr {
                            kind: IrExprKind::FieldAccess {
                                object: Box::new(ir_obj),
                                field: field.to_string(),
                            },
                            ty: fty.to_core(),
                            span,
                        },
                        fty.clone(),
                    )
                } else {
                    self.errors.push(Diagnostic::error(
                        "E2015",
                        format!("record `{rec_name}` has no field `{field}`"),
                        span.clone(),
                    ));
                    (
                        IrExpr {
                            kind: IrExprKind::FieldAccess {
                                object: Box::new(ir_obj),
                                field: field.to_string(),
                            },
                            ty: Type::Unit,
                            span,
                        },
                        CheckType::Unknown,
                    )
                }
            }
            CheckType::Unknown => (
                IrExpr {
                    kind: IrExprKind::FieldAccess {
                        object: Box::new(ir_obj),
                        field: field.to_string(),
                    },
                    ty: Type::Unit,
                    span,
                },
                CheckType::Unknown,
            ),
            other => {
                self.errors.push(Diagnostic::error(
                    "E2015",
                    format!(
                        "cannot access field `{field}` on type `{}`",
                        other.display_name()
                    ),
                    span.clone(),
                ));
                (
                    IrExpr {
                        kind: IrExprKind::FieldAccess {
                            object: Box::new(ir_obj),
                            field: field.to_string(),
                        },
                        ty: Type::Unit,
                        span,
                    },
                    CheckType::Unknown,
                )
            }
        }
    }

    #[inline(never)]
    fn check_unary_expr(
        &mut self,
        op: UnaryOp,
        inner: &Expr,
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let (ir_inner, inner_ty) = self.check_expr(inner, env, expected, used_caps);
        let res_ty = match op {
            UnaryOp::Neg => {
                if matches!(
                    inner_ty,
                    CheckType::Int | CheckType::Float | CheckType::Unknown
                ) {
                    inner_ty
                } else {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "unary `-` requires `Int` or `Float`, found `{}`",
                            inner_ty.display_name()
                        ),
                        span.clone(),
                    ));
                    CheckType::Unknown
                }
            }
            UnaryOp::Not => {
                if !inner_ty.is_compatible(&CheckType::Bool) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "unary `!` requires `Bool`, found `{}`",
                            inner_ty.display_name()
                        ),
                        span.clone(),
                    ));
                }
                CheckType::Bool
            }
        };
        (
            IrExpr {
                kind: IrExprKind::Unary {
                    op,
                    expr: Box::new(ir_inner),
                },
                ty: res_ty.to_core(),
                span,
            },
            res_ty,
        )
    }

    #[inline(never)]
    fn check_binary_expr(
        &mut self,
        op: BinaryOp,
        left: &Expr,
        right: &Expr,
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let (ir_l, lty) = self.check_expr(left, env, None, used_caps);
        let (ir_r, rty) = self.check_expr(right, env, Some(&lty), used_caps);
        let res_ty = self.check_binary_op(op, &lty, &rty, &span);
        (
            IrExpr {
                kind: IrExprKind::Binary {
                    op,
                    left: Box::new(ir_l),
                    right: Box::new(ir_r),
                },
                ty: res_ty.to_core(),
                span,
            },
            res_ty,
        )
    }

    #[inline(never)]
    #[allow(clippy::too_many_arguments)]
    fn check_if_expr(
        &mut self,
        cond: &Expr,
        then_block: &Block,
        else_block: Option<&Block>,
        span: Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        expected: Option<&CheckType>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        let (ir_cond, cond_ty) = self.check_expr(cond, env, Some(&CheckType::Bool), used_caps);
        if !cond_ty.is_compatible(&CheckType::Bool) {
            self.errors.push(Diagnostic::error(
                "E2013",
                format!(
                    "`if` condition must be `Bool`, found `{}`",
                    cond_ty.display_name()
                ),
                cond.span().clone(),
            ));
        }
        let (ir_then, then_ty) = self.check_block(then_block, env, None, expected, used_caps);
        let (ir_else, out_ty) = if let Some(eb) = else_block {
            let else_expected = if then_ty == CheckType::Never {
                expected.cloned()
            } else {
                Some(then_ty.clone())
            };
            let (ir_e, else_ty) =
                self.check_block(eb, env, None, else_expected.as_ref(), used_caps);
            if !then_ty.is_compatible(&else_ty) {
                self.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "`if` / `else` branch types do not match: `{}` vs `{}`",
                        then_ty.display_name(),
                        else_ty.display_name()
                    ),
                    span.clone(),
                ));
            }
            (
                Some(Box::new(ir_e)),
                then_ty.resolve_with_expected(&else_ty),
            )
        } else {
            if then_ty != CheckType::Unit
                && then_ty != CheckType::Never
                && then_ty != CheckType::Unknown
            {
                self.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "`if` without `else` must evaluate to `Unit`, found `{}`",
                        then_ty.display_name()
                    ),
                    span.clone(),
                ));
            }
            (None, CheckType::Unit)
        };
        (
            IrExpr {
                kind: IrExprKind::If {
                    cond: Box::new(ir_cond),
                    then_block: Box::new(ir_then),
                    else_block: ir_else,
                },
                ty: out_ty.to_core(),
                span,
            },
            out_ty,
        )
    }

    fn check_call(
        &mut self,
        callee: &Expr,
        args: &[Expr],
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        // Case 1: module.func(args...)
        if let Expr::FieldAccess { object, field, .. } = callee {
            if let Expr::Ident(mod_name, mod_span) = &**object {
                if let Some(mod_sig) = self.registry.get_module(mod_name) {
                    if !self.imported_set.contains(mod_name) {
                        self.errors.push(
                            Diagnostic::error(
                                "E2002",
                                format!("module `{mod_name}` is not imported"),
                                mod_span.clone(),
                            )
                            .with_hint(format!("add `use {mod_name}` at the top of the module")),
                        );
                    }
                    if let Some(fn_sig) = mod_sig.functions.get(field).cloned() {
                        return self.check_host_fn_call(fn_sig, args, span, env, used_caps);
                    } else {
                        self.errors.push(Diagnostic::error(
                            "E2014",
                            format!("module `{mod_name}` has no function `{field}`"),
                            span.clone(),
                        ));
                        return (
                            IrExpr {
                                kind: IrExprKind::Unit,
                                ty: Type::Unit,
                                span: span.clone(),
                            },
                            CheckType::Unknown,
                        );
                    }
                }
            }
        }

        // Case 2: local function or builtin function
        if let Expr::Ident(name, _) = callee {
            if let Some(local_sig) = self.local_fns.get(name).cloned() {
                if args.len() != local_sig.params.len() {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        format!(
                            "function `{name}` expects {} argument(s), got {}",
                            local_sig.params.len(),
                            args.len()
                        ),
                        span.clone(),
                    ));
                }
                let mut ir_args = Vec::new();
                for (i, arg) in args.iter().enumerate() {
                    let exp = local_sig.params.get(i).map(|(_, t)| t);
                    let (mut ir_arg, aty) = self.check_expr(arg, env, exp, used_caps);
                    if let Some((pname, pty)) = local_sig.params.get(i) {
                        if !aty.is_compatible(pty) {
                            self.errors.push(Diagnostic::error(
                                "E2010",
                                format!(
                                    "argument `{pname}` of `{name}` expected `{}`, found `{}`",
                                    pty.display_name(),
                                    aty.display_name()
                                ),
                                arg.span().clone(),
                            ));
                        } else {
                            ir_arg.ty = aty.resolve_with_expected(pty).to_core();
                        }
                    }
                    ir_args.push(ir_arg);
                }
                let ret_ty = local_sig.return_type;
                return (
                    IrExpr {
                        kind: IrExprKind::Call {
                            callee: IrCallee::Local(name.clone()),
                            args: ir_args,
                        },
                        ty: ret_ty.to_core(),
                        span: span.clone(),
                    },
                    ret_ty,
                );
            }

            if let Some((ir_args, ret_ty)) =
                self.try_check_global_builtin(name, args, span, env, used_caps)
            {
                return (
                    IrExpr {
                        kind: IrExprKind::Call {
                            callee: IrCallee::Builtin { name: name.clone() },
                            args: ir_args,
                        },
                        ty: ret_ty.to_core(),
                        span: span.clone(),
                    },
                    ret_ty,
                );
            }

            self.errors.push(Diagnostic::error(
                "E2014",
                format!("unknown function `{name}`"),
                span.clone(),
            ));
            return (
                IrExpr {
                    kind: IrExprKind::Unit,
                    ty: Type::Unit,
                    span: span.clone(),
                },
                CheckType::Unknown,
            );
        }

        self.errors.push(Diagnostic::error(
            "E2014",
            "expression is not callable",
            span.clone(),
        ));
        (
            IrExpr {
                kind: IrExprKind::Unit,
                ty: Type::Unit,
                span: span.clone(),
            },
            CheckType::Unknown,
        )
    }

    fn check_host_fn_call(
        &mut self,
        fn_sig: BuiltinFnSig,
        args: &[Expr],
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> (IrExpr, CheckType) {
        if let Some(cap) = fn_sig.required_capability {
            used_caps.insert(cap);
            self.require_capability(
                cap,
                &format!("call to `{}.{}`", fn_sig.module, fn_sig.name),
                span,
            );
        }

        if args.len() != fn_sig.params.len() {
            self.errors.push(Diagnostic::error(
                "E2014",
                format!(
                    "`{}.{}` expects {} argument(s), got {}",
                    fn_sig.module,
                    fn_sig.name,
                    fn_sig.params.len(),
                    args.len()
                ),
                span.clone(),
            ));
        }

        let mut ir_args = Vec::new();
        for (i, arg) in args.iter().enumerate() {
            let exp_ty = fn_sig.params.get(i).map(|(_, t)| CheckType::from_core(t));
            let (mut ir_arg, actual_ty) = self.check_expr(arg, env, exp_ty.as_ref(), used_caps);
            if let (Some((pname, _)), Some(exp)) = (fn_sig.params.get(i), exp_ty) {
                if !actual_ty.is_compatible(&exp) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "argument `{pname}` of `{}.{}` expected `{}`, found `{}`",
                            fn_sig.module,
                            fn_sig.name,
                            exp.display_name(),
                            actual_ty.display_name()
                        ),
                        arg.span().clone(),
                    ));
                } else {
                    ir_arg.ty = actual_ty.resolve_with_expected(&exp).to_core();
                }
            }
            ir_args.push(ir_arg);
        }

        let ret_ty = CheckType::from_core(&fn_sig.return_type);
        (
            IrExpr {
                kind: IrExprKind::Call {
                    callee: IrCallee::HostCapability {
                        module: fn_sig.module,
                        func: fn_sig.name,
                        capability: fn_sig.required_capability,
                    },
                    args: ir_args,
                },
                ty: fn_sig.return_type,
                span: span.clone(),
            },
            ret_ty,
        )
    }

    fn try_check_global_builtin(
        &mut self,
        name: &str,
        args: &[Expr],
        span: &Span,
        env: &mut Vec<BTreeMap<String, CheckType>>,
        used_caps: &mut BTreeSet<Capability>,
    ) -> Option<(Vec<IrExpr>, CheckType)> {
        match name {
            "len" => {
                if args.len() != 1 {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        "`len` expects 1 argument",
                        span.clone(),
                    ));
                    return Some((Vec::new(), CheckType::Int));
                }
                let (ir_a, ty_a) = self.check_expr(&args[0], env, None, used_caps);
                if !matches!(
                    ty_a,
                    CheckType::List(_) | CheckType::String | CheckType::Unknown
                ) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "`len` expects `List<T>` or `String`, found `{}`",
                            ty_a.display_name()
                        ),
                        args[0].span().clone(),
                    ));
                }
                Some((vec![ir_a], CheckType::Int))
            }
            "isSome" | "isNone" => {
                if args.len() != 1 {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        format!("`{name}` expects 1 argument"),
                        span.clone(),
                    ));
                    return Some((Vec::new(), CheckType::Bool));
                }
                let (ir_a, ty_a) = self.check_expr(&args[0], env, None, used_caps);
                if !matches!(ty_a, CheckType::Option(_) | CheckType::Unknown) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "`{name}` expects `Option<T>`, found `{}`",
                            ty_a.display_name()
                        ),
                        args[0].span().clone(),
                    ));
                }
                Some((vec![ir_a], CheckType::Bool))
            }
            "unwrapOr" => {
                if args.len() != 2 {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        "`unwrapOr` expects 2 arguments `(Option<T>, T)`",
                        span.clone(),
                    ));
                    return Some((Vec::new(), CheckType::Unknown));
                }
                let (mut ir_opt, ty_opt) = self.check_expr(&args[0], env, None, used_caps);
                let inner_exp = match &ty_opt {
                    CheckType::Option(i) if !i.has_unknown() => Some((**i).clone()),
                    CheckType::Option(_) | CheckType::Unknown => None,
                    other => {
                        self.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "`unwrapOr` first argument must be `Option<T>`, found `{}`",
                                other.display_name()
                            ),
                            args[0].span().clone(),
                        ));
                        None
                    }
                };
                let (ir_def, ty_def) =
                    self.check_expr(&args[1], env, inner_exp.as_ref(), used_caps);
                if let Some(exp) = &inner_exp {
                    if !ty_def.is_compatible(exp) {
                        self.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "`unwrapOr` default value expected `{}`, found `{}`",
                                exp.display_name(),
                                ty_def.display_name()
                            ),
                            args[1].span().clone(),
                        ));
                    }
                }
                let out_ty = match inner_exp {
                    Some(exp) => exp,
                    None => match &ty_opt {
                        CheckType::Option(i) => {
                            if !ty_def.is_compatible(i) {
                                self.errors.push(Diagnostic::error(
                                    "E2010",
                                    format!(
                                        "`unwrapOr` default value expected `{}`, found `{}`",
                                        i.display_name(),
                                        ty_def.display_name()
                                    ),
                                    args[1].span().clone(),
                                ));
                                (**i).clone()
                            } else {
                                let resolved = i.resolve_with_expected(&ty_def);
                                ir_opt.ty = CheckType::Option(Box::new(resolved.clone())).to_core();
                                resolved
                            }
                        }
                        _ => ty_def,
                    },
                };
                Some((vec![ir_opt, ir_def], out_ty))
            }
            "toString" => {
                if args.len() != 1 {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        "`toString` expects 1 argument",
                        span.clone(),
                    ));
                    return Some((Vec::new(), CheckType::String));
                }
                let (ir_a, _) = self.check_expr(&args[0], env, None, used_caps);
                Some((vec![ir_a], CheckType::String))
            }
            "log" => {
                if args.len() != 1 {
                    self.errors.push(Diagnostic::error(
                        "E2014",
                        "`log` expects 1 `String` argument",
                        span.clone(),
                    ));
                    return Some((Vec::new(), CheckType::Unit));
                }
                let (ir_a, ty_a) =
                    self.check_expr(&args[0], env, Some(&CheckType::String), used_caps);
                if !ty_a.is_compatible(&CheckType::String) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!("`log` expects `String`, found `{}`", ty_a.display_name()),
                        args[0].span().clone(),
                    ));
                }
                Some((vec![ir_a], CheckType::Unit))
            }
            _ => None,
        }
    }

    fn check_binary_op(
        &mut self,
        op: BinaryOp,
        left: &CheckType,
        right: &CheckType,
        span: &Span,
    ) -> CheckType {
        match op {
            BinaryOp::Add => match (left, right) {
                (CheckType::Int, CheckType::Int) => CheckType::Int,
                (CheckType::Float, CheckType::Float) => CheckType::Float,
                (CheckType::String, CheckType::String) => CheckType::String,
                (CheckType::Unknown, t) | (t, CheckType::Unknown) => t.clone(),
                _ => {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "cannot apply `+` to `{}` and `{}`",
                            left.display_name(),
                            right.display_name()
                        ),
                        span.clone(),
                    ));
                    CheckType::Unknown
                }
            },
            BinaryOp::Sub | BinaryOp::Mul | BinaryOp::Div | BinaryOp::Mod => match (left, right) {
                (CheckType::Int, CheckType::Int) => CheckType::Int,
                (CheckType::Float, CheckType::Float) => CheckType::Float,
                (CheckType::Unknown, t) | (t, CheckType::Unknown) => t.clone(),
                _ => {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "arithmetic operator requires matching numeric types, found `{}` and `{}`",
                            left.display_name(),
                            right.display_name()
                        ),
                        span.clone(),
                    ));
                    CheckType::Unknown
                }
            },
            BinaryOp::Lt | BinaryOp::Le | BinaryOp::Gt | BinaryOp::Ge => {
                if !left.is_compatible(right)
                    || !matches!(
                        left,
                        CheckType::Int | CheckType::Float | CheckType::String | CheckType::Unknown
                    )
                {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "cannot compare `{}` and `{}`",
                            left.display_name(),
                            right.display_name()
                        ),
                        span.clone(),
                    ));
                }
                CheckType::Bool
            }
            BinaryOp::Eq | BinaryOp::Ne => {
                if !left.is_compatible(right) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "cannot compare `{}` with `{}` for equality",
                            left.display_name(),
                            right.display_name()
                        ),
                        span.clone(),
                    ));
                }
                CheckType::Bool
            }
            BinaryOp::And | BinaryOp::Or => {
                if !left.is_compatible(&CheckType::Bool) || !right.is_compatible(&CheckType::Bool) {
                    self.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "logical operator requires `Bool` operands, found `{}` and `{}`",
                            left.display_name(),
                            right.display_name()
                        ),
                        span.clone(),
                    ));
                }
                CheckType::Bool
            }
        }
    }
}

fn lookup_var<'a>(env: &'a [BTreeMap<String, CheckType>], name: &str) -> Option<&'a CheckType> {
    for scope in env.iter().rev() {
        if let Some(ty) = scope.get(name) {
            return Some(ty);
        }
    }
    None
}
