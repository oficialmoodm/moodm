# MOODM MESH — Estado Real del Lenguaje, Compilador y Bytecode (Fases B y C)

- **Auditoría:** `SOURCE CODE AUDIT 01`
- **Crates auditados:** `mesh-core`, `mesh-lang`, `mesh-bytecode`, `stdlib/*.mesh`, `examples/*.mesh`
- **Fecha:** 2026-11-25

---

## 1. Diagnóstico Global del Lenguaje MESH

MESH es hoy un **DSL reactivo minimalista de scripts cortos**, **Turing-incompleto en la práctica** (recursión limitada a profundidad `50` y **cero bucles iterativos** `while`/`for`/`loop`), con sintaxis limpia inspirada en Rust/Kotlin pero con **defectos críticos de corrección semántica** que invalidan la garantía de tipado estático y la preservación semántica del compilador.

---

## 2. Fase B.1 — Auditoría del Lexer (`crates/mesh-lang/src/lexer.rs`)

### Lo que funciona correctamente
- Manejo seguro de UTF-8 sin pánicos al indexar: opera sobre `Vec<char>` (`lexer.rs:14`) mientras mantiene offsets exactos en bytes (`byte_pos += ch.len_utf8()`, `lexer.rs:62`) para `Span`.
- Comentarios `//` y `/* ... */` (sin anidamiento; detecta bloque sin cerrar con `E1002` en `lexer.rs:170-181`).
- Rechazo limpio de literales sin cerrar, escapes desconocidos (`E1003`), dígitos hexadecimales inválidos en `\u{...}` (`E1004`) y caracteres inesperados (`E1001`).

### Defectos y limitaciones verificados en el Lexer
1. **Imposibilidad de escribir `i64::MIN` (`-9223372036854775808`) (`lexer.rs:285-339`):**
   - El signo `-` se tokeniza siempre como operador unario `TokenKind::Minus`, por lo que la magnitud positiva `9223372036854775808` desborda `str::parse::<i64>()` (`i64::MAX = 9223372036854775807`) y falla con **`E1005: integer literal '9223372036854775808' overflows 64-bit signed Int`** *(verificado en vivo `[POC-6:i64_min_literal]`)*.
2. **Sin literales hexadecimales (`0x...`), binarios (`0b...`), octales (`0o...`), notación científica (`1e-5`) ni separadores `_` (`1_000_000`):**
   - `1_000` se tokeniza silenciosamente como `IntLit(1)` seguido de `Ident("_000")` sin espacio obligatorio tras un número.
3. **Secuencias `\u{...}` de más de 6 dígitos hexadecimales dejan basura léxica (`lexer.rs:236-260`):**
   - El bucle se detiene en `hex.len() < 6`, no encuentra `}` en el séptimo dígito, emite `E1004` sin consumir hasta `}` ni cerrar el string y produce cascada de tokens espurios.
4. **Columnas basadas en escalares Unicode (`char`), no en bytes ni grafemas (`lexer.rs:56-63`).**
5. **Solo identificadores ASCII (`is_ascii_alphabetic()`, `lexer.rs:342`).**

---

## 3. Fase B.2 — Auditoría del Parser y AST (`crates/mesh-lang/src/parser.rs`, `ast.rs`)

### Tabla de Precedencia y Asociatividad Implementada (`parser.rs:1148-1370`)
De menor a mayor precedencia:
1. `||` (izquierda)
2. `&&` (izquierda)
3. `==`, `!=` (izquierda — permite encadenar `1 == 1 == true` en el parser aunque falla después en tipos)
4. `<`, `<=`, `>`, `>=` (izquierda)
5. `+`, `-` (izquierda)
6. `*`, `/`, `%` (izquierda)
7. Unarios `-`, `!` (derecha, recursivo con `enter_depth`)
8. Postfijos `.campo`, `(args)` (izquierda en bucle `loop`)

### Defectos Críticos y Altos en el Parser
1. **Crash nativo `STATUS_STACK_OVERFLOW` (`0xC00000FD`) eludiendo `MAX_PARSE_DEPTH = 300` (`parser.rs:61-67, 1148-1537`):**
   - `self.depth` solo se incrementa al entrar en un sub-operando derecho o paréntesis y se decrementa en cada iteración del `while`. Una expresión asociativa por la izquierda `1 + 1 + 1 + ... + 1` (30,000 sumandos) mantiene `self.depth <= 2`, pero construye una espina recursiva `Box<Expr::Binary>` de profundidad 30,000. Al liberar (`Drop`) el AST o recorrerlo en `checker.rs`, desborda la pila nativa del hilo y mata el proceso host con código **`-1073741571` (`0xC00000FD`)** *(verificado en vivo `[EXTRA-E]`)*. Lo mismo ocurre con cadenas postfijas `x.a.a.a...` (`self.depth == 1`).
