use std::collections::BTreeMap;
use std::fmt;

use mesh_core::{Diagnostic, Span, Value};
use mesh_lang::{
    BinaryOp, IrAssignTarget, IrBlock, IrCallee, IrExpr, IrExprKind, IrStmt, IrViewNode,
    StdlibRegistry, TypedModule, UnaryOp,
};

use crate::isa::Instruction;
use crate::module::{
    CompiledAction, CompiledFn, CompiledHandler, CompiledModule, CompiledStateField,
    CompiledStream, CompiledViewNode, CompiledViewProp, CompiledWidget,
};

/// Error produced when lowering a `TypedModule` IR into bytecode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CompileBytecodeError {
    pub message: String,
}

impl CompileBytecodeError {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

impl fmt::Display for CompileBytecodeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "bytecode compilation error: {}", self.message)
    }
}

impl std::error::Error for CompileBytecodeError {}

/// Compiles MESH source code directly into a `.meshb` `CompiledModule` using built-in stdlib signatures.
pub fn compile_source_to_bytecode(
    source: &str,
    file_name: &str,
) -> Result<CompiledModule, Vec<Diagnostic>> {
    let ir = mesh_lang::compile_to_ir(source, file_name)?;
    compile_ir_to_bytecode(&ir).map_err(|e| {
        vec![Diagnostic::error(
            "E3001",
            e.message,
            Span::synthetic(file_name),
        )]
    })
}

/// Compiles MESH source code into a `CompiledModule` using a custom `StdlibRegistry`.
pub fn compile_source_to_bytecode_with_registry(
    source: &str,
    file_name: &str,
    registry: &StdlibRegistry,
) -> Result<CompiledModule, Vec<Diagnostic>> {
    let ir = mesh_lang::compile_to_ir_with_registry(source, file_name, registry)?;
    compile_ir_to_bytecode(&ir).map_err(|e| {
        vec![Diagnostic::error(
            "E3001",
            e.message,
            Span::synthetic(file_name),
        )]
    })
}

