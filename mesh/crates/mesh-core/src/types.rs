use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::fmt;

use crate::json::JsonValue;

/// Static type representation in MESH.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Type {
    Int,
    Float,
    Bool,
    String,
    Unit,
    Option(Box<Type>),
    List(Box<Type>),
    Record(String, Vec<(String, Type)>),
    Stream(Box<Type>),
    Function(Vec<Type>, Box<Type>),
    Named(String),
}

impl Type {
    pub fn record_name(&self) -> Option<&str> {
        match self {
            Type::Record(name, _) | Type::Named(name) => Some(name.as_str()),
            _ => None,
        }
    }

    /// Returns true if `self` and `other` represent the same type, treating
    /// `Record(name, _)` and `Named(name)` as equivalent when referring to the same record.
    pub fn same_type(&self, other: &Type) -> bool {
        match (self, other) {
            (Type::Int, Type::Int)
            | (Type::Float, Type::Float)
            | (Type::Bool, Type::Bool)
            | (Type::String, Type::String)
            | (Type::Unit, Type::Unit) => true,
            (Type::Option(a), Type::Option(b)) => a.same_type(b),
            (Type::List(a), Type::List(b)) => a.same_type(b),
            (Type::Stream(a), Type::Stream(b)) => a.same_type(b),
            (Type::Function(pa, ra), Type::Function(pb, rb)) => {
                pa.len() == pb.len()
                    && pa.iter().zip(pb.iter()).all(|(a, b)| a.same_type(b))
                    && ra.same_type(rb)
            }
            (Type::Record(na, _), Type::Record(nb, _))
            | (Type::Named(na), Type::Named(nb))
            | (Type::Record(na, _), Type::Named(nb))
            | (Type::Named(na), Type::Record(nb, _)) => na == nb,
            _ => false,
        }
    }
}

impl fmt::Display for Type {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Type::Int => write!(f, "Int"),
            Type::Float => write!(f, "Float"),
            Type::Bool => write!(f, "Bool"),
            Type::String => write!(f, "String"),
            Type::Unit => write!(f, "Unit"),
            Type::Option(inner) => write!(f, "Option<{inner}>"),
            Type::List(inner) => write!(f, "List<{inner}>"),
            Type::Record(name, _) => write!(f, "{name}"),
            Type::Stream(inner) => write!(f, "Stream<{inner}>"),
            Type::Function(params, ret) => {
                write!(f, "fn(")?;
                for (i, p) in params.iter().enumerate() {
                    if i > 0 {
                        write!(f, ", ")?;
                    }
                    write!(f, "{p}")?;
                }
                write!(f, ") -> {ret}")
            }
            Type::Named(name) => write!(f, "{name}"),
        }
    }
}

/// Dynamic runtime/event value in MESH.
#[derive(Debug, Clone)]
pub enum Value {
    Int(i64),
    Float(f64),
    Bool(bool),
    String(String),
    Unit,
    Option(Option<Box<Value>>),
    List(Vec<Value>),
    Record {
        type_name: String,
        fields: BTreeMap<String, Value>,
    },
}

impl Value {
    pub fn record(type_name: impl Into<String>, fields: BTreeMap<String, Value>) -> Self {
        Value::Record {
            type_name: type_name.into(),
            fields,
        }
    }

    pub fn some(v: Value) -> Self {
        Value::Option(Some(Box::new(v)))
    }

    pub fn none() -> Self {
        Value::Option(None)
    }

    pub fn type_label(&self) -> &str {
        match self {
            Value::Int(_) => "Int",
            Value::Float(_) => "Float",
            Value::Bool(_) => "Bool",
            Value::String(_) => "String",
            Value::Unit => "Unit",
            Value::Option(_) => "Option",
            Value::List(_) => "List",
            Value::Record { type_name, .. } => type_name.as_str(),
        }
    }

    pub fn as_int(&self) -> Option<i64> {
        match self {
            Value::Int(v) => Some(*v),
            _ => None,
        }
    }