2. **Pánico y Bucle Infinito en la API pública `mesh_lang::parse` (`parser.rs:43-47, 74-96, 1544`):**
   - `parse(&[], "f.mesh")` ejecuta `.expect("tokens always ends with Eof")` -> **pánico inmediato**.
   - `parse(&[Token { kind: TokenKind::Ident("a".into()), span }], "f.mesh")` sin `TokenKind::Eof` final entra en **bucle infinito** consumiendo 100% de CPU (`is_eof()` nunca es `true` y `peek()` repite `tokens.last()`).
3. **Ausencia de punto y coma + ausencia de indexación `xs[0]` provoca parseo silencioso erróneo:**
   - Al no existir `TokenKind::LBracket` como operador postfijo y ser opcionales los `;`, escribir `xs[0]` dentro de un bloque se parsea silenciosamente como **dos sentencias separadas**: la expresión `xs` descartada seguida del literal de lista `[0]`! Si es la última línea de `fn main() -> List<Int>`, devuelve `[0]` sin ningún error de sintaxis.
4. **Coordenadas negativas de `widget` descartadas silenciosamente (`parser.rs:613-623, 667-674`):**
   - `parse_int_pair` exige `TokenKind::IntLit` directo y rechaza `TokenKind::Minus`. Escribir `position: (-10, -20)` emite error y sustituye silenciosamente por `(24, 24)`.
5. **Recuperación de errores destructiva (`synchronize_item`, `parser.rs:146-171`):**
   - En un error dentro de una expresión o bloque con llaves anidadas, salta directamente al siguiente keyword de nivel superior o `}`, descartando el resto de la función y generando errores fantasma posteriores.

---

## 4. Fase B.3 — Semántica y Sistema de Tipos (`crates/mesh-lang/src/checker.rs`)

### Roturas Críticas de Corrección del Sistema de Tipos (*Soundness Breaks*)

1. **Transmutación estática arbitraria vía `unwrapOr(None, valor)` (`checker.rs:1930-1962` y `111`):**
   - `None` sin anotación tiene tipo `CheckType::Option(Box::new(CheckType::Unknown))`.
   - En `unwrapOr(opt, default)`: `inner_exp` se extrae como `Some(CheckType::Unknown)`. Luego `let expected_def = inner_exp.clone().unwrap_or_else(|| ty_def.clone());` evalúa `Some(Unknown).unwrap_or(...)` devolviendo **`CheckType::Unknown`** en vez de `ty_def`!
   - Como `CheckType::Unknown.is_compatible(other)` devuelve siempre `true` (`checker.rs:111`), **cualquier función declarada `fn main() -> Int` puede ejecutar `let bad: Int = unwrapOr(None, "TYPE_CONFUSION_STRING"); bad`, compilar con 0 errores y devolver `Value::String` en tiempo de ejecución** *(verificado en vivo `[EXTRA-A]`)*.
2. **Listas heterogéneas ilegales vía elemento inicial `None` en expresiones no ligadas a `let` (`checker.rs:1264-1282`):**
   - En una expresión directa como `len([None, Some(42), Some("SMUGGLED_STRING")])` (sin pasar por `let`, que exige `is_concrete()`), `first_ty` se infiere como `Option<Unknown>`. Como `Option<Unknown>` es compatible tanto con `Option<Int>` como con `Option<String>` y `first_ty` jamás se refina al inspeccionar `Some(42)`, el chequeador acepta una lista heterogénea sin diagnóstico de error.
3. **Colisión plana de nombres entre `stream` y `widget state` con confusión de tipos en vivo (`checker.rs:376-390`, `vm.rs:49, 239-256`):**
   - El chequeador valida `stream title: Int = 99999` en el ámbito global y `widget FirstWidget { state { title: String = "Hello" } }` en un ámbito separado sin detectar colisión, pero el runtime almacena **todos los `stream`s de módulo y todos los `state`s de todos los widgets en un único `BTreeMap<String, Value>` plano (`vm.state`)**.
   - Como `vm.initialize()` inicializa primero `widgets` y después `streams` (`vm.rs:239-256`), `stream title: Int = 99999` **sobreescribe** `state.title: String` y `project_widget` emite `props: {"value": Int(99999)}` donde el compilador garantizó `String` *(verificado en vivo `[POC-5]`)*. Dos widgets con un campo `state` homónimo en el mismo módulo también se corrompen mutuamente.