/// Compiles a verified `TypedModule` IR into a deterministic `CompiledModule`.
pub fn compile_ir_to_bytecode(ir: &TypedModule) -> Result<CompiledModule, CompileBytecodeError> {
    let mut compiler = ModuleCompiler::new(&ir.name);
    compiler.module.capabilities = ir.capabilities.clone();

    // Pre-assign function indices so mutual and forward calls resolve cleanly.
    for (idx, func) in ir.functions.iter().enumerate() {
        let fn_idx = u16::try_from(idx).map_err(|_| {
            CompileBytecodeError::new(format!("too many functions in module `{}`", ir.name))
        })?;
        compiler.fn_indices.insert(func.name.clone(), fn_idx);
    }

    // 1. Compile functions
    for func in &ir.functions {
        let mut fc = FnCompiler::new(&mut compiler);
        for (pname, _) in &func.params {
            fc.alloc_local(pname)?;
        }
        let entry_pc = fc.current_pc()?;
        if func.return_type == mesh_core::Type::Unit {
            fc.compile_block(&func.body, false)?;
            let unit_idx = fc.intern_const(Value::Unit)?;
            fc.emit(Instruction::PushConst(unit_idx));
        } else {
            fc.compile_block(&func.body, true)?;
        }
        fc.emit(Instruction::Return);
        let local_count = fc.max_locals;

        compiler.module.functions.push(CompiledFn {
            name: func.name.clone(),
            params: func.params.clone(),
            return_type: func.return_type.clone(),
            entry_pc,
            local_count,
            required_capabilities: func.required_capabilities.clone(),
        });
    }

    // 2. Compile event handlers (`on topic(param) { ... }`)
    for handler in &ir.handlers {
        let mut fc = FnCompiler::new(&mut compiler);
        fc.alloc_local(&handler.param_name)?;
        let entry_pc = fc.current_pc()?;
        fc.compile_block(&handler.body, false)?;
        let unit_idx = fc.intern_const(Value::Unit)?;
        fc.emit(Instruction::PushConst(unit_idx));
        fc.emit(Instruction::Return);
        let local_count = fc.max_locals;

        compiler.module.handlers.push(CompiledHandler {
            topic: handler.topic.clone(),
            param_name: handler.param_name.clone(),
            param_type: handler.param_type.clone(),
            entry_pc,
            local_count,
            required_capabilities: handler.required_capabilities.clone(),
        });
    }

    // 3. Compile stream initializers
    for stream in &ir.streams {
        let (init_pc, local_count) = compiler.compile_expr_thunk(&stream.init)?;
        compiler.module.streams.push(CompiledStream {
            name: stream.name.clone(),
            element_type: stream.element_type.clone(),
            init_pc,
            local_count,
        });
    }

    // 4. Compile widgets (state defaults, view node prop expressions, button actions)
    for widget in &ir.widgets {
        let mut state_fields = Vec::with_capacity(widget.state_fields.len());
        for sf in &widget.state_fields {
            let (default_pc, local_count) = compiler.compile_expr_thunk(&sf.default)?;
            state_fields.push(CompiledStateField {
                name: sf.name.clone(),
                ty: sf.ty.clone(),
                default_pc,
                local_count,
            });
        }

        let mut view = Vec::with_capacity(widget.view.len());
        for node in &widget.view {
            view.push(compiler.compile_view_node(node)?);
        }

        compiler.module.widgets.push(CompiledWidget {
            name: widget.name.clone(),
            width: widget.width,
            height: widget.height,
            x: widget.x,
            y: widget.y,
            always_on_top: widget.always_on_top,
            state_fields,
            view,
        });
    }

    Ok(compiler.module)
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
enum ConstKey {
    Unit,
    Bool(bool),
    Int(i64),
    Float(u64),
    String(String),
}

const MAX_COMPILE_DEPTH: usize = 300;

struct ModuleCompiler {
    module: CompiledModule,
    const_map: BTreeMap<ConstKey, u32>,
    fn_indices: BTreeMap<String, u16>,
}

impl ModuleCompiler {
    fn new(module_name: &str) -> Self {
        Self {
            module: CompiledModule::new(module_name),
            const_map: BTreeMap::new(),
            fn_indices: BTreeMap::new(),
        }
    }

    fn intern_const(&mut self, value: Value) -> Result<u32, CompileBytecodeError> {
        let key = match &value {
            Value::Unit => ConstKey::Unit,
            Value::Bool(b) => ConstKey::Bool(*b),
            Value::Int(i) => ConstKey::Int(*i),
            Value::Float(f) => ConstKey::Float(f.to_bits()),
            Value::String(s) => ConstKey::String(s.clone()),
            other => {
                return Err(CompileBytecodeError::new(format!(
                    "cannot intern non-primitive constant value `{}`",
                    other.type_label()
                )));
            }
        };
        if let Some(&idx) = self.const_map.get(&key) {
            return Ok(idx);
        }
        let idx = u32::try_from(self.module.constants.len())
            .map_err(|_| CompileBytecodeError::new("constant pool overflow (exceeds u32)"))?;
        self.module.constants.push(value);
        self.const_map.insert(key, idx);
        Ok(idx)
    }

    fn compile_expr_thunk(&mut self, expr: &IrExpr) -> Result<(u32, u16), CompileBytecodeError> {
        let mut fc = FnCompiler::new(self);
        let entry_pc = fc.current_pc()?;
        fc.compile_expr(expr)?;
        fc.emit(Instruction::Return);
        let local_count = fc.max_locals;
        Ok((entry_pc, local_count))
    }

    fn compile_action_block(
        &mut self,
        block: &IrBlock,
    ) -> Result<(u32, u16), CompileBytecodeError> {
        let mut fc = FnCompiler::new(self);
        let entry_pc = fc.current_pc()?;
        fc.compile_block(block, true)?;
        fc.emit(Instruction::Return);
        let local_count = fc.max_locals;
        Ok((entry_pc, local_count))
    }

    fn compile_view_node(
        &mut self,
        node: &IrViewNode,
    ) -> Result<CompiledViewNode, CompileBytecodeError> {
        self.compile_view_node_depth(node, 0)
    }

    fn compile_view_node_depth(
        &mut self,
        node: &IrViewNode,
        depth: usize,
    ) -> Result<CompiledViewNode, CompileBytecodeError> {
        if depth >= MAX_COMPILE_DEPTH {
            return Err(CompileBytecodeError::new(format!(
                "maximum view nesting depth ({MAX_COMPILE_DEPTH}) exceeded"
            )));
        }
        let mut compiled_props = Vec::new();
        let mut onclick_expr: Option<&IrExpr> = None;

        for (pname, pexpr) in &node.props {
            if node.kind == "button" && pname == "onClick" {
                onclick_expr = Some(pexpr);
                continue;
            }
            let (expr_pc, local_count) = self.compile_expr_thunk(pexpr)?;
            compiled_props.push(CompiledViewProp {
                name: pname.clone(),
                expr_pc,
                local_count,
            });
        }

        let action = if let Some(block) = &node.action {
            let (entry_pc, local_count) = self.compile_action_block(block)?;
            Some(CompiledAction {
                entry_pc,
                local_count,
            })
        } else if let Some(expr) = onclick_expr {
            let (entry_pc, local_count) = self.compile_expr_thunk(expr)?;
            Some(CompiledAction {
                entry_pc,
                local_count,
            })
        } else {
            None
        };

        let mut children = Vec::with_capacity(node.children.len());
        for child in &node.children {
            children.push(self.compile_view_node_depth(child, depth + 1)?);
        }

        Ok(CompiledViewNode {
            kind: node.kind.clone(),
            props: compiled_props,
            action,
            children,
        })
    }
}

struct FnCompiler<'a> {
    mc: &'a mut ModuleCompiler,
    scopes: Vec<BTreeMap<String, u16>>,
    max_locals: u16,
    depth: usize,
}