    pub fn as_float(&self) -> Option<f64> {
        match self {
            Value::Float(v) => Some(*v),
            Value::Int(v) => Some(*v as f64),
            _ => None,
        }
    }

    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Value::Bool(v) => Some(*v),
            _ => None,
        }
    }

    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::String(s) => Some(s.as_str()),
            _ => None,
        }
    }

    pub fn as_list(&self) -> Option<&[Value]> {
        match self {
            Value::List(items) => Some(items.as_slice()),
            _ => None,
        }
    }

    pub fn as_record(&self) -> Option<(&str, &BTreeMap<String, Value>)> {
        match self {
            Value::Record { type_name, fields } => Some((type_name.as_str(), fields)),
            _ => None,
        }
    }

    pub fn get_field(&self, name: &str) -> Option<&Value> {
        match self {
            Value::Record { fields, .. } => fields.get(name),
            _ => None,
        }
    }

    pub fn is_truthy(&self) -> bool {
        match self {
            Value::Bool(b) => *b,
            Value::Int(n) => *n != 0,
            Value::Float(f) => *f != 0.0 && !f.is_nan(),
            Value::String(s) => !s.is_empty(),
            Value::Unit => false,
            Value::Option(o) => o.is_some(),
            Value::List(l) => !l.is_empty(),
            Value::Record { .. } => true,
        }
    }

    /// Iteratively checks whether this runtime `Value` conforms to the expected static `Type`
    /// without risking native call-stack overflow on deeply nested values.
    pub fn matches_type(&self, expected: &Type) -> bool {
        let mut work: Vec<(&Value, &Type)> = vec![(self, expected)];
        while let Some((val, ty)) = work.pop() {
            match (val, ty) {
                (Value::Int(_), Type::Int)
                | (Value::Float(_), Type::Float)
                | (Value::Bool(_), Type::Bool)
                | (Value::String(_), Type::String)
                | (Value::Unit, Type::Unit)
                | (Value::Option(None), Type::Option(_)) => {}
                (Value::Option(Some(inner)), Type::Option(inner_ty)) => {
                    work.push((inner.as_ref(), inner_ty.as_ref()));
                }
                (Value::List(items), Type::List(elem_ty)) => {
                    for item in items {
                        work.push((item, elem_ty.as_ref()));
                    }
                }
                (Value::Record { type_name, fields }, Type::Record(exp_name, exp_fields)) => {
                    if type_name != exp_name {
                        return false;
                    }
                    for (fname, fty) in exp_fields {
                        let Some(fval) = fields.get(fname) else {
                            return false;
                        };
                        work.push((fval, fty));
                    }
                }
                (Value::Record { type_name, .. }, Type::Named(exp_name)) => {
                    if type_name != exp_name {
                        return false;
                    }
                }
                (other, Type::Stream(inner_ty)) => {
                    work.push((other, inner_ty.as_ref()));
                }
                _ => return false,
            }
        }
        true
    }
}

/// Drops a potentially deeply-nested `Value` iteratively on the heap so malicious or pathological
/// nesting can never trigger a native `STATUS_STACK_OVERFLOW` during teardown.
#[inline]
pub fn drop_value_safely(root: Value) {
    match root {
        Value::Int(_)
        | Value::Float(_)
        | Value::Bool(_)
        | Value::String(_)
        | Value::Unit
        | Value::Option(None) => return,
        _ => {}
    }
    let mut work = vec![root];
    while let Some(mut cur) = work.pop() {
        match &mut cur {
            Value::Option(opt) => {
                if let Some(boxed) = opt.take() {
                    work.push(*boxed);
                }
            }
            Value::List(items) => {
                work.append(items);
            }
            Value::Record { fields, .. } => {
                while let Some((_, v)) = fields.pop_first() {
                    work.push(v);
                }
            }
            Value::Int(_) | Value::Float(_) | Value::Bool(_) | Value::String(_) | Value::Unit => {}
        }
    }
}

impl Value {
    pub fn to_json(&self) -> JsonValue {
        match self {
            Value::Int(i) => JsonValue::Number(*i as f64),
            Value::Float(f) => {
                if f.is_finite() {
                    JsonValue::Number(*f)
                } else {
                    JsonValue::Null
                }
            }
            Value::Bool(b) => JsonValue::Bool(*b),
            Value::String(s) => JsonValue::String(s.clone()),
            Value::Unit => JsonValue::Null,
            Value::Option(None) => JsonValue::Null,
            Value::Option(Some(v)) => v.to_json(),
            Value::List(items) => JsonValue::Array(items.iter().map(Value::to_json).collect()),
            Value::Record { type_name, fields } => {
                let mut map = BTreeMap::new();
                map.insert("__type".to_string(), JsonValue::String(type_name.clone()));
                for (k, v) in fields {
                    map.insert(k.clone(), v.to_json());
                }
                JsonValue::Object(map)
            }
        }
    }