4. **Funciones de usuario entre módulos (`compile_modules`) completamente rotas (`lib.rs:94-99`, `checker.rs:248-262`):**
   - `StdlibSignatures::register_mesh_ast` registra únicamente `ast.records` e **ignora `ast.functions`**. Llamar `my.lib.addPair(p)` desde otro módulo falla siempre con `E2014: undefined module function` *(verificado en vivo `[POC-4b]`)*.

---

## 5. Fase B.4 y B.5 — Capacidades, Primitivas Reactivas y Biblioteca Estándar

### Estado de las primitivas reactivas propias de MESH
| Primitiva | Estado real | Limitaciones y defectos verificados |
| :--- | :---: | :--- |
| `stream x: T = expr` | **Parcial / Casi inútil** | Se evalúa una sola vez al iniciar la VM (`vm.rs:248-256`), pero **no se puede mutar desde ningún handler `on` ni función `fn`**. Asignar `x = nuevo` falla con **`E2012: cannot assign to 'x'; only widget state fields (state.field) or mutable locals can be assigned`**. Un "stream" en MESH es en realidad una constante global que además colisiona con `widget state`. |
| `on ns.ev(e: Tipo) { ... }` | **Operativo con huecos de seguridad** | Suscribe el módulo al tópico `ns.ev` en `EventFabric`. Sin embargo: (a) **no exige `use ns` ni verifica capacidades** salvo en `windows.*` (permite espiar `music.*`, `intelligence.*` con 0 permisos); (b) cualquier desajuste de tipo en el payload recibido causa `RuntimeError` que **pone al módulo entero en cuarentena permanente (`Faulted`)**. |
| `emit ns.ev(expr)` | **Operativo pero INSEGURO** | **Cero chequeo de capacidades** en compilación (`checker.rs:889-941`) y en ejecución (`vm.rs:740-744`). Permite falsificar `windows.sessionChanged`, `music.listenQualified` y `music.controlRequested` desde un módulo sin permisos y envenenar `active_epoch` global (`MESH-SEC-002`). |
| `widget Nombre { ... }` | **Parcial (Proyección pasiva)** | Soporta únicamente **5 nodos de vista fijos** (`row`, `column`, `text`, `button`, `progress`, `spacer`). No soporta condicionales `if` dentro de `view`, ni listas dinámicas/iteración, ni coordenadas negativas, ni eventos con argumentos desde UI más allá de acciones planas `onClick`. |

### Discrepancia crítica entre `stdlib/*.mesh` y el compilador (`stdlib_sigs.rs`)
Los 4 archivos en [`outputs/moodm/mesh/stdlib/`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/stdlib) definen **13 funciones helper en código MESH** que **no existen en el compilador ni en la VM** (cualquier intento de llamarlas produce error de compilación `E2014`, verificado en `[POC-4a]`):
- En `stdlib/music.mesh`: `isPlaying`, `progressRatio`, `clampRatio`, `isQualifiedListen`.
- En `stdlib/windows.mesh`: `hasSession`, `isSpotifySession`, `sessionHasTrack`.
- En `stdlib/intelligence.mesh`: `hasDominantEmotion`, `isHighConfidence`, `hasUndertoneSignal`.
- En `stdlib/widgets.mesh`: `clampDimension`, `canInteract`, `formatPositionSec`.

### Matriz de Características del Lenguaje MESH 0.7.1

