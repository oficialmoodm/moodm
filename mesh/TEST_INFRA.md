# MESH Opaque-Box E2E Test Infrastructure (`mesh/crates/mesh-e2e`)

## 1. Philosophy: Opaque-Box, Requirement-Driven Verification
The `mesh-e2e` test suite verifies **MOODM MESH (0.1–0.6)** strictly from the outside through its public boundaries—the `meshc` and `mesh` CLI binaries, `.mesh` surface syntax and stdlib contracts, `.meshb` binary artifacts, isolated Windows named pipe wire protocol (`Moodm.Agent` compatible), and `mesh-core` public domain contracts—without coupling to internal compiler AST/IR, bytecode ISA, Event Fabric, VM, or Windows/Intelligence implementation structs.

Every test case derives its expected behavior directly from the authoritative requirements in `ORIGINAL_REQUEST.md` (`2026-11-23T20:00:55Z`), `PROJECT.md`, and the verified Moodm domain/IPC contracts:
- **Self-contained & isolated**: Every test creates its own unique temporary directory (`TestDir` under `std::env::temp_dir()`) and cleans it up automatically on drop.
- **Zero external crates**: `mesh-e2e` is 100% pure-`std` Rust (plus `mesh-core` public domain types and a self-contained `#[cfg(windows)] extern "system"` `kernel32` wrapper for isolated test named pipes).
- **Zero sibling or live-DB mutation**: Pipe tests bind exclusively to `\\.\pipe\Moodm-Mesh-Test-<prefix>-<pid>-<id>` and never touch `Moodm-WinUI-MVP-<user>-v1`, `%LOCALAPPDATA%\Moodm`, or `moodm.db`.

---

## 2. Feature Inventory & Tier Mapping (F1–F21)

| ID | Feature | Tier 1 (Happy) | Tier 2 (Boundary/Negative) | Tier 3 (Pairwise) | Tier 4 (Scenarios) |
|---|---|---|---|---|---|
| F1 | Workspace & Core Types (`mesh-core`) | `t1_f01_01..05` (5) | `t2_f01_01..05` (5) | `t3_13`, `t3_20` | `t4_09`, `t4_12` |
| F2 | MESH Lexer | `t1_f02_01..05` (5) | `t2_f02_01..05` (5) | `t3_19` | `t4_04..06` |
| F3 | MESH Parser & AST | `t1_f03_01..05` (5) | `t2_f03_01..05` (5) | `t3_19` | `t4_03..06` |
| F4 | Static Type & Capability Checker | `t1_f04_01..05` (5) | `t2_f04_01..05` (5) | `t3_18`, `t3_19` | `t4_04..06` |
| F5 | Typed IR & Stdlib Signatures | `t1_f05_01..05` (5) | `t2_f05_01..05` (5) | `t3_15..17` | `t4_03..06` |
| F6 | `.meshb` ISA & Binary Codec | `t1_f06_01..05` (5) | `t2_f06_01..05` (5) | `t3_01`, `t3_12`, `t3_18` | `t4_04..06`, `t4_11` |
| F7 | IR-to-Bytecode Compiler & Disassembler | `t1_f07_01..05` (5) | `t2_f07_01..05` (5) | `t3_01`, `t3_02`, `t3_18` | `t4_04..06` |
| F8 | Event Envelope & Epoch/Sequence Guard | `t1_f08_01..05` (5) | `t2_f08_01..05` (5) | `t3_09`, `t3_20` | `t4_01..03` |
| F9 | Authoritative Playback State & Snapshots | `t1_f09_01..05` (5) | `t2_f09_01..05` (5) | `t3_08`, `t3_09`, `t3_20` | `t4_01..03`, `t4_12` |
| F10 | Priority Queues, Backpressure & Coalescing | `t1_f10_01..05` (5) | `t2_f10_01..05` (5) | `t3_10`, `t3_22` | `t4_07`, `t4_08` |
| F11 | Idempotency, Monotonic Clock & Circuit Breakers | `t1_f11_01..05` (5) | `t2_f11_01..05` (5) | `t3_06`, `t3_08`, `t3_21`, `t3_22` | `t4_01`, `t4_07`, `t4_08`, `t4_12` |
| F12 | Bytecode VM & Execution Engine | `t1_f12_01..05` (5) | `t2_f12_01..05` (5) | `t3_01`, `t3_02` | `t4_03..06`, `t4_11` |
| F13 | Defense-in-Depth Capability Security | `t1_f13_01..05` (5) | `t2_f13_01..05` (5) | `t3_05`, `t3_12`, `t3_24` | `t4_01`, `t4_02`, `t4_11` |
| F14 | Resource Limits & Fault Isolation | `t1_f14_01..05` (5) | `t2_f14_01..05` (5) | `t3_11`, `t3_24` | `t4_11` |
| F15 | Declarative `.mesh` Widget Projection | `t1_f15_01..05` (5) | `t2_f15_01..05` (5) | `t3_03..05`, `t3_16`, `t3_23` | `t4_01..03`, `t4_05` |
| F16 | Windows `Moodm.Agent` Named Pipe Bridge | `t1_f16_01..05` (5) | `t2_f16_01..05` (5) | `t3_13`, `t3_14` | `t4_02`, `t4_09`, `t4_10` |
| F17 | Simulated Windows Adapter & Source Selection | `t1_f17_01..05` (5) | `t2_f17_01..05` (5) | `t3_03`, `t3_08`, `t3_15`, `t3_23` | `t4_01`, `t4_03` |
| F18 | MESH Intelligence Core (History/Pulse/Memory/UNDERTONE) | `t1_f18_01..05` (5) | `t2_f18_01..05` (5) | `t3_06`, `t3_07`, `t3_17`, `t3_21` | `t4_01`, `t4_06`, `t4_12` |
| F19 | `.mesh` Standard Library Modules | `t1_f19_01..05` (5) | `t2_f19_01..05` (5) | `t3_15..17` | `t4_03..06` |
| F20 | 3 Reference `.mesh` Examples | `t1_f20_01..05` (5) | `t2_f20_01..05` (5) | `t3_18` | `t4_04..06` |
| F21 | CLI (`meshc` & `mesh`) | `t1_f21_01..05` (5) | `t2_f21_01..05` (5) | `t3_01`, `t3_02`, `t3_22` | `t4_01`, `t4_02`, `t4_07`, `t4_08` |

