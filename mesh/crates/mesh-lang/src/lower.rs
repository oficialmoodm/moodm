use std::collections::{BTreeMap, BTreeSet};

use mesh_core::{Capability, Diagnostic, Type};

use crate::ast::*;
use crate::checker::{CheckType, Checker};
use crate::ir::*;
use crate::stdlib_sigs::StdlibRegistry;

/// Typechecks, capability-checks, and lowers a parsed `ModuleAst` into a `TypedModule`.
pub fn check_and_lower(
    ast: &ModuleAst,
    registry: &StdlibRegistry,
) -> Result<TypedModule, Vec<Diagnostic>> {
    let mut checker = Checker::new(registry);
    checker.check_and_lower_headers(ast);

    // Lower streams
    let mut ir_streams = Vec::new();
    let mut empty_env = vec![BTreeMap::new()];
    let mut dummy_caps = BTreeSet::new();
    for s in &ast.streams {
        if checker.module_streams.contains_key(&s.name) {
            checker.errors.push(Diagnostic::error(
                "E2008",
                format!("duplicate stream definition `{}`", s.name),
                s.span.clone(),
            ));
        } else if checker.widget_state.contains_key(&s.name) {
            checker.errors.push(Diagnostic::error(
                "E2008",
                format!(
                    "stream `{}` collides with widget `state` field `{}` in the same module",
                    s.name, s.name
                ),
                s.span.clone(),
            ));
        }
        let annot = s.ty.as_ref().map(|t| checker.resolve_type_expr(t));
        let (mut ir_init, init_ty) =
            checker.check_expr(&s.init, &mut empty_env, annot.as_ref(), &mut dummy_caps);
        let elem_ty = match annot {
            Some(exp) => {
                if !init_ty.is_compatible(&exp) {
                    checker.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "stream `{}` initializer expected `{}`, found `{}`",
                            s.name,
                            exp.display_name(),
                            init_ty.display_name()
                        ),
                        s.span.clone(),
                    ));
                    exp
                } else {
                    let resolved = init_ty.resolve_with_expected(&exp);
                    ir_init.ty = resolved.to_core();
                    resolved
                }
            }
            None => init_ty,
        };
        checker
            .module_streams
            .insert(s.name.clone(), elem_ty.clone());
        ir_streams.push(IrStream {
            name: s.name.clone(),
            element_type: elem_ty.to_core(),
            init: ir_init,
        });
    }

    // Lower functions
    let mut ir_functions = Vec::new();
    for func in &ast.functions {
        let mut fn_env = vec![BTreeMap::new()];
        let mut ir_params = Vec::new();
        for p in &func.params {
            let pty = checker.resolve_type_expr(&p.ty);
            fn_env[0].insert(p.name.clone(), pty.clone());
            ir_params.push((p.name.clone(), pty.to_core()));
        }
        let ret_ty = func
            .return_type
            .as_ref()
            .map(|t| checker.resolve_type_expr(t))
            .unwrap_or(CheckType::Unit);

        let mut used_caps = BTreeSet::new();
        let (ir_body, tail_ty) = checker.check_block(
            &func.body,
            &mut fn_env,
            Some(&ret_ty),
            Some(&ret_ty),
            &mut used_caps,
        );

        if ret_ty != CheckType::Unit && func.body.tail.is_some() && !tail_ty.is_compatible(&ret_ty)
        {
            checker.errors.push(Diagnostic::error(
                "E2010",
                format!(
                    "function `{}` expected return type `{}`, found `{}`",
                    func.name,
                    ret_ty.display_name(),
                    tail_ty.display_name()
                ),
                func.span.clone(),
            ));
        } else if ret_ty != CheckType::Unit
            && func.body.tail.is_none()
            && !has_guaranteed_return(&func.body)
        {
            checker.errors.push(Diagnostic::error(
                "E2010",
                format!(
                    "function `{}` must return `{}`",
                    func.name,
                    ret_ty.display_name()
                ),
                func.span.clone(),
            ));
        }

        ir_functions.push(IrFunction {
            name: func.name.clone(),
            params: ir_params,
            return_type: ret_ty.to_core(),
            body: ir_body,
            required_capabilities: used_caps.into_iter().collect(),
        });
    }

    // Lower event handlers (`on topic(param: Type) { ... }`)
    let mut ir_handlers = Vec::new();
    for handler in &ast.handlers {
        let topic_name = handler.topic.joined();
        let expected_topic_ty = checker.resolve_topic_type(&topic_name, &handler.topic.span);
        let declared_param_ty = handler
            .param_type
            .as_ref()
            .map(|t| checker.resolve_type_expr(t));

        let param_ty = match (expected_topic_ty, declared_param_ty) {
            (Some(exp), Some(decl)) => {
                if !decl.is_compatible(&exp) {
                    checker.errors.push(Diagnostic::error(
                        "E2010",
                        format!(
                            "handler for `{topic_name}` expects payload type `{}`, found `{}`",
                            exp.display_name(),
                            decl.display_name()
                        ),
                        handler.span.clone(),
                    ));
                }
                exp
            }
            (Some(exp), None) => exp,
            (None, Some(decl)) => {
                checker
                    .custom_topics
                    .insert(topic_name.clone(), decl.clone());
                decl
            }
            (None, None) => {
                checker.errors.push(Diagnostic::error(
                    "E2011",
                    format!(
                        "cannot infer payload type for custom topic `{topic_name}`; add `: Type`"
                    ),
                    handler.span.clone(),
                ));
                CheckType::Unknown
            }
        };

        let mut h_env = vec![BTreeMap::new()];
        h_env[0].insert(handler.param_name.clone(), param_ty.clone());
        let mut used_caps = BTreeSet::new();
        checker.require_topic_capability(
            &topic_name,
            &format!("handler `on {topic_name}`"),
            &handler.topic.span,
            &mut used_caps,
        );
        let (ir_body, _) = checker.check_block(
            &handler.body,
            &mut h_env,
            Some(&CheckType::Unit),
            None,
            &mut used_caps,
        );

        ir_handlers.push(IrHandler {
            topic: topic_name,
            param_name: handler.param_name.clone(),
            param_type: param_ty.to_core(),
            body: ir_body,
            required_capabilities: used_caps.into_iter().collect(),
        });
    }

    // Lower widgets
    let mut ir_widgets = Vec::new();
    for widget in &ast.widgets {
        checker.require_capability(
            Capability::UiOverlay,
            &format!("widget `{}`", widget.name),
            &widget.span,
        );

        let mut width = 320i64;
        let mut height = 120i64;
        let mut x = 24i64;
        let mut y = 24i64;
        let mut always_on_top = false;

        let mut w_env = vec![BTreeMap::new()];
        let mut w_caps = BTreeSet::new();

        for prop in &widget.props {
            match prop.name.as_str() {
                "size" => {
                    let expected = CheckType::Tuple(vec![CheckType::Int, CheckType::Int]);
                    let (ir_val, ty) =
                        checker.check_expr(&prop.value, &mut w_env, Some(&expected), &mut w_caps);
                    if !ty.is_compatible(&expected) {
                        checker.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "widget property `size` expected `(Int, Int)`, found `{}`",
                                ty.display_name()
                            ),
                            prop.span.clone(),
                        ));
                    } else if let IrExprKind::Tuple(items) = ir_val.kind {
                        if let (Some(IrExprKind::Int(w)), Some(IrExprKind::Int(h))) = (
                            items.first().map(|e| &e.kind),
                            items.get(1).map(|e| &e.kind),
                        ) {
                            width = *w;
                            height = *h;
                        }
                    }
                }
                "position" => {
                    let expected = CheckType::Tuple(vec![CheckType::Int, CheckType::Int]);
                    let (ir_val, ty) =
                        checker.check_expr(&prop.value, &mut w_env, Some(&expected), &mut w_caps);
                    if !ty.is_compatible(&expected) {
                        checker.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "widget property `position` expected `(Int, Int)`, found `{}`",
                                ty.display_name()
                            ),
                            prop.span.clone(),
                        ));
                    } else if let IrExprKind::Tuple(items) = ir_val.kind {
                        if let (Some(IrExprKind::Int(px)), Some(IrExprKind::Int(py))) = (
                            items.first().map(|e| &e.kind),
                            items.get(1).map(|e| &e.kind),
                        ) {
                            x = *px;
                            y = *py;
                        }
                    }
                }
                "alwaysOnTop" => {
                    let (ir_val, ty) = checker.check_expr(
                        &prop.value,
                        &mut w_env,
                        Some(&CheckType::Bool),
                        &mut w_caps,
                    );
                    if !ty.is_compatible(&CheckType::Bool) {
                        checker.errors.push(Diagnostic::error(
                            "E2010",
                            format!(
                                "widget property `alwaysOnTop` expected `Bool`, found `{}`",
                                ty.display_name()
                            ),
                            prop.span.clone(),
                        ));
                    } else if let IrExprKind::Bool(b) = ir_val.kind {
                        always_on_top = b;
                    }
                }
                _ => {
                    checker.check_expr(&prop.value, &mut w_env, None, &mut w_caps);
                }
            }
        }

        let mut ir_state_fields = Vec::new();
        for sf in &widget.state_fields {
            let fty = checker.resolve_type_expr(&sf.ty);
            let (mut ir_def, def_ty) =
                checker.check_expr(&sf.default, &mut w_env, Some(&fty), &mut w_caps);
            if !def_ty.is_compatible(&fty) {
                checker.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "widget state field `{}` default expected `{}`, found `{}`",
                        sf.name,
                        fty.display_name(),
                        def_ty.display_name()
                    ),
                    sf.span.clone(),
                ));
            } else {
                ir_def.ty = def_ty.resolve_with_expected(&fty).to_core();
            }
            ir_state_fields.push(IrStateField {
                name: sf.name.clone(),
                ty: fty.to_core(),
                default: ir_def,
            });
        }

        let mut ir_view = Vec::new();
        for node in &widget.view {
            ir_view.push(lower_view_node(&mut checker, node, &mut w_env, &mut w_caps));
        }

        ir_widgets.push(IrWidget {
            name: widget.name.clone(),
            width,
            height,
            x,
            y,
            always_on_top,
            state_fields: ir_state_fields,
            view: ir_view,
        });
    }

    if checker.errors.is_empty() {
        Ok(TypedModule {
            name: checker.module_name,
            imports: checker.imports,
            capabilities: checker.cap_list,
            records: checker.local_records,
            functions: ir_functions,
            streams: ir_streams,
            handlers: ir_handlers,
            widgets: ir_widgets,
        })
    } else {
        Err(checker.errors)
    }
}