| Característica | Estado | Detalle técnico |
| :--- | :---: | :--- |
| Tipos primitivos (`Int`, `Float`, `Bool`, `String`, `Void`) | **Operativo** | `Int` (`i64`), `Float` (`f64`), `Bool`, `String` UTF-8. Nota: `NaN < 1.0` lanza `RuntimeError::TypeMismatch` y deja el módulo `Faulted`. |
| `Record` nominal y acceso `.campo` | **Operativo** | Inmutables tras creación (sin actualización funcional `{ ..r, campo: v }`). |
| `Option<T>` (`Some`, `None`, `isSome`, `isNone`, `unwrapOr`) | **Parcial / Roto** | **Roto en tipos (`unwrapOr(None, x)`)**; carece de `match`, `if let` o `unwrap`, impidiendo extraer `Record`s internos sin construir un `Record` dummy completo. |
| `List<T>` (`[...]`, `len`) | **Mínimo / Incompleto** | **Sin indexación `xs[i]`**, sin `map`/`filter`/`fold`, sin `push`/concatenación, sin iteración. Solo se puede crear un literal y medir `len(xs)`. |
| Expresiones `if / else` | **Operativo** | Exige tipos compatibles entre ramas cuando se usa como expresión. |
| Operadores `&&` y `||` | **ROTO (Miscompilation)** | **No hacen cortocircuito** (`compiler.rs:555-574`); evalúan siempre el lado derecho. |
| Bucles (`while`, `for`, `loop`, `break`, `continue`) | **No implementado** | Inexistentes en lexer, parser, AST e IR (aunque la VM sí tiene `Jump` / `JumpIfFalse`). |
| Closures / Lambdas / Funciones de orden superior | **No implementado** | Inexistentes. |
| `enum` / Tipos suma algebraicos / `match` | **No implementado** | Inexistentes. |
| Manejo de errores recuperables (`Result<T, E>`, `try`/`catch`) | **No implementado** | Cualquier error aritmético (`1 / 0`) aborta la ejecución y deja el módulo `Faulted`. |
| Importación de funciones entre módulos `.mesh` | **Roto** | Solo importa definiciones `record`; ignora `fn` (`E2014`). |
| Tareas asíncronas (`SpawnTask` / `AwaitTask`) | **Simulado en IR/BC** | Inaccesibles desde sintaxis `.mesh` (no existen keywords `spawn`/`await` en el lexer) y en la VM son evaluación síncrona inmediata. |

---

## 6. Fase C — Compilador IR y Formato Bytecode `.meshb` (`crates/mesh-bytecode`)

### Defecto Crítico de Compilación: `&&` y `||` sin cortocircuito (`compiler.rs:555-574`)
En [`crates/mesh-bytecode/src/compiler.rs:555-574`](file:///C:/Users/urite/Documents/Codex/2026-09-23/s-yo-lo-construir-a-como/outputs/moodm/mesh/crates/mesh-bytecode/src/compiler.rs#L555-L574), `IrBinOp::And` e `IrBinOp::Or` compilan incondicionalmente `left` **y después `right`** antes de emitir `Instruction::And` / `Instruction::Or`:
- `denom != 0 && (100 / denom > 5)` con `denom == 0` **ejecuta `100 / 0` y aborta con `RuntimeError::DivisionByZero`** *(verificado en vivo `[EXTRA-C]`)*.
- `n <= 0 || recurse(n - 1)` **entra en recursión infinita** hasta `CallDepthExceeded`.
- Expresiones con efectos secundarios (`cond && music.togglePlayback()`) **ejecutan el efecto secundario incluso cuando `cond` es `false`**.

### Integridad Binaria vs. Ausencia de Verificador Estático de `.meshb` (`codec.rs`)
- **Lo que `codec.rs` hace bien:**
  - Cabecera mágica `MSHB`, validación estricta de `FORMAT_VERSION_V1 = 1` y `SCHEMA_VERSION_V1 = 1`, checksum `SHA-256` íntegro sobre todo el cuerpo antes de parsear secciones (`codec.rs:283-312`).
  - Límites duros contra bombas de asignación en decodificación: payload máximo `16 MiB`, strings `1 MiB`, colecciones `65,536` entradas, instrucciones `262,144`, recursión de constantes `MAX_VALUE_NESTING = 64`, rechazo de bytes sobrantes (`TrailingBytes`), rechazo de `NaN` no canónicos si se desea bit-exactitud, y validación de índices de constantes y destinos de salto `pc < instructions.len()` (`codec.rs:527-609`).
  - **Compilación determinista:** `BTreeMap`/`BTreeSet` garantizan hashes `.meshb` reproducibles bit a bit para la misma entrada.
- **Lo que FALTA en validación de `.meshb` (Riesgo Crítico ante `.meshb` manipulados):**
  - **No existe verificador de flujo de control ni de tipos de pila (estilo JVM/WASM StackMap):**
    1. `Jump(target)` puede saltar al interior de otra función o saltar por encima de la inicialización de locales.
    2. `CompiledFn::return_type` no se comprueba jamás (`[POC-7]`: función declarada `-> Int` devuelve `Value::String`).
    3. `CompiledFn::required_capabilities` se ignora por completo en la VM (`[POC-7]`).
    4. `CallCapability { cap: None, module, func, argc }` permite a un `.meshb` artesanal omitir la etiqueta de capacidad para cualquier función host no incluida en las 14 entradas hardcodeadas de `canonical_intrinsic_capability` (`capability.rs:67-86`).
