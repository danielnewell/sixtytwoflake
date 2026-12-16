# Release candidate assessment — 2.0.0-rc.0

Status: **stabilized release candidate submitted for independent review.** No npm
publication, release tag, or deployment was created. No Virtulix Core or Hosting
repository was modified.

## 1. Repository and source baseline

- Repository: `https://github.com/danielnewell/sixtytwoflake.git`, cloned into a
  local working copy for this assessment.
- Source revision at assessment start:
  `cd3cbbdd738478e64ccb3ab7818025e95bb5825b` on `main`, tagged `v1.0.0`.
- Working tree was clean at clone. Existing repository contents: `LICENSE`
  (MPL-2.0), `index.ts`, `package.json` (version 1.0.0), `package-lock.json`.
  There were no tests, build configuration, or README in the repository.
- Published `sixtytwoflake@1.0.1` on npm was inspected from its tarball and the
  installed package. It contains the same wrapper source compiled to CommonJS
  plus `dist/index.d.ts`, `README.md` and package metadata (`main:
./dist/index.js`, `types: ./dist/index.d.ts`, `files`, `scripts`,
  `devDependencies.typescript ^6.0.3`). README documents `new
Sixtytwoflake({mid, offset})` and `generate()`.
- Published dependency graph: direct `base62@2.0.2` and `snowflake-id@1.1.0`;
  transitive `babel-runtime@6.26.0` → `core-js@2.6.12` (deprecated),
  `regenerator-runtime@0.11.1`. Five installed packages besides the root.

## 2. Confirmed baseline defects

Reproduced against installed published 1.0.1 and by source inspection during
the Core Authorization 003 investigation and release candidate stabilization:

- **Sequence exhaustion duplicate and busy wait.** At a fixed millisecond, the
  4,097th call returned duplicate identifier `1jTogqA5JD2` (sequence 0) for
  machine id 1 after 4,103 clock calls. Source wraps `seq` to 0 and runs
  `while (Date.now() <= time) {}`, then still encodes the old captured `time`.
- **Machine-id normalization collisions.** For the same timestamp and offset,
  inputs `0`, `1`, `1024`, `2047`, `1.5` all produced
  `1jTogqA5JD2`; `1023` and `-1` both produced `1jTogqA5IyY`, because
  `snowflake-id` computes `(options.mid || 1) % 1023`.
- **Backward clock accepted.** A lower timestamp produced identifier
  `1jTogqyFJYI` below earlier `1jTogqA5JD2` without error.
- **Missing epoch/timestamp bounds.** One millisecond before epoch raised
  `TypeError: Cannot convert null to a BigInt`. At epoch + 2^41 ms the library
  emitted `aZl8N0y59Qc`, which exceeds the 63-bit maximum `aZl8N0y58M7`.
- **Timestamp-zero sequence quirk.** Because `lastTime` initialized to 0, a
  call at Unix timestamp 0 looked like a repeated millisecond: the first call
  started at sequence 1 instead of 0, and the 4,096th call could enter the
  infinite busy-wait. The compatibility test avoids this old hanging case and
  explicitly verifies the corrected sequence-0 behavior.
- **Unused and deprecated dependencies.** `base62` was declared but unused;
  `snowflake-id` pulled `babel-runtime` and deprecated `core-js@2.6.12`.

## 3. Implementation changes

- Replaced the `snowflake-id` wrapper with direct implementation in
  `src/constants.ts`, `src/errors.ts`, `src/validation.ts`, `src/codec.ts`,
  `src/identifier.ts`, `src/generator.ts` and `src/index.ts`.
- Deterministic construction and stateful generation are separate modules.
- Exact 41/10/12-bit layout, base62 alphabet, no padding, 63-bit maximum and
  11-character limit are preserved.
- Machine ids are exact 0 to 1023; invalid values throw
  `IdentifierValidationError`.
- Synchronous generation throws `SequenceExhaustedError` on exhaustion and
  uses no loop, spin, or timer.
- `generateAsync` provides non-blocking timer waiting with `AbortSignal`,
  finite default `maxWaitMs` (`DEFAULT_ASYNC_MAX_WAIT_MS = 1000`), explicit
  `maxWaitMs: Infinity` opt-in for indefinite waiting, monotonic timeout
  measurement, and timer/event-listener cleanup on every exit path.
- Mixed synchronous/asynchronous callers share one state and receive unique
  sequence values. Regression during waiting fails closed without state change.
- Added exported `AbortError` extending `SixtytwoflakeError`; all library error
  classes now share one base class.
- Clock regression throws `ClockRegressionError`; state is unchanged.
- Timestamp/elapsed/offset range checks reject pre-epoch and overflow inputs
  explicitly.
