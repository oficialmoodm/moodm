use std::collections::BTreeMap;

use mesh_bytecode::{CompiledViewNode, CompiledWidget};
use mesh_core::{Capability, Value};

use crate::capability::enforce_capability;
use crate::error::RuntimeError;
use crate::vm::Vm;

/// Runtime projection of a declarative `.mesh` `widget` block.
#[derive(Debug, Clone, PartialEq)]
pub struct WidgetProjection {
    pub name: String,
    pub size: (i64, i64),
    pub position: (i64, i64),
    pub always_on_top: bool,
    pub visible: bool,
    pub state: BTreeMap<String, Value>,
    pub view_tree: Vec<WidgetViewNode>,
}

impl WidgetProjection {
    /// Returns the evaluated `value` string of the first `text` node whose `role` prop matches `role`.
    pub fn find_text_by_role(&self, role: &str) -> Option<&str> {
        find_text_in_nodes(&self.view_tree, role)
    }

    /// Returns the first `button` node whose `id` or `label` prop matches `label_or_id`.
    pub fn find_button(&self, label_or_id: &str) -> Option<&WidgetViewNode> {
        find_button_in_nodes(&self.view_tree, label_or_id)
    }

    /// Converts the projected widget state into a `WidgetSnapshot` record value.
    pub fn to_snapshot_value(&self) -> Value {
        let mut fields = BTreeMap::new();
        fields.insert("name".to_string(), Value::String(self.name.clone()));
        fields.insert(
            "title".to_string(),
            self.state
                .get("title")
                .cloned()
                .unwrap_or_else(|| Value::String(String::new())),
        );
        fields.insert(
            "artist".to_string(),
            self.state
                .get("artist")
                .cloned()
                .unwrap_or_else(|| Value::String(String::new())),
        );
        fields.insert(
            "playing".to_string(),
            self.state
                .get("playing")
                .cloned()
                .unwrap_or(Value::Bool(false)),
        );
        Value::record("WidgetSnapshot", fields)
    }
}

/// Evaluated view node inside a [`WidgetProjection`].
#[derive(Debug, Clone, PartialEq)]
pub struct WidgetViewNode {
    pub kind: String,
    pub props: BTreeMap<String, Value>,
    pub has_action: bool,
    pub children: Vec<WidgetViewNode>,
}

/// Instantiates and projects a declarative widget, strictly enforcing `Capability::UiOverlay`.
pub fn instantiate_widget(
    vm: &mut Vm,
    module_id: &str,
    widget_name: &str,
) -> Result<WidgetProjection, RuntimeError> {
    project_widget(vm, module_id, widget_name)
}

/// Evaluates widget state and view property expressions against live VM state to produce
/// a [`WidgetProjection`]. Enforces `Capability::UiOverlay` in both manifest and runtime policy.
pub fn project_widget(
    vm: &mut Vm,
    module_id: &str,
    widget_name: &str,
) -> Result<WidgetProjection, RuntimeError> {
    enforce_capability(
        &vm.module().capabilities,
        vm.policy(),
        Capability::UiOverlay,
        &format!("project widget `{widget_name}`"),
    )?;

    let compiled: CompiledWidget = vm
        .module()
        .widgets
        .iter()
        .find(|w| w.name == widget_name)
        .cloned()
        .ok_or_else(|| RuntimeError::WidgetNotFound {
            module_id: module_id.to_string(),
            widget_name: widget_name.to_string(),
        })?;

    let mut state = BTreeMap::new();
    for sf in &compiled.state_fields {
        let val = if let Some(existing) = vm.get_state(&sf.name) {
            existing.clone()
        } else {
            let evaluated = vm.execute_thunk(sf.default_pc, sf.local_count)?;
            vm.set_state(sf.name.clone(), evaluated.clone())?;
            evaluated
        };
        state.insert(sf.name.clone(), val);
    }

    let mut view_tree = Vec::with_capacity(compiled.view.len());
    for node in &compiled.view {
        view_tree.push(project_view_node(vm, node)?);
    }

    Ok(WidgetProjection {
        name: compiled.name,
        size: (compiled.width, compiled.height),
        position: (compiled.x, compiled.y),
        always_on_top: compiled.always_on_top,
        visible: vm.is_widget_visible(widget_name),
        state,
        view_tree,
    })
}

