# Compatibility and migration guide (1.0.1 to 2.0.0)

## Baseline

The public repository baseline is `github.com/danielnewell/sixtytwoflake`, branch
`main` at commit `cd3cbbdd738478e64ccb3ab7818025e95bb5825b` (tag `v1.0.0`). The
published npm package `sixtytwoflake@1.0.1` contains the same source compiled to
CommonJS, with package metadata updated for `dist`, TypeScript declarations and
`files`. There were no tests, no build configuration in the repository, and no
README in the repository at baseline.

Baseline runtime dependency graph:

- direct: `base62@^2.0.2` (declared but unused), `snowflake-id@^1.1.0`
- transitive under `snowflake-id`: `babel-runtime@6.26.0`, `core-js@2.6.12`
  (deprecated), `regenerator-runtime@0.11.1`

## Existing public interfaces in 1.0.1

```ts
export interface SixtytwoflakeOptions {
  mid?: number;
  offset?: number;
}
export class Sixtytwoflake {
  constructor(options?: SixtytwoflakeOptions);
  generate(): string;
}
```

Published 1.0.1 was CommonJS (`main: "./dist/index.js"`, `types:
"./dist/index.d.ts"`) with no `exports` map. It exposed the named export
`Sixtytwoflake`; there was no default export. Its behavior was delegated to
`snowflake-id@1.1.0` and a local base62 conversion.

## Compatible behavior

The following behavior is preserved for valid 1.0.1 inputs:

- Named export `Sixtytwoflake`, constructor option names `mid` and `offset`, and
  the synchronous `generate(): string` method.
- Defaults `mid = 1`, `offset = 0`.
- Exact 41-bit elapsed milliseconds, 10-bit machine identifier, 12-bit
  sequence layout: `(elapsedMs << 22) | (machineId << 12) | sequence`.
- Same base62 alphabet, no zero padding, case sensitivity, maximum 11
  characters, and maximum value `2^63 - 1`.
- Same sequence progression 0 to 4095 within a millisecond and reset to 0 on
  the next millisecond.
- Identifiers from the published 1.0.1 package round-trip identically when
  using valid `mid` values 1 to 1022 and valid timestamps above zero in range.
  Covered vectors include `144`, `hCc8`, `8uIVrOCQOyY`, `8uIVrOCQNuU`, `4A8r4s`,
  `1jTogqA5Q1q` to `1jTogqA5Q1t`, `1jTogqAnr9u`, and maximum `aZl8N0y58M7`. The
  test suite checks 250 deterministic vectors across five offset/elapsed
  combinations, five machine ids and ten sequence positions.
- Existing `offset` and consumer-specific epochs remain supported. No Virtulix
  epoch or machine id is assumed by the library.
- CommonJS `main` path `./dist/index.js` remains present for existing require
  consumers.

## Corrected behavior

| Deficiency in 1.0.1                                                                                                                                                                     | 2.0 behavior                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Sequence wrap emitted a duplicate on call 4097 in one millisecond and synchronously busy-waited.                                                                                        | `generate()` throws `SequenceExhaustedError` immediately; `generateAsync()` can wait with a timer. No duplicate or synchronous spin. |
| `snowflake-id` normalized machine ids with `(mid                                                                                                                                        |                                                                                                                                      | 1) % 1023`, causing collisions for 0, 1023, 1024, 2047, fractions and negative values. | `mid` is validated as an exact integer 0 to 1023. There is no normalization. |
| Backward wall clocks were accepted and produced lower identifiers.                                                                                                                      | Generation fails closed with `ClockRegressionError` and unchanged state.                                                             |
| Epoch/41-bit bounds were not enforced. Pre-epoch timestamps raised an internal `TypeError`; overflow returned an out-of-range identifier.                                               | `IdentifierValidationError` is thrown for invalid timestamps, elapsed values, offsets and encoded values.                            |
| At Unix timestamp `0`, `lastTime = 0` looked like a repeated millisecond: first call began at sequence `1` instead of `0`, and the 4,096th call could wrap into the infinite busy-wait. | First call at elapsed `0` uses sequence `0`; normal exhaustion handling applies.                                                     |
| Runtime depended on deprecated `core-js@2.6.12` through `snowflake-id`, and declared unused `base62`.                                                                                   | Zero runtime dependencies; direct implementation.                                                                                    |

The source of the prior defects was `snowflake-id@1.1.0` and the 1.0.1 wrapper,
not validated behavior that must be retained. Core's existing safeguards were
avoiding these defects.

## Breaking changes

Version 2 is a **major** release. It is not a patch or minor release.

