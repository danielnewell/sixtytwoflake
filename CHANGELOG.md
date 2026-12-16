# Changelog

All notable changes to this project are documented here.

## [2.0.0-rc.0] - 2026-12-16 (release candidate, unpublished)

### Changed (breaking)

- Machine identifier `mid` is validated as an exact integer from 0 to 1023.
  Invalid values throw `IdentifierValidationError`; no silent normalization.
  `mid: 0` and `mid: 1023` now mean machine ids 0 and 1023 instead of being
  normalized to 1 and 0.
- Clock regression fails closed with `ClockRegressionError` and preserves
  generator state instead of emitting a lower identifier.
- Sequence exhaustion at 4095 in one millisecond throws
  `SequenceExhaustedError` in `generate()` instead of duplicating sequence 0
  and synchronously busy-waiting.
- Epoch, timestamp, elapsed-millisecond, sequence, machine-id and 63-bit
  identifier bounds are validated explicitly. Pre-epoch and overflow inputs
  throw `IdentifierValidationError` instead of an internal `TypeError` or an
  out-of-range identifier.
- Minimum runtime is Node.js 18. Package now provides dual CommonJS and ESM
  entry points with TypeScript declarations.
- `generateAsync` now defaults to a finite 1000 ms wait timeout
  (`DEFAULT_ASYNC_MAX_WAIT_MS`) and rejects with `ClockStalledError` when it
  expires. Use `maxWaitMs: Infinity` to explicitly opt in to indefinite
  waiting.

### Added

- Deterministic construction primitives: `composeIdentifier`,
  `encodeIdentifier`, `decodeIdentifier`, `decomposeIdentifier`,
  `decomposeIdentifierValue`, `parseIdentifier`, `isValidIdentifier`.
- Base62 codec exports `encodeBase62` and `decodeBase62`.
- Validation helpers `validateMachineId`, `validateSequence`,
  `validateElapsedMs`, `validateOffsetMs`, `validateTimestampMs`, plus
  `timestampToElapsedMs` and `elapsedMsToTimestamp`.
- Controlled clock injection through `SixtytwoflakeOptions.clock`.
- `generateAsync({ signal?, maxWaitMs? })` with timer-based waiting, AbortSignal
  cancellation, timeout and clock-regression failures, and state preservation.
- Exported error classes: `SixtytwoflakeError`, `IdentifierValidationError`,
  `AbortError`, `ClockRegressionError`, `SequenceExhaustedError`,
  `ClockStalledError`.
- `DEFAULT_ASYNC_MAX_WAIT_MS` exported constant (1000 ms).
- Exported layout constants and test suite, build scripts, benchmarks and
  package consumption verification.
- Added Prettier, ESLint, typecheck, package-consumption checks, GitHub Actions
  CI and live compatibility tests against published `sixtytwoflake@1.0.1`.
  Tooling is development-only and introduces no runtime dependencies.

### Fixed

- Duplicate identifier on sequence exhaustion (previously call 4097 in one
  millisecond returned a copy of sequence 0).
- Synchronous busy-wait polling during sequence exhaustion.
- Machine-id normalization collisions caused by `snowflake-id`'s modulo 1023
  and truthy defaults.
- Acceptance of backward clocks and lack of timestamp/epoch bounds validation.
- Timestamp-zero legacy quirk: 1.0.1 started at sequence 1 at Unix time 0; 2.0
  starts at sequence 0.
- Async timer and abort-listener cleanup on success, timeout and cancellation.
- Compatibility-preserving base62 output for all valid 1.0.1 inputs above zero,
  verified with published 1.0.1 across deterministic vectors.

### Removed

- Runtime dependencies `snowflake-id@^1.1.0` and unused `base62@^2.0.2`.
- Transitive deprecated dependency chain `babel-runtime@6.26.0`,
  `core-js@2.6.12`, and `regenerator-runtime@0.11.1`.
- Legacy compiled-only package structure; source is now under `src/` with a
  reproducible TypeScript build.

### Deferred

- Bounded logical-clock generation and future timestamp tolerance. No such
  behavior is implemented in this release candidate.