/// Locates a widget button by `label` or `id`, executes its compiled `onClick` action in `vm`
/// under `Capability::UiOverlay` and any action capability (e.g., `Capability::MediaControl`),
/// and returns the re-projected [`WidgetProjection`].
pub fn trigger_widget_action_on_vm(
    vm: &mut Vm,
    module_id: &str,
    widget_name: &str,
    button_label_or_id: &str,
) -> Result<WidgetProjection, RuntimeError> {
    enforce_capability(
        &vm.module().capabilities,
        vm.policy(),
        Capability::UiOverlay,
        &format!("trigger action `{button_label_or_id}` on widget `{widget_name}`"),
    )?;

    let compiled: CompiledWidget = vm
        .module()
        .widgets
        .iter()
        .find(|w| w.name == widget_name)
        .cloned()
        .ok_or_else(|| RuntimeError::WidgetNotFound {
            module_id: module_id.to_string(),
            widget_name: widget_name.to_string(),
        })?;

    let action =
        find_matching_action(vm, &compiled.view, button_label_or_id)?.ok_or_else(|| {
            RuntimeError::WidgetActionNotFound {
                module_id: module_id.to_string(),
                widget_name: widget_name.to_string(),
                button: button_label_or_id.to_string(),
            }
        })?;

    let _ = vm.execute_thunk(action.entry_pc, action.local_count)?;
    let _ = vm.drain_tasks()?;

    project_widget(vm, module_id, widget_name)
}

fn project_view_node(vm: &mut Vm, node: &CompiledViewNode) -> Result<WidgetViewNode, RuntimeError> {
    let mut props = BTreeMap::new();
    for prop in &node.props {
        let val = vm.execute_thunk(prop.expr_pc, prop.local_count)?;
        props.insert(prop.name.clone(), val);
    }

    let mut children = Vec::with_capacity(node.children.len());
    for child in &node.children {
        children.push(project_view_node(vm, child)?);
    }

    Ok(WidgetViewNode {
        kind: node.kind.clone(),
        props,
        has_action: node.action.is_some(),
        children,
    })
}

fn find_matching_action(
    vm: &mut Vm,
    nodes: &[CompiledViewNode],
    button_label_or_id: &str,
) -> Result<Option<mesh_bytecode::CompiledAction>, RuntimeError> {
    for node in nodes {
        if let Some(action) = &node.action {
            let mut matched = false;
            for prop in &node.props {
                if prop.name == "id" || prop.name == "label" {
                    let val = vm.execute_thunk(prop.expr_pc, prop.local_count)?;
                    if val.as_str() == Some(button_label_or_id) {
                        matched = true;
                        break;
                    }
                }
            }
            if matched {
                return Ok(Some(action.clone()));
            }
        }
        if let Some(found) = find_matching_action(vm, &node.children, button_label_or_id)? {
            return Ok(Some(found));
        }
    }
    Ok(None)
}

fn find_text_in_nodes<'a>(nodes: &'a [WidgetViewNode], role: &str) -> Option<&'a str> {
    for node in nodes {
        if node.kind == "text" && node.props.get("role").and_then(|v| v.as_str()) == Some(role) {
            if let Some(val) = node.props.get("value").and_then(|v| v.as_str()) {
                return Some(val);
            }
        }
        if let Some(found) = find_text_in_nodes(&node.children, role) {
            return Some(found);
        }
    }
    None
}

fn find_button_in_nodes<'a>(
    nodes: &'a [WidgetViewNode],
    label_or_id: &str,
) -> Option<&'a WidgetViewNode> {
    for node in nodes {
        if node.kind == "button" {
            let id_match = node.props.get("id").and_then(|v| v.as_str()) == Some(label_or_id);
            let label_match = node.props.get("label").and_then(|v| v.as_str()) == Some(label_or_id);
            if id_match || label_match {
                return Some(node);
            }
        }
        if let Some(found) = find_button_in_nodes(&node.children, label_or_id) {
            return Some(found);
        }
    }
    None
}