impl<'a> FnCompiler<'a> {
    fn new(mc: &'a mut ModuleCompiler) -> Self {
        Self {
            mc,
            scopes: vec![BTreeMap::new()],
            max_locals: 0,
            depth: 0,
        }
    }

    fn enter_depth(&mut self) -> Result<(), CompileBytecodeError> {
        if self.depth >= MAX_COMPILE_DEPTH {
            return Err(CompileBytecodeError::new(format!(
                "maximum bytecode compiler nesting depth ({MAX_COMPILE_DEPTH}) exceeded"
            )));
        }
        self.depth += 1;
        Ok(())
    }

    fn current_pc(&self) -> Result<u32, CompileBytecodeError> {
        u32::try_from(self.mc.module.instructions.len())
            .map_err(|_| CompileBytecodeError::new("instruction stream overflow (exceeds u32)"))
    }

    fn emit(&mut self, instr: Instruction) -> usize {
        let idx = self.mc.module.instructions.len();
        self.mc.module.instructions.push(instr);
        idx
    }

    fn patch_jump(&mut self, instr_idx: usize, target_pc: u32) {
        match &mut self.mc.module.instructions[instr_idx] {
            Instruction::Jump(pc) | Instruction::JumpIfFalse(pc) => *pc = target_pc,
            _ => unreachable!("attempted to patch non-jump instruction"),
        }
    }

    fn intern_const(&mut self, value: Value) -> Result<u32, CompileBytecodeError> {
        self.mc.intern_const(value)
    }

    fn push_scope(&mut self) {
        self.scopes.push(BTreeMap::new());
    }

    fn pop_scope(&mut self) {
        self.scopes.pop();
    }

    fn alloc_local(&mut self, name: &str) -> Result<u16, CompileBytecodeError> {
        let slot = self.max_locals;
        self.max_locals = self
            .max_locals
            .checked_add(1)
            .ok_or_else(|| CompileBytecodeError::new("local variable count exceeds u16::MAX"))?;
        if let Some(scope) = self.scopes.last_mut() {
            scope.insert(name.to_string(), slot);
        }
        Ok(slot)
    }

    fn lookup_local(&self, name: &str) -> Option<u16> {
        for scope in self.scopes.iter().rev() {
            if let Some(&slot) = scope.get(name) {
                return Some(slot);
            }
        }
        None
    }

    fn compile_block(
        &mut self,
        block: &IrBlock,
        expect_value: bool,
    ) -> Result<(), CompileBytecodeError> {
        self.enter_depth()?;
        let res = self.compile_block_inner(block, expect_value);
        self.depth -= 1;
        res
    }

    fn compile_block_inner(
        &mut self,
        block: &IrBlock,
        expect_value: bool,
    ) -> Result<(), CompileBytecodeError> {
        self.push_scope();
        for stmt in &block.stmts {
            self.compile_stmt(stmt)?;
        }

        if let Some(tail) = &block.tail {
            self.compile_expr(tail)?;
            if !expect_value {
                self.emit(Instruction::Pop);
            }
        } else if expect_value {
            let unit_idx = self.intern_const(Value::Unit)?;
            self.emit(Instruction::PushConst(unit_idx));
        }
        self.pop_scope();
        Ok(())
    }

