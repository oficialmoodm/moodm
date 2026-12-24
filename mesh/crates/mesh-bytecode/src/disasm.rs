use std::fmt::Write;

use mesh_core::Value;

use crate::isa::Instruction;
use crate::module::{CompiledModule, CompiledViewNode};

/// Produces a deterministic, human-readable disassembly of a `CompiledModule`.
pub fn disassemble(module: &CompiledModule) -> String {
    let mut out = String::new();

    writeln!(out, "; MESH Bytecode Disassembly (.meshb)").unwrap();
    writeln!(out, "module: {}", module.module_name).unwrap();
    writeln!(out, "format_version: {}", module.format_version).unwrap();
    writeln!(out, "schema_version: {}", module.schema_version).unwrap();
    writeln!(out, "flags: 0x{:08x}", module.flags).unwrap();

    writeln!(out, "\ncapabilities ({}):", module.capabilities.len()).unwrap();
    if module.capabilities.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for cap in &module.capabilities {
            writeln!(out, "  - {} (id={})", cap.as_str(), cap.id()).unwrap();
        }
    }

    writeln!(out, "\nconstants ({}):", module.constants.len()).unwrap();
    if module.constants.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for (i, val) in module.constants.iter().enumerate() {
            writeln!(out, "  [{i}] {}", format_const(val)).unwrap();
        }
    }

    writeln!(out, "\nstreams ({}):", module.streams.len()).unwrap();
    if module.streams.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for stream in &module.streams {
            writeln!(
                out,
                "  stream {}: {} [init_pc={}, locals={}]",
                stream.name, stream.element_type, stream.init_pc, stream.local_count
            )
            .unwrap();
        }
    }

    writeln!(out, "\nfunctions ({}):", module.functions.len()).unwrap();
    if module.functions.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for (idx, func) in module.functions.iter().enumerate() {
            let params: Vec<String> = func
                .params
                .iter()
                .map(|(n, t)| format!("{n}: {t}"))
                .collect();
            let caps: Vec<&str> = func
                .required_capabilities
                .iter()
                .map(|c| c.as_str())
                .collect();
            writeln!(
                out,
                "  fn #{idx} {}({}) -> {} [entry_pc={}, locals={}, caps=[{}]]",
                func.name,
                params.join(", "),
                func.return_type,
                func.entry_pc,
                func.local_count,
                caps.join(", ")
            )
            .unwrap();
        }
    }

    writeln!(out, "\nhandlers ({}):", module.handlers.len()).unwrap();
    if module.handlers.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for handler in &module.handlers {
            let caps: Vec<&str> = handler
                .required_capabilities
                .iter()
                .map(|c| c.as_str())
                .collect();
            writeln!(
                out,
                "  on {}({}: {}) [entry_pc={}, locals={}, caps=[{}]]",
                handler.topic,
                handler.param_name,
                handler.param_type,
                handler.entry_pc,
                handler.local_count,
                caps.join(", ")
            )
            .unwrap();
        }
    }

    writeln!(out, "\nwidgets ({}):", module.widgets.len()).unwrap();
    if module.widgets.is_empty() {
        writeln!(out, "  (none)").unwrap();
    } else {
        for widget in &module.widgets {
            writeln!(
                out,
                "  widget {} (size=({}, {}), position=({}, {}), always_on_top={})",
                widget.name, widget.width, widget.height, widget.x, widget.y, widget.always_on_top
            )
            .unwrap();
            writeln!(out, "    state ({}):", widget.state_fields.len()).unwrap();
            for sf in &widget.state_fields {
                writeln!(
                    out,
                    "      {}: {} [default_pc={}, locals={}]",
                    sf.name, sf.ty, sf.default_pc, sf.local_count
                )
                .unwrap();
            }
            writeln!(out, "    view ({}):", widget.view.len()).unwrap();
            for node in &widget.view {
                format_view_node(&mut out, node, 3);
            }
        }
    }

    writeln!(out, "\ninstructions ({}):", module.instructions.len()).unwrap();
    for (pc, instr) in module.instructions.iter().enumerate() {
        let comment = match instr {
            Instruction::PushConst(idx) => module
                .constants
                .get(*idx as usize)
                .map(|v| format!(" ; {}", format_const(v)))
                .unwrap_or_default(),
            Instruction::CallFn(idx, _) | Instruction::SpawnTask(idx, _) => module
                .functions
                .get(*idx as usize)
                .map(|f| format!(" ; fn {}", f.name))
                .unwrap_or_default(),
            _ => String::new(),
        };
        writeln!(out, "  {pc:04}: {instr}{comment}").unwrap();
    }

    out
}

fn format_view_node(out: &mut String, node: &CompiledViewNode, indent: usize) {
    let pad = "  ".repeat(indent);
    let props: Vec<String> = node
        .props
        .iter()
        .map(|p| format!("{}: pc={}", p.name, p.expr_pc))
        .collect();
    let act_str = match &node.action {
        Some(a) => format!(" action_pc={}", a.entry_pc),
        None => String::new(),
    };
    writeln!(out, "{pad}{}({}){act_str}", node.kind, props.join(", ")).unwrap();
    for child in &node.children {
        format_view_node(out, child, indent + 1);
    }
}

fn format_const(val: &Value) -> String {
    match val {
        Value::Unit => "Unit".to_string(),
        Value::Int(i) => format!("Int({i})"),
        Value::Float(f) => format!("Float({f})"),
        Value::Bool(b) => format!("Bool({b})"),
        Value::String(s) => format!("String({s:?})"),
        other => format!("{other}"),
    }
}
