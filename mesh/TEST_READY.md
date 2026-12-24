# MESH E2E Test Suite Ready (`mesh-e2e`)

**Status:** READY FOR M7 EXECUTION (Compiled cleanly with zero warnings and zero errors; all 246 opaque-box tests enumerated and awaiting M4–M6 completion to execute full suite in M7).

## 1. Exact Test Counts per Tier

| Tier | File | Required Minimum (`N = 21`) | Delivered Count | Status |
|---|---|---:|---:|---|
| Tier 1 (Happy-Path Features) | `crates/mesh-e2e/tests/tier1_features.rs` | `>= 105` (`5 * 21`) | **105** | Compiled & Enumerated |
| Tier 2 (Boundaries & Negative) | `crates/mesh-e2e/tests/tier2_boundaries.rs` | `>= 105` (`5 * 21`) | **105** | Compiled & Enumerated |
| Tier 3 (Pairwise Interactions) | `crates/mesh-e2e/tests/tier3_pairwise.rs` | `>= 21` (`>= 21`) | **24** | Compiled & Enumerated |
| Tier 4 (Real-World Scenarios) | `crates/mesh-e2e/tests/tier4_scenarios.rs` | `>= 11` (`max(5, N/2)`) | **12** | Compiled & Enumerated |
| **Total** | **`crates/mesh-e2e/tests/*.rs`** | **`>= 242`** | **246** | **Compiled (0 warnings)** |

## 2. How to Run the Suite

From `c:\Users\urite\Documents\Codex\2026-09-23\s-yo-lo-construir-a-como\outputs\moodm\mesh`:

```powershell
# Verify compilation only
cargo test --no-run -p mesh-e2e --offline

# Enumerate all test cases
cargo test -p mesh-e2e --offline -- --list

# Run full opaque-box E2E suite (in M7 once M4-M6 are complete)
cargo test -p mesh-e2e --offline
```

## 3. Feature Coverage Checklist (F1–F21)

- [x] **F1 — Workspace & Core Types**: Covered in `t1_f01_01..05`, `t2_f01_01..05`, `t3_13`, `t3_20`, `t4_09`, `t4_12`
- [x] **F2 — MESH Lexer**: Covered in `t1_f02_01..05`, `t2_f02_01..05`, `t3_19`
- [x] **F3 — MESH Parser & AST**: Covered in `t1_f03_01..05`, `t2_f03_01..05`, `t3_19`
- [x] **F4 — Static Type & Capability Checker**: Covered in `t1_f04_01..05`, `t2_f04_01..05` (all 6 capabilities), `t3_18`, `t3_19`
- [x] **F5 — Typed IR & Stdlib Signatures**: Covered in `t1_f05_01..05`, `t2_f05_01..05`, `t3_15..17`
- [x] **F6 — `.meshb` ISA & Binary Codec**: Covered in `t1_f06_01..05`, `t2_f06_01..05` (empty, bad magic, unsupported version, truncated, 1-byte tampered checksum), `t3_01`, `t3_12`, `t3_18`
- [x] **F7 — IR-to-Bytecode Compiler & Disassembler**: Covered in `t1_f07_01..05`, `t2_f07_01..05`, `t3_01`, `t3_02`, `t3_18`
- [x] **F8 — Event Envelope & Epoch/Sequence Guard**: Covered in `t1_f08_01..05`, `t2_f08_01..05`, `t3_09`, `t3_20`
- [x] **F9 — Authoritative Playback State & Snapshots**: Covered in `t1_f09_01..05`, `t2_f09_01..05`, `t3_08`, `t3_09`, `t3_20`
- [x] **F10 — Priority Queues, Backpressure & Coalescing**: Covered in `t1_f10_01..05`, `t2_f10_01..05`, `t3_10`, `t3_22`, `t4_07`, `t4_08`
- [x] **F11 — Idempotency, Monotonic Clock & Circuit Breakers**: Covered in `t1_f11_01..05`, `t2_f11_01..05`, `t3_06`, `t3_08`, `t3_21`, `t3_22`, `t4_07`, `t4_08`
- [x] **F12 — Bytecode VM & Execution Engine**: Covered in `t1_f12_01..05`, `t2_f12_01..05`, `t3_01`, `t3_02`
- [x] **F13 — Defense-in-Depth Capability Security**: Covered in `t1_f13_01..05`, `t2_f13_01..05`, `t3_05`, `t3_12`, `t3_24`, `t4_11`
- [x] **F14 — Resource Limits & Fault Isolation**: Covered in `t1_f14_01..05`, `t2_f14_01..05`, `t3_11`, `t3_24`, `t4_11`
- [x] **F15 — Declarative `.mesh` Widget Projection**: Covered in `t1_f15_01..05`, `t2_f15_01..05`, `t3_03..05`, `t3_16`, `t3_23`, `t4_01..03`, `t4_05`
- [x] **F16 — Windows `Moodm.Agent` Named Pipe Bridge**: Covered in `t1_f16_01..05`, `t2_f16_01..05`, `t3_13`, `t3_14`, `t4_02`, `t4_09`, `t4_10`
- [x] **F17 — Simulated Windows Adapter & Source Selection**: Covered in `t1_f17_01..05`, `t2_f17_01..05`, `t3_03`, `t3_08`, `t3_15`, `t3_23`, `t4_01`, `t4_03`
- [x] **F18 — MESH Intelligence Core**: Covered in `t1_f18_01..05`, `t2_f18_01..05`, `t3_06`, `t3_07`, `t3_17`, `t3_21`, `t4_01`, `t4_06`, `t4_12`
- [x] **F19 — `.mesh` Standard Library Modules**: Covered in `t1_f19_01..05`, `t2_f19_01..05`, `t3_15..17`
- [x] **F20 — 3 Reference `.mesh` Examples**: Covered in `t1_f20_01..05`, `t2_f20_01..05`, `t3_18`, `t4_04..06`
- [x] **F21 — CLI (`meshc` & `mesh`)**: Covered in `t1_f21_01..05`, `t2_f21_01..05`, `t3_01`, `t3_02`, `t3_22`, `t4_01`, `t4_02`, `t4_07`, `t4_08`