    fn compile_stmt(&mut self, stmt: &IrStmt) -> Result<(), CompileBytecodeError> {
        match stmt {
            IrStmt::Let { name, value, .. } => {
                self.compile_expr(value)?;
                let slot = self.alloc_local(name)?;
                self.emit(Instruction::StoreLocal(slot));
                Ok(())
            }
            IrStmt::Assign { target, value } => {
                self.compile_expr(value)?;
                match target {
                    IrAssignTarget::Var(name) => {
                        if let Some(slot) = self.lookup_local(name) {
                            self.emit(Instruction::StoreLocal(slot));
                        } else {
                            self.emit(Instruction::StoreState(name.clone()));
                        }
                    }
                    IrAssignTarget::StateField(field) => {
                        self.emit(Instruction::StoreState(field.clone()));
                    }
                }
                Ok(())
            }
            IrStmt::Return(opt_expr) => {
                if let Some(expr) = opt_expr {
                    self.compile_expr(expr)?;
                } else {
                    let unit_idx = self.intern_const(Value::Unit)?;
                    self.emit(Instruction::PushConst(unit_idx));
                }
                self.emit(Instruction::Return);
                Ok(())
            }
            IrStmt::Emit { topic, payload, .. } => {
                self.compile_expr(payload)?;
                self.emit(Instruction::EmitEvent(topic.clone()));
                Ok(())
            }
            IrStmt::If {
                cond,
                then_block,
                else_block,
            } => {
                self.compile_expr(cond)?;
                let jif_idx = self.emit(Instruction::JumpIfFalse(0));
                self.compile_block(then_block, false)?;
                if let Some(eb) = else_block {
                    let jmp_end = self.emit(Instruction::Jump(0));
                    let else_pc = self.current_pc()?;
                    self.patch_jump(jif_idx, else_pc);
                    self.compile_block(eb, false)?;
                    let end_pc = self.current_pc()?;
                    self.patch_jump(jmp_end, end_pc);
                } else {
                    let end_pc = self.current_pc()?;
                    self.patch_jump(jif_idx, end_pc);
                }
                Ok(())
            }
            IrStmt::Expr(expr) => {
                self.compile_expr(expr)?;
                self.emit(Instruction::Pop);
                Ok(())
            }
        }
    }

    fn compile_expr(&mut self, expr: &IrExpr) -> Result<(), CompileBytecodeError> {
        self.enter_depth()?;
        let res = self.compile_expr_inner(expr);
        self.depth -= 1;
        res
    }