---

## 3. Test Architecture & CLI Runner Mechanics

### 3.1 Harness (`crates/mesh-e2e/src/lib.rs`)
- **CLI Binary Discovery (`ensure_cli_bins`)**:
  - Checks `option_env!("CARGO_BIN_EXE_mesh")` / `option_env!("CARGO_BIN_EXE_meshc")` first; otherwise builds `-p mesh-cli --bins --offline` once per test binary via `OnceLock` and resolves `mesh.exe` / `meshc.exe` in `target/<profile>/`.
  - Wraps all CLI invocations:
    - `meshc check <input.mesh>`
    - `meshc compile <input.mesh> [-o <output.meshb>]`
    - `meshc inspect <input.meshb>` / `meshc disasm <input.meshb>`
    - `mesh run <input.mesh|input.meshb> [--grant <cap1,cap2>] [--fuel <n>]`
    - `mesh e2e [--pipe <name>]`
    - `mesh bench [--events <n>]`
- **Isolated Windows Named Pipe Server (`MockMoodmAgentPipe`)**:
  - Pure-`std` `#[cfg(windows)] extern "system"` `kernel32` pipe server binding to `\\.\pipe\Moodm-Mesh-Test-<prefix>-<pid>-<id>`.
  - Reuses the single-instance pipe handle across `DisconnectNamedPipe` / `ConnectNamedPipe` iterations to eliminate transient `ERROR_FILE_NOT_FOUND` races while preserving `Moodm.Agent`'s exact framing:
    - UTF-8 `\n`-delimited commands (`<= 256` chars; commands `> 256` chars close without reply, matching `Program.cs:31`).
    - CRLF (`\r\n`) responses: `"ok\r\n"` / `"unavailable\r\n"` for `media:*`, PascalCase `DashboardSnapshot` JSON for `status` / `pause-tracking` / `resume-tracking`, and `{"error":"Unknown command"}\r\n` for unrecognized commands.