- Added dual CommonJS (`dist/`) and ESM (`dist/esm/`) TypeScript build with a
  nested `dist/esm/package.json` marking ESM. Root `main` remains
  `./dist/index.js`. Added conditional `exports`, `types`, `module` and
  `sideEffects: false`.
- Added controlled clock injection as `SixtytwoflakeOptions.clock`.
- No bounded logical-clock generation was added; no future timestamps are
  generated.
- Added Prettier, ESLint, typechecking, package-consumption verification,
  compatibility tests against published 1.0.1, benchmark and GitHub Actions CI.
- Development tooling is dev-only; runtime dependencies remain zero.

## 4. Public API changes

Preserved: named export `Sixtytwoflake`; `SixtytwoflakeOptions` with `mid` and
`offset`; `generate(): string`; defaults `mid = 1`, `offset = 0`; canonical
output for valid 1.0.1 inputs above timestamp zero.

Added: deterministic construction, codec, validation and timestamp helpers
listed in [API.md](API.md), constants (including `DEFAULT_ASYNC_MAX_WAIT_MS`),
error classes (including `AbortError`), `clock`, and
`generateAsync({ signal?, maxWaitMs? })`.

Stabilization change: `generateAsync` now has a finite 1000 ms default wait
timeout. Indefinite waiting requires explicit `maxWaitMs: Infinity`. This is a
documented breaking change relative to the uncommitted/unpublished rc.0 draft
behavior and is part of the final 2.0.0 API.

Breaking changes and migration steps are in
[COMPATIBILITY.md](COMPATIBILITY.md). The release is **2.0.0** major, not a patch
or minor release.

## 5. Compatibility findings

- Exact known 1.0.1 vectors pass: `144`, `hCc8`, `8uIVrOCQOyY`,
  `8uIVrOCQNuU`, `4A8r4s`, sequences `1jTogqA5Q1q` through `1jTogqA5Q1t`, next
  millisecond `1jTogqAnr9u`.
- 250 deterministic vectors from published `sixtytwoflake@1.0.1` pass across
  five offset/elapsed combinations, five machine ids (1, 2, 7, 512, 1022) and
  ten sequence positions (0, 1, 2, 63, 64, 511, 1023, 2048, 4094, 4095).
- Maximum numeric `2^63 - 1` encodes as `aZl8N0y58M7` and decodes to
  elapsed 2,199,023,255,551, machine id 1,023, sequence 4,095.
- Canonical decoding rejects empty, leading-zero, over-length, invalid
  character and 12-character overflow identifiers.
- Epoch is consumer-defined; default offset 0. No Virtulix-specific epoch or
  machine id is embedded.
- Old machine-id normalization cases are intentionally corrected and are
  breaking: `mid: 0` now means 0, `mid: 1023` now means 1023, and invalid values
  throw.
- Timestamp-zero legacy sequence quirk is corrected; new generation starts at
  sequence 0.
- Test `separate generators have no shared coordination and can collide`
  documents the library-level uniqueness boundary. No cross-process,
  restart-safe or crash-safe guarantee is claimed.

## 6. Dependency and package changes

- Runtime dependencies: **0** (was 2 direct, 5 installed packages including
  deprecated `core-js@2.6.12`).
- Dev dependencies only: `typescript@6.0.3`, `prettier@3.10.3`,
  `eslint@10.17.0`, `@eslint/js@10.0.1`, `typescript-eslint@8.76.0`,
  `globals@17.15.0`, and `sixtytwoflake-legacy` (npm alias pinned to
  `sixtytwoflake@1.0.1` for live compatibility and benchmark verification).
  The legacy alias has transitive deprecated dev packages (`core-js@2.6.12`);
  none are runtime dependencies or packed files. The packed manifest has no
  `dependencies` field.
- Package metadata version: `2.0.0-rc.0`. Proposed final release on acceptance:
  `2.0.0`. License remains `MPL-2.0`; license text preserved.
- Published source files under `src/` contain MPL-2.0 notice headers. Legacy
  benchmark reference includes attribution to MPL-2.0 and MIT upstream code.
- No `sixtytwoflake` publication happened. No release tag was created.

## 7. Verification results

Environment recorded: Node.js `v22.21.1`, npm `10.9.4`, TypeScript `6.0.3`,
macOS (`darwin`). GitHub Actions will run the same checks on Ubuntu with Node
18, 20, 22 and 24.