    fn compile_expr_inner(&mut self, expr: &IrExpr) -> Result<(), CompileBytecodeError> {
        match &expr.kind {
            IrExprKind::Int(v) => {
                let idx = self.intern_const(Value::Int(*v))?;
                self.emit(Instruction::PushConst(idx));
            }
            IrExprKind::Float(v) => {
                let idx = self.intern_const(Value::Float(*v))?;
                self.emit(Instruction::PushConst(idx));
            }
            IrExprKind::Bool(v) => {
                let idx = self.intern_const(Value::Bool(*v))?;
                self.emit(Instruction::PushConst(idx));
            }
            IrExprKind::String(s) => {
                let idx = self.intern_const(Value::String(s.clone()))?;
                self.emit(Instruction::PushConst(idx));
            }
            IrExprKind::Unit => {
                let idx = self.intern_const(Value::Unit)?;
                self.emit(Instruction::PushConst(idx));
            }
            IrExprKind::None => {
                self.emit(Instruction::MakeNone);
            }
            IrExprKind::Some(inner) => {
                self.compile_expr(inner)?;
                self.emit(Instruction::MakeSome);
            }
            IrExprKind::Var(name) => {
                if let Some(slot) = self.lookup_local(name) {
                    self.emit(Instruction::LoadLocal(slot));
                } else {
                    self.emit(Instruction::LoadState(name.clone()));
                }
            }
            IrExprKind::StateField(field) => {
                self.emit(Instruction::LoadState(field.clone()));
            }
            IrExprKind::Tuple(items) | IrExprKind::List(items) => {
                let len = u16::try_from(items.len())
                    .map_err(|_| CompileBytecodeError::new("list literal exceeds u16::MAX"))?;
                for item in items {
                    self.compile_expr(item)?;
                }
                self.emit(Instruction::MakeList(len));
            }
            IrExprKind::RecordInit { type_name, fields } => {
                let mut field_names = Vec::with_capacity(fields.len());
                for (fname, fexpr) in fields {
                    self.compile_expr(fexpr)?;
                    field_names.push(fname.clone());
                }
                self.emit(Instruction::MakeRecord(type_name.clone(), field_names));
            }
            IrExprKind::FieldAccess { object, field } => {
                self.compile_expr(object)?;
                self.emit(Instruction::GetField(field.clone()));
            }
            IrExprKind::Unary { op, expr: inner } => {
                self.compile_expr(inner)?;
                match op {
                    UnaryOp::Neg => self.emit(Instruction::Neg),
                    UnaryOp::Not => self.emit(Instruction::Not),
                };
            }
            IrExprKind::Binary {
                op: BinaryOp::And,
                left,
                right,
            } => {
                self.compile_expr(left)?;
                let jif_false = self.emit(Instruction::JumpIfFalse(0));
                self.compile_expr(right)?;
                let true_idx = self.intern_const(Value::Bool(true))?;
                self.emit(Instruction::PushConst(true_idx));
                self.emit(Instruction::And);
                let jmp_end = self.emit(Instruction::Jump(0));
                let false_pc = self.current_pc()?;
                self.patch_jump(jif_false, false_pc);
                let false_idx = self.intern_const(Value::Bool(false))?;
                self.emit(Instruction::PushConst(false_idx));
                let end_pc = self.current_pc()?;
                self.patch_jump(jmp_end, end_pc);
            }
            IrExprKind::Binary {
                op: BinaryOp::Or,
                left,
                right,
            } => {
                self.compile_expr(left)?;
                let jif_eval_right = self.emit(Instruction::JumpIfFalse(0));
                let true_idx = self.intern_const(Value::Bool(true))?;
                self.emit(Instruction::PushConst(true_idx));
                let jmp_end = self.emit(Instruction::Jump(0));
                let eval_right_pc = self.current_pc()?;
                self.patch_jump(jif_eval_right, eval_right_pc);
                self.compile_expr(right)?;
                let false_idx = self.intern_const(Value::Bool(false))?;
                self.emit(Instruction::PushConst(false_idx));
                self.emit(Instruction::Or);
                let end_pc = self.current_pc()?;
                self.patch_jump(jmp_end, end_pc);
            }
            IrExprKind::Binary { op, left, right } => {
                self.compile_expr(left)?;
                self.compile_expr(right)?;
                let instr = match op {
                    BinaryOp::Add => Instruction::Add,
                    BinaryOp::Sub => Instruction::Sub,
                    BinaryOp::Mul => Instruction::Mul,
                    BinaryOp::Div => Instruction::Div,
                    BinaryOp::Mod => Instruction::Mod,
                    BinaryOp::Eq => Instruction::Eq,
                    BinaryOp::Ne => Instruction::Ne,
                    BinaryOp::Lt => Instruction::Lt,
                    BinaryOp::Le => Instruction::Le,
                    BinaryOp::Gt => Instruction::Gt,
                    BinaryOp::Ge => Instruction::Ge,
                    BinaryOp::And | BinaryOp::Or => unreachable!("handled above"),
                };
                self.emit(instr);
            }
            IrExprKind::If {
                cond,
                then_block,
                else_block,
            } => {
                self.compile_expr(cond)?;
                let jif_idx = self.emit(Instruction::JumpIfFalse(0));
                self.compile_block(then_block, true)?;
                let jmp_end = self.emit(Instruction::Jump(0));
                let else_pc = self.current_pc()?;
                self.patch_jump(jif_idx, else_pc);
                if let Some(eb) = else_block {
                    self.compile_block(eb, true)?;
                } else {
                    let unit_idx = self.intern_const(Value::Unit)?;
                    self.emit(Instruction::PushConst(unit_idx));
                }
                let end_pc = self.current_pc()?;
                self.patch_jump(jmp_end, end_pc);
            }
            IrExprKind::Call { callee, args } => {
                let argc = u8::try_from(args.len()).map_err(|_| {
                    CompileBytecodeError::new("function call argument count exceeds u8::MAX")
                })?;
                for arg in args {
                    self.compile_expr(arg)?;
                }
                match callee {
                    IrCallee::Local(name) => {
                        let fn_idx = *self.mc.fn_indices.get(name).ok_or_else(|| {
                            CompileBytecodeError::new(format!("unknown local function `{name}`"))
                        })?;
                        self.emit(Instruction::CallFn(fn_idx, argc));
                    }
                    IrCallee::HostCapability {
                        module,
                        func,
                        capability,
                    } => {
                        self.emit(Instruction::CallCapability {
                            cap: *capability,
                            module: module.clone(),
                            func: func.clone(),
                            argc,
                        });
                    }
                    IrCallee::Builtin { name } => match name.as_str() {
                        "isSome" => {
                            self.emit(Instruction::IsSome);
                        }
                        "isNone" => {
                            self.emit(Instruction::IsSome);
                            self.emit(Instruction::Not);
                        }
                        _ => {
                            self.emit(Instruction::CallBuiltin {
                                name: name.clone(),
                                argc,
                            });
                        }
                    },
                }
            }
        }
        Ok(())
    }
}