1. **Machine-id validation instead of normalization.** `mid: 0` now emits
   machine id 0 instead of 1. `mid: 1023` now emits machine id 1023 instead of 0. Negative, `>= 1024`, fractional, `NaN`, and `null` values throw
   `IdentifierValidationError`.
   - Migration: validate stored configuration; if old behavior was relied on,
     pass the intended normalized value explicitly (for example `mid: 1`
     instead of `mid: 0` or `mid: 1024`).
2. **Clock regression fails closed.** A clock lower than the last generated
   timestamp throws `ClockRegressionError` instead of emitting a lower id.
   - Migration: catch the error, alert/readiness-gate, restore clock
     synchronization, and retry after the clock reaches or passes the previous
     timestamp. State is not rewound.
3. **Sequence exhaustion no longer busy-waits or duplicates.** Synchronous
   `generate()` throws `SequenceExhaustedError` after sequence 4095.
   - Migration: catch the error and retry later, or use `generateAsync` with a
     cancellation signal and optional `maxWaitMs`. `generateAsync` now defaults
     to a finite **1000 ms** timeout (`ClockStalledError`); pass
     `maxWaitMs: Infinity` to opt in to indefinite waiting. At most 4,096
     identifiers per millisecond per instance remain possible.
4. **Invalid timestamps, offsets, identifiers and options throw explicit
   validation errors.** Pre-epoch input now throws `IdentifierValidationError`
   rather than an internal `TypeError`; overflow is rejected rather than emitted.
   - Migration: ensure offsets/timestamps are finite safe integer milliseconds
     and choose an offset that leaves the current time within the 41-bit range.
5. **Runtime requirement is Node.js 18 or later**, with dual CommonJS/ESM
   exports and TypeScript declarations. The package no longer publishes a bare
   CommonJS-only entry and now defines an `exports` map.
   - Migration: use Node 18+, import via ESM or require via CommonJS. Existing
     `require("sixtytwoflake")` consumers continue to receive the named export.
     Undocumented deep imports such as `sixtytwoflake/dist/index.js` are blocked
     by the `exports` map; change them to the package root import.

## New interfaces

- ESM and CommonJS support with conditional type declarations.
- Controlled test clock: `SixtytwoflakeOptions.clock`.
- Async generation: `generateAsync({ signal?, maxWaitMs? })` with finite default
  timeout `DEFAULT_ASYNC_MAX_WAIT_MS` (1000 ms), explicit `maxWaitMs: Infinity`
  for indefinite waiting, and exported `AbortError` for cancellation.
- Deterministic construction and allocation support:
  `composeIdentifier`, `encodeIdentifier`, `decodeIdentifier`,
  `decomposeIdentifier`, `decomposeIdentifierValue`, `parseIdentifier`,
  `isValidIdentifier`.
- Base62 codec: `encodeBase62`, `decodeBase62`.
- Validation and timestamp helpers: `validateMachineId`, `validateSequence`,
  `validateElapsedMs`, `validateOffsetMs`, `validateTimestampMs`,
  `timestampToElapsedMs`, `elapsedMsToTimestamp`.
- Constants and error classes listed in [API.md](API.md).

## Deprecated interfaces

None. `Sixtytwoflake`, `SixtytwoflakeOptions`, `mid`, `offset` and `generate()`
remain supported. No new deprecation is introduced.

## Migration checklist

- Pin/install `sixtytwoflake@2.0.0` (or the accepted release candidate) and
  confirm Node.js 18+.
- Validate all configured `mid` values are integers 0 to 1023. Replace
  accidental values that previously relied on normalization.
- Ensure `offset` is a safe integer millisecond epoch; verify current timestamps
  are at or after the epoch and before epoch plus 2,199,023,255,551 ms.
- Add handling for `ClockRegressionError`, `SequenceExhaustedError`,
  `ClockStalledError`, and `IdentifierValidationError`.
- Prefer `generateAsync` in request paths that can burst more than 4,096 IDs in
  one millisecond per instance, or rely on deterministic construction from an
  external allocator.
- If uniqueness spans processes, restarts, or rollbacks, keep or add durable
  external coordination; do not rely on the library instance alone.
- Decode/compare stored identifiers with the new helpers if needed; existing
  valid 1.0.1 identifiers remain valid and unchanged.

## Timestamp semantics and non-claims

The timestamp field is `elapsedMs` from the consumer's `offset`. The library
returns identifiers at the observed clock timestamp only. It does not generate
future logical timestamps. Bounded logical clock behavior is deferred and not
implemented. The library makes no cross-process, restart-safe, crash-safe, or
database-coordinated uniqueness claim.