- `npm test`: **46/46 tests passed** across five files:
  - `test/codec.test.mjs` (7): alphabet and small values, numeric boundaries,
    known 1.0.1 base62 values, invalid encode/decode rejection, case
    sensitivity, numeric decomposition.
  - `test/identifier.test.mjs` (9): layout constants, exact bit construction,
    boundary components, exact machine ids with no normalization, 1.0.1 vector
    re-encoding, decomposition alias, timestamp/epoch boundaries, clock-free
    pure construction, error class fields.
  - `test/generator.test.mjs` (23): stateful 1.0.1 compatibility, sequence
    progression/reset, machine-id boundaries 0 and 1023, constructor validation,
    invalid clock results, epoch/63-bit maximum, immediate exhaustion throw and
    state preservation, fail-closed regression, no synchronous busy wait,
    asynchronous wait/timeout/cancellation/already-aborted/regression cases,
    finite default timeout, explicit indefinite waiting, mixed sync/async state,
    timer/listener cleanup, concurrent async uniqueness, `AbortError` class, and
    separate-generator collision limitation.
  - `test/legacy-compat.test.mjs` (5): 250 published-1.0.1 deterministic
    vectors, timestamp-zero correction, normalization defect corrections,
    sequence-wrap duplicate reproduction, and clock/range failure behavior.
  - `test/package.test.mjs` (2): ESM and CommonJS API parity and package
    metadata/exports.
- Static gates: `npm run format:check`, `npm run lint` (zero warnings),
  `npm run typecheck` (CommonJS and ESM) all pass.
- Build: strict TypeScript compiles both CommonJS and ESM with declarations and
  source maps.
- Package verification (`npm run verify:package`): packs tarball, checks
  required/forbidden files, reads packed manifest (no runtime dependencies),
  installs into a temporary consumer, runs ESM and CommonJS scripts, and
  typechecks `.mts` and `.cts` consumers with strict NodeNext TypeScript.
- Local Node version matrix: build, all 46 tests, and packed-package
  verification passed on Node v18.20.8, v20.20.2, v22.21.1 and v24.24.0.
- GitHub Actions CI runs quality gates on Node 22 and the test/package matrix on
  Node 18, 20, 22 and 24. The run result is recorded in the completion report.

## 8. Benchmark results

Measured locally with Node v22.21.1 via `npm run benchmark`; raw results are in
`benchmark/results.json`. Timings are local measurements, not production sizing.
Database-coordinated allocator performance is separate from library performance
and was not created in this repository.

| Workload                                            |                                                    New implementation |                                                                                           Legacy 1.0.1 baseline |
| --------------------------------------------------- | --------------------------------------------------------------------: | --------------------------------------------------------------------------------------------------------------: |
| Base62 encode                                       |                                                     3,741,640 ops/sec |                                                                                     3,173,957 ops/sec reference |
| Base62 decode / identifier decode                   |                                         3,015,591 / 2,395,681 ops/sec |                                                                                          Not available in 1.0.1 |
| Single stateful generation, 100k advancing-ms calls |                                                     2,632,361 ops/sec |             320,313 ops/sec reference; **43,763 ops/sec measured directly on published 1.0.1** (20k iterations) |
| Deterministic batch construction                    |                                                     3,085,563 ops/sec |                                                 417,381 ops/sec reference path (1.0.1 had no deterministic API) |
| Sequence exhaustion at 4,096 IDs                    |            Throws `SequenceExhaustedError` in ~0.164 ms; no duplicate | Duplicate at call 4,097 after 4,103 clock reads (~9.74 ms in simulated clock fixture); actual legacy busy-waits |
| Async continuation after exhaustion                 | Resolves with next sequence 0 after ~5.69 ms timer wait; no duplicate |                                                                                                   Not available |
| Retained heap for 50,000 identifier strings         |                             About 2,000,384 bytes (~40.01 bytes/item) |                                                    Reference baseline about 2,000,440 bytes (~40.01 bytes/item) |

Benchmark methodology: the published 1.0.1 stateful generator is measured
directly using the pinned `sixtytwoflake-legacy` dev package; the legacy
reference fixture is used for base62 encoding, deterministic batch construction
(1.0.1 had no such API) and sequence-exhaustion reproduction. The fixture uses
BigInt decimal conversion and is faster than published 1.0.1's legacy `hex2dec`
path; both figures are recorded separately. Local timings are not production
sizing.

Dependency overhead: new package has 0 installed runtime packages; legacy had 5
installed packages including deprecated `core-js@2.6.12`. Memory overhead was
measured with manual GC for 50,000 retained identifier strings; raw figures are
in `benchmark/results.json`. Package tarball size and contents are checked by
`npm run verify:package`; see section 11.

## 9. Proposed package version