- **Process Panic Guard (`assert_no_panic`)**:
  - Asserts every CLI invocation exits cleanly (`status_code.is_some()` and stderr does not contain `"panicked at"`), even on truncated/tampered `.meshb` files, fuel exhaustion, or invalid CLI flags.

---

## 4. Real-World Application Scenarios (Tier 4, `tests/tier4_scenarios.rs`)

1. `t4_01_full_10_step_e2e_prototype_sim_adapter_cli` — Full 10-step prototype via `mesh e2e` CLI with simulated adapter (Spotify -> Apple Music switch, Event Fabric, MiniPlayer widget projection, `media.control` capability check, adapter dispatch, confirmed state, deduplicated `music.listenQualified`, Pulse/Memory/UNDERTONE).
2. `t4_02_full_10_step_e2e_prototype_over_isolated_windows_named_pipe` — Full 10-step prototype via `mesh e2e --pipe <test_pipe>` wired to `MockMoodmAgentPipe`, asserting real `status` and `media:*` pipe round-trips.
3. `t4_03_multi_provider_source_switching_spotify_apple_browsers_moodm` — Compiled `.meshb` multi-source stream switching across Spotify, Apple Music, Chrome, and Moodm updating `MiniPlayer`.
4. `t4_04_reference_example_windows_music_observer_lifecycle` — Full `check -> compile -> inspect -> run` lifecycle on `examples/windows_music_observer.mesh`.
5. `t4_05_reference_example_mini_player_widget_lifecycle` — Full `check -> compile -> inspect -> run` lifecycle on `examples/mini_player_widget.mesh`.
6. `t4_06_reference_example_pulse_history_intelligence_lifecycle` — Full `check -> compile -> inspect -> run` lifecycle on `examples/pulse_history_intelligence.mesh`.
7. `t4_07_event_fabric_p95_latency_benchmark_under_2ms` — `mesh bench --events 2000` SLA verification (`p95 < 2.0 ms`).
8. `t4_08_event_fabric_sustained_10000_event_burst_benchmark` — `mesh bench --events 10000` sustained burst SLA verification (`p95 < 2.0 ms`).
9. `t4_09_isolated_moodm_agent_pipe_full_command_roundtrip` — Full `status`, `media:toggle`, `media:next`, `media:previous`, `pause-tracking`, `resume-tracking` wire-protocol round-trip.
10. `t4_10_isolated_pipe_quirks_crlf_and_256_char_and_missing_pipe_resilience` — `WIN-001` CRLF stripping, `WIN-008` `>256`-char command EOF behavior, and missing pipe resilience.
11. `t4_11_multi_module_fault_isolation_and_capability_containment_scenario` — Capability denial, fuel exhaustion, and tampered `.meshb` containment alongside healthy `mesh e2e` execution.
12. `t4_12_cold_start_intelligence_anti_fabrication_and_clock_estimation_scenario` — Cold-start empty Intelligence queries (`totalHours == 0`, `len(mem) == 0`, `isNone(ut)`, `len(lyr) == 0`, non-diagnostic disclaimer) + monotonic clock estimation.

---

## 5. Coverage Thresholds & Verification Commands

- **Thresholds (`N = 21` features F1–F21)**:
  - **Tier 1 (`tests/tier1_features.rs`)**: Required `>= 105` (`>= 5 * N`) → Delivered: **105**
  - **Tier 2 (`tests/tier2_boundaries.rs`)**: Required `>= 105` (`>= 5 * N`) → Delivered: **105**
  - **Tier 3 (`tests/tier3_pairwise.rs`)**: Required `>= 21` (`>= N`) → Delivered: **24**
  - **Tier 4 (`tests/tier4_scenarios.rs`)**: Required `>= 11` (`>= max(5, N/2)`) → Delivered: **12**
  - **Total Opaque-Box E2E Tests**: **246**
- **Commands**:
  - Compile check: `cargo test --no-run -p mesh-e2e --offline`
  - Enumerate suite: `cargo test -p mesh-e2e --offline -- --list`
  - Full execution (post-M6): `cargo test -p mesh-e2e --offline`