const MAX_LOWER_DEPTH: usize = 300;

fn lower_view_node(
    checker: &mut Checker<'_>,
    node: &ViewNode,
    env: &mut Vec<BTreeMap<String, CheckType>>,
    used_caps: &mut BTreeSet<Capability>,
) -> IrViewNode {
    lower_view_node_depth(checker, node, env, used_caps, 0)
}

fn lower_view_node_depth(
    checker: &mut Checker<'_>,
    node: &ViewNode,
    env: &mut Vec<BTreeMap<String, CheckType>>,
    used_caps: &mut BTreeSet<Capability>,
    depth: usize,
) -> IrViewNode {
    if depth >= MAX_LOWER_DEPTH {
        checker.errors.push(Diagnostic::error(
            "E2022",
            format!("maximum view nesting depth ({MAX_LOWER_DEPTH}) exceeded"),
            node.span.clone(),
        ));
        return IrViewNode {
            kind: node.kind.clone(),
            props: Vec::new(),
            action: None,
            children: Vec::new(),
        };
    }
    let mut ir_props = Vec::new();
    for prop in &node.props {
        let expected_prop_ty = expected_view_prop_type(&node.kind, &prop.name);
        let (ir_val, actual_ty) =
            checker.check_expr(&prop.value, env, expected_prop_ty.as_ref(), used_caps);
        if let Some(exp) = expected_prop_ty {
            if !actual_ty.is_compatible(&exp) {
                checker.errors.push(Diagnostic::error(
                    "E2010",
                    format!(
                        "view `{}` prop `{}` expected `{}`, found `{}`",
                        node.kind,
                        prop.name,
                        exp.display_name(),
                        actual_ty.display_name()
                    ),
                    prop.span.clone(),
                ));
            }
        }
        ir_props.push((prop.name.clone(), ir_val));
    }

    let ir_action = node.action.as_ref().map(|blk| {
        checker
            .check_block(blk, env, Some(&CheckType::Unit), None, used_caps)
            .0
    });

    let ir_children = node
        .children
        .iter()
        .map(|child| lower_view_node_depth(checker, child, env, used_caps, depth + 1))
        .collect();

    IrViewNode {
        kind: node.kind.clone(),
        props: ir_props,
        action: ir_action,
        children: ir_children,
    }
}

fn expected_view_prop_type(node_kind: &str, prop_name: &str) -> Option<CheckType> {
    match (node_kind, prop_name) {
        ("cover", "source") => Some(CheckType::String),
        ("cover", "size") => Some(CheckType::Int),
        ("text", "value") => Some(CheckType::String),
        ("text", "role") => Some(CheckType::String),
        ("button", "label") => Some(CheckType::String),
        _ => None,
    }
}

fn has_guaranteed_return(block: &Block) -> bool {
    has_guaranteed_return_depth(block, 0)
}

fn has_guaranteed_return_depth(block: &Block, depth: usize) -> bool {
    if depth >= MAX_LOWER_DEPTH {
        return false;
    }
    for s in &block.stmts {
        match s {
            Stmt::Return { .. } => return true,
            Stmt::If {
                then_block,
                else_block: Some(eb),
                ..
            } if has_guaranteed_return_depth(then_block, depth + 1)
                && has_guaranteed_return_depth(eb, depth + 1) =>
            {
                return true;
            }
            _ => {}
        }
    }
    false
}

/// Converts a `Type` in `TypedModule` cleanly when inspecting.
pub fn type_summary(ty: &Type) -> String {
    ty.to_string()
}