- Proposed release candidate: `2.0.0-rc.0` (current `package.json` version).
- Proposed final release after acceptance and any review fixes: **`2.0.0`**.
- Not a patch or minor release: corrected machine-id semantics, fail-closed
  clock regression, sequence exhaustion exceptions and the finite default async
  timeout are observable breaking behavior.

## 10. Remaining limitations and release gate

- No cross-process, restart-safe, rollback-safe or crash-safe uniqueness.
  External durable coordination is required.
- Maximum 4,096 identifiers per millisecond per instance for stateful mode.
- Synchronous `generate()` fails at exhaustion; callers needing waiting must
  use `generateAsync`.
- `generateAsync` waits at most 1000 ms by default; indefinite waiting requires
  explicit `maxWaitMs: Infinity` and must be paired with cancellation or an
  external bound where availability matters.
- Bounded logical-clock generation is deferred; no future timestamp tolerance.
- Consumer must choose an epoch offset that leaves current timestamps in the
  41-bit range. Timestamp field is elapsed from that offset.
- Benchmarks are local single-machine measurements. The dev-only legacy alias
  brings deprecated packages into the development tree only; the packed
  package has no runtime dependencies.
- Node 18 is runtime-verified but is end-of-life upstream; quality-gate lint
  tooling (ESLint 10) runs on Node 22 in CI, while Node 18 CI runs build, tests
  and packed-package consumption.
- Package is an unpublished release candidate. It is not claimed production
  ready beyond these verification results.
- Stop at the independent review gate. No npm publication or release tag.

Recommended Core integration approach: keep existing Core identifiers unchanged;
adopt deterministic `composeIdentifier`/`encodeIdentifier` and
`decodeIdentifier`/`decomposeIdentifierValue` primitives with Core's own epoch
and machine id; continue using Core's PostgreSQL high-water authority rather
than relying on library instance state. Any bounded logical clock policy remains
subject to OD-C37 and is not supplied by this library.

## 11. Package contents and verification record

Recorded from `npm run verify:package`: passed build, ESM consumption, CommonJS
consumption and strict TypeScript (`.mts`/`.cts`) consumption for the packed
tarball. The package contains 63 files: `package.json`, `LICENSE`, `README.md`,
`CHANGELOG.md`, CommonJS `dist` output with declarations and maps, ESM
`dist/esm` output with declarations and maps, and `docs/API.md`,
`docs/COMPATIBILITY.md`. Source, tests, scripts, benchmark files, lockfile,
node_modules, release assessment and tarballs are excluded. The packed manifest
has no runtime dependencies. `package.json` remains the authoritative version
metadata.

## 12. Stabilization release review

- **Public API consistency:** stateful and deterministic paths are separate.
  Added `DEFAULT_ASYNC_MAX_WAIT_MS`; `generateAsync` keeps the same options
  shape, with a finite default and explicit `maxWaitMs: Infinity` opt-in.
- **Error classes:** all library errors now extend `SixtytwoflakeError`.
  Cancellation uses exported `AbortError` with `name === "AbortError"`; existing
  `ClockRegressionError`, `SequenceExhaustedError`, `ClockStalledError` and
  `IdentifierValidationError` behavior is preserved.
- **Package exports and declarations:** dual CommonJS/ESM exports, nested ESM
  package marker, TypeScript declarations, `types` and `main` verified by packed
  consumption and typechecking of both `.mts` and `.cts` consumers.
- **Package contents:** internal release assessment removed from packed `files`;
  source, tests, scripts, benchmark files, lockfile and dev dependencies are not
  packed. Packed manifest has zero runtime dependencies.
- **License and notices:** MPL-2.0 LICENSE preserved; published source has MPL
  headers; benchmark legacy reference has upstream attribution.
- **README/examples:** examples use exported APIs and match the implemented
  options, errors and timeout behavior.
- **Compatibility/migration documentation:** includes published-1.0.1 vectors,
  normalization defects, timestamp-zero quirk, default timeout change, deep
  import guidance and cross-process uniqueness limits.
- **Semantic version:** **2.0.0** major remains correct. Stabilization changes
  are part of the unpublished `2.0.0-rc.0` candidate and do not introduce
  unrelated features.
- **Benchmark methodology:** published 1.0.1 is measured directly for stateful
  generation; reference fixture cover paths that 1.0.1 did not expose; timings
  are local only and label the difference.
- **Unresolved API decisions for independent review:** confirm 1000 ms as the
  default async wait limit; confirm `maxWaitMs: Infinity` as the indefinite
  opt-in; confirm Node 18 runtime support policy despite upstream end-of-life;
  confirm acceptance of a dev-only published-1.0.1 compatibility alias with its
  deprecated transitive dev packages; confirm no further public API changes
  before final `2.0.0`.
