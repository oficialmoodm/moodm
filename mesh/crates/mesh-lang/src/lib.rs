//! MESH Language Frontend: Lexer, Recursive-Descent Parser, AST, Stdlib Signatures,
//! Static Type & Capability Checker, and Typed IR Lowering.

pub mod ast;
pub mod checker;
pub mod ir;
pub mod lexer;
pub mod lower;
pub mod parser;
pub mod stdlib_sigs;

use std::collections::{BTreeMap, BTreeSet};

use mesh_core::{Diagnostic, Span};

pub use ast::{BinaryOp, ModuleAst, UnaryOp};
pub use ir::{
    IrAssignTarget, IrBlock, IrCallee, IrExpr, IrExprKind, IrFunction, IrHandler, IrRecord,
    IrStateField, IrStmt, IrStream, IrViewNode, IrWidget, TypedModule,
};
pub use lexer::{tokenize, Token, TokenKind};
pub use parser::parse;
pub use stdlib_sigs::StdlibRegistry;

/// Compiles a single `.mesh` source file into a verified `TypedModule` IR.
pub fn compile_to_ir(source: &str, file_name: &str) -> Result<TypedModule, Vec<Diagnostic>> {
    let registry = StdlibRegistry::with_builtins();
    compile_to_ir_with_registry(source, file_name, &registry)
}

/// Compiles a single `.mesh` source file using a custom `StdlibRegistry`.
pub fn compile_to_ir_with_registry(
    source: &str,
    file_name: &str,
    registry: &StdlibRegistry,
) -> Result<TypedModule, Vec<Diagnostic>> {
    let tokens = tokenize(source, file_name)?;
    let ast = parse(&tokens, file_name)?;
    lower::check_and_lower(&ast, registry)
}

/// Typechecks a `.mesh` source file without returning IR (returns declared capabilities + module name on success).
pub fn check_source(source: &str, file_name: &str) -> Result<TypedModule, Vec<Diagnostic>> {
    compile_to_ir(source, file_name)
}

/// Compiles multiple `.mesh` modules together, checking imports and detecting missing or cyclic dependencies.
pub fn compile_modules(
    sources: &[(&str, &str)],
    base_registry: Option<&StdlibRegistry>,
) -> Result<Vec<TypedModule>, Vec<Diagnostic>> {
    let mut registry = base_registry
        .cloned()
        .unwrap_or_else(StdlibRegistry::with_builtins);
    let mut parsed: Vec<(String, ModuleAst)> = Vec::new();
    let mut all_errors = Vec::new();

    for (file_name, source) in sources {
        match tokenize(source, file_name).and_then(|toks| parse(&toks, file_name)) {
            Ok(ast) => {
                let mod_name = ast
                    .module_decl
                    .as_ref()
                    .map(|m| m.name.joined())
                    .unwrap_or_else(|| (*file_name).to_string());
                parsed.push((mod_name, ast));
            }
            Err(mut errs) => all_errors.append(&mut errs),
        }
    }

    if !all_errors.is_empty() {
        return Err(all_errors);
    }

    // Build dependency graph among user modules for cycle detection
    let user_mod_names: BTreeSet<String> = parsed.iter().map(|(n, _)| n.clone()).collect();
    let mut deps: BTreeMap<String, Vec<(String, Span)>> = BTreeMap::new();
    for (name, ast) in &parsed {
        let mut mod_deps = Vec::new();
        for u in &ast.uses {
            let target = u.path.joined();
            if user_mod_names.contains(&target) {
                mod_deps.push((target, u.span.clone()));
            }
        }
        deps.insert(name.clone(), mod_deps);
    }

    if let Some(cycle_err) = detect_import_cycle(&deps) {
        return Err(vec![cycle_err]);
    }

    // Register user module records into registry so cross-module imports typecheck
    for (_, ast) in &parsed {
        if ast.module_decl.is_some() {
            let _ = registry.register_mesh_ast(ast);
        }
    }

    let mut compiled = Vec::new();
    for (_, ast) in &parsed {
        match lower::check_and_lower(ast, &registry) {
            Ok(ir) => compiled.push(ir),
            Err(mut errs) => all_errors.append(&mut errs),
        }
    }

    if all_errors.is_empty() {
        Ok(compiled)
    } else {
        Err(all_errors)
    }
}

fn detect_import_cycle(deps: &BTreeMap<String, Vec<(String, Span)>>) -> Option<Diagnostic> {
    #[derive(Clone, Copy, PartialEq, Eq)]
    enum State {
        Visiting,
        Visited,
    }

    fn dfs(
        node: &str,
        deps: &BTreeMap<String, Vec<(String, Span)>>,
        states: &mut BTreeMap<String, State>,
    ) -> Option<Diagnostic> {
        states.insert(node.to_string(), State::Visiting);
        if let Some(edges) = deps.get(node) {
            for (next, span) in edges {
                match states.get(next) {
                    Some(State::Visiting) => {
                        return Some(Diagnostic::error(
                            "E2021",
                            format!("cyclic module import detected: `{node}` -> `{next}`"),
                            span.clone(),
                        ));
                    }
                    None => {
                        if let Some(err) = dfs(next, deps, states) {
                            return Some(err);
                        }
                    }
                    Some(State::Visited) => {}
                }
            }
        }
        states.insert(node.to_string(), State::Visited);
        None
    }

    let mut states = BTreeMap::new();
    for node in deps.keys() {
        if !states.contains_key(node) {
            if let Some(err) = dfs(node, deps, &mut states) {
                return Some(err);
            }
        }
    }
    None
}