    pub fn from_json(json: &JsonValue) -> Value {
        match json {
            JsonValue::Null => Value::Unit,
            JsonValue::Bool(b) => Value::Bool(*b),
            JsonValue::Number(n) => {
                if n.fract() == 0.0 && *n >= (i64::MIN as f64) && *n <= (i64::MAX as f64) {
                    Value::Int(*n as i64)
                } else {
                    Value::Float(*n)
                }
            }
            JsonValue::String(s) => Value::String(s.clone()),
            JsonValue::Array(arr) => Value::List(arr.iter().map(Value::from_json).collect()),
            JsonValue::Object(obj) => {
                let type_name = obj
                    .get("__type")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Record")
                    .to_string();
                let mut fields = BTreeMap::new();
                for (k, v) in obj {
                    if k != "__type" {
                        fields.insert(k.clone(), Value::from_json(v));
                    }
                }
                Value::Record { type_name, fields }
            }
        }
    }

    fn variant_rank(&self) -> u8 {
        match self {
            Value::Unit => 0,
            Value::Bool(_) => 1,
            Value::Int(_) => 2,
            Value::Float(_) => 3,
            Value::String(_) => 4,
            Value::Option(_) => 5,
            Value::List(_) => 6,
            Value::Record { .. } => 7,
        }
    }
}

impl PartialEq for Value {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Value::Int(a), Value::Int(b)) => a == b,
            (Value::Float(a), Value::Float(b)) => a == b || (a.is_nan() && b.is_nan()),
            (Value::Bool(a), Value::Bool(b)) => a == b,
            (Value::String(a), Value::String(b)) => a == b,
            (Value::Unit, Value::Unit) => true,
            (Value::Option(a), Value::Option(b)) => a == b,
            (Value::List(a), Value::List(b)) => a == b,
            (
                Value::Record {
                    type_name: ta,
                    fields: fa,
                },
                Value::Record {
                    type_name: tb,
                    fields: fb,
                },
            ) => ta == tb && fa == fb,
            _ => false,
        }
    }
}

impl PartialOrd for Value {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        match (self, other) {
            (Value::Int(a), Value::Int(b)) => Some(a.cmp(b)),
            (Value::Float(a), Value::Float(b)) => a.partial_cmp(b),
            (Value::Int(a), Value::Float(b)) => (*a as f64).partial_cmp(b),
            (Value::Float(a), Value::Int(b)) => a.partial_cmp(&(*b as f64)),
            (Value::Bool(a), Value::Bool(b)) => Some(a.cmp(b)),
            (Value::String(a), Value::String(b)) => Some(a.cmp(b)),
            (Value::Unit, Value::Unit) => Some(Ordering::Equal),
            (Value::Option(a), Value::Option(b)) => match (a, b) {
                (None, None) => Some(Ordering::Equal),
                (None, Some(_)) => Some(Ordering::Less),
                (Some(_), None) => Some(Ordering::Greater),
                (Some(va), Some(vb)) => va.partial_cmp(vb),
            },
            (Value::List(a), Value::List(b)) => {
                for (xa, xb) in a.iter().zip(b.iter()) {
                    match xa.partial_cmp(xb) {
                        Some(Ordering::Equal) => continue,
                        other => return other,
                    }
                }
                Some(a.len().cmp(&b.len()))
            }
            (
                Value::Record {
                    type_name: ta,
                    fields: fa,
                },
                Value::Record {
                    type_name: tb,
                    fields: fb,
                },
            ) => {
                if ta != tb {
                    return Some(ta.cmp(tb));
                }
                if fa == fb {
                    Some(Ordering::Equal)
                } else {
                    None
                }
            }
            _ => Some(self.variant_rank().cmp(&other.variant_rank())),
        }
    }
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Value::Int(n) => write!(f, "{n}"),
            Value::Float(x) => write!(f, "{x}"),
            Value::Bool(b) => write!(f, "{b}"),
            Value::String(s) => write!(f, "{s}"),
            Value::Unit => write!(f, "()"),
            Value::Option(None) => write!(f, "None"),
            Value::Option(Some(v)) => write!(f, "Some({v})"),
            Value::List(items) => {
                write!(f, "[")?;
                for (i, item) in items.iter().enumerate() {
                    if i > 0 {
                        write!(f, ", ")?;
                    }
                    write!(f, "{item}")?;
                }
                write!(f, "]")
            }
            Value::Record { type_name, fields } => {
                write!(f, "{type_name} {{ ")?;
                for (i, (k, v)) in fields.iter().enumerate() {
                    if i > 0 {
                        write!(f, ", ")?;
                    }
                    write!(f, "{k}: {v}")?;
                }
                write!(f, " }}")
            }
        }
    }
}
