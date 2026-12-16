# API reference

This document describes the public API of sixtytwoflake 2.0.0-rc.0. All
identifiers are canonical base62 strings unless stated otherwise.

## Constants

| Export                                                  | Value or meaning                                                 |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `BASE62_ALPHABET`                                       | `0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ` |
| `TIMESTAMP_BITS`, `MACHINE_ID_BITS`, `SEQUENCE_BITS`    | `41`, `10`, `12`                                                 |
| `TIMESTAMP_SHIFT`, `MACHINE_ID_SHIFT`, `SEQUENCE_SHIFT` | `22`, `12`, `0`                                                  |
| `MAX_ELAPSED_MS`                                        | `2199023255551` (`2^41 - 1`)                                     |
| `MAX_MACHINE_ID`                                        | `1023` (`2^10 - 1`)                                              |
| `MAX_SEQUENCE`                                          | `4095` (`2^12 - 1`)                                              |
| `MAX_IDENTIFIER_VALUE`                                  | `9223372036854775807n` (`2^63 - 1`)                              |
| `MAX_IDENTIFIER_LENGTH`                                 | `11`                                                             |
| `DEFAULT_MACHINE_ID`                                    | `1`                                                              |
| `DEFAULT_OFFSET_MS`                                     | `0`                                                              |
| `DEFAULT_ASYNC_MAX_WAIT_MS`                             | `1000` (default finite wait timeout for `generateAsync`)         |

## Errors

All exported error classes inherit from `SixtytwoflakeError`, which inherits
from `Error` and sets `name` to its class name.

| Error                       | When it is thrown                                                                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IdentifierValidationError` | Invalid option, timestamp, offset, component, base62 value, encoded identifier, or clock result.                                                            |
| `AbortError`                | `generateAsync` is cancelled by an already-aborted signal or an abort during waiting. `name` is `"AbortError"`. State is unchanged.                         |
| `ClockRegressionError`      | A generator reads a timestamp lower than the timestamp it last used. Carries `previousTimestampMs` and `currentTimestampMs`. State is unchanged.            |
| `SequenceExhaustedError`    | Synchronous generation cannot allocate another sequence in the current millisecond (sequence 4095 already used). Carries `timestampMs`. State is unchanged. |
| `ClockStalledError`         | `generateAsync` reached `maxWaitMs` while the clock had not advanced enough to allocate. Carries `lastTimestampMs` and `maxWaitMs`. State is unchanged.     |

`AbortError` is exported and inherits from `SixtytwoflakeError`, like the other
library error classes. `name` is `"AbortError"`.

## Validation and timestamp conversion

### `validateMachineId(machineId)`

Requires an integer from 0 to 1023. Throws `IdentifierValidationError` otherwise.
No normalization is applied.

### `validateSequence(sequence)`

Requires an integer from 0 to 4095. Throws `IdentifierValidationError` otherwise.

### `validateElapsedMs(elapsedMs)`

Requires a safe integer from 0 to 2199023255551. Throws
`IdentifierValidationError` otherwise.

### `validateOffsetMs(offsetMs)`

Requires a safe integer in milliseconds. Negative and positive offsets are
allowed. Throws `IdentifierValidationError` otherwise.

### `timestampToElapsedMs(timestampMs, offsetMs = 0)`

Validates `offsetMs` and `timestampMs` as safe integers, validates that
`timestampMs - offsetMs` is a safe integer in the 41-bit elapsed range, and
returns `elapsedMs`.

### `validateTimestampMs(timestampMs, offsetMs = 0)`

Calls `timestampToElapsedMs` and discards the result. Throws
`IdentifierValidationError` if the timestamp cannot be represented.

### `elapsedMsToTimestamp(elapsedMs, offsetMs = 0)`

Validates both values, checks that their sum is a safe integer, and returns the
consumer timestamp in Unix milliseconds.

## Base62 codec

### `encodeBase62(value)`

Accepts a non-negative `bigint` from 0 to `MAX_IDENTIFIER_VALUE`. Returns the
canonical base62 string with no leading zeros. Value `0n` encodes as `"0"`.
Rejects non-bigint, negative, or out-of-range values with
`IdentifierValidationError`.

### `decodeBase62(value)`

Accepts a canonical base62 string and returns a `bigint` from 0 to
`MAX_IDENTIFIER_VALUE`. It rejects empty strings, strings longer than 11
characters, leading zero characters (except `"0"`), non-base62 characters,
non-strings, and values above `2^63 - 1` with `IdentifierValidationError`.
Decoding is case-sensitive.

### `parseIdentifier(identifier)`

Canonical decode to `bigint`; same validation as `decodeBase62`.

### `isValidIdentifier(identifier)`

Returns `true` when `decodeBase62` would accept the input, otherwise `false`.
It never throws for malformed input.

## Deterministic identifier primitives

These functions do not read a clock, hold state, or coordinate uniqueness.

### `IdentifierComponents`

```ts
interface IdentifierComponents {
  readonly elapsedMs: number;
  readonly machineId: number;
  readonly sequence: number;
}
```

### `composeIdentifier(components)`

Validates all three fields and returns the 63-bit `bigint`
`(elapsedMs << 22) | (machineId << 12) | sequence`. This is the deterministic
construction primitive for external allocation authorities that store numeric
high-water values.

### `encodeIdentifier(components)`

Returns `encodeBase62(composeIdentifier(components))`. Deterministic and
independent of system time. Existing valid 1.0.1 identifiers round-trip
identically.

### `decomposeIdentifierValue(value)`

Accepts a `bigint` from 0 to `2^63 - 1` and returns
`{ elapsedMs, machineId, sequence }`. Rejects other values with
`IdentifierValidationError`.

### `decodeIdentifier(identifier)`

Validates the canonical string, converts it to a numeric value, and returns
`{ elapsedMs, machineId, sequence }`. `decomposeIdentifier` is an exported alias
of this function.

## Stateful generator

### `SixtytwoflakeOptions`

```ts
interface SixtytwoflakeOptions {
  mid?: number;
  offset?: number;
  clock?: () => number;
}
```

- `mid`: exact machine identifier from 0 to 1023. Default: 1. Invalid values,
  including negative numbers, numbers greater than 1023, fractions, `NaN`, and
  `null`, throw `IdentifierValidationError`.
- `offset`: epoch offset in Unix milliseconds. Default: 0. Must be a safe
  integer.
- `clock`: optional function returning Unix milliseconds. Default:
  `() => Date.now()`. Results must be safe integers and must map to elapsed
  milliseconds from 0 to 2199023255551. Invalid results fail closed.

### `new Sixtytwoflake(options?)`

Validates options immediately. A non-object options value throws
`IdentifierValidationError`. The constructor does not read the clock.

### `generate()`

Synchronously returns a canonical base62 identifier using one clock read.

- First call or newer timestamp: sequence 0.
- Same timestamp: next sequence from 1 to 4095.
- Clock lower than the last used timestamp: throws `ClockRegressionError`.
- Sequence 4095 already used: throws `SequenceExhaustedError`. It does not
  wait, spin, or emit a duplicate.

State changes only after an identifier is successfully encoded. Failed calls do
not consume sequence values or modify the last timestamp.

### `generateAsync(options?)`

Returns a `Promise<string>` with asynchronous clock-advance waiting.

```ts
interface GenerateAsyncOptions {
  signal?: AbortSignal;
  maxWaitMs?: number;
}
```

- If `signal.aborted` is true before generation, rejects with `AbortError`
  without consuming a sequence value.
- If capacity is available, resolves immediately with the next identifier.
- If the clock regressed, rejects immediately with `ClockRegressionError`.
- If sequence capacity is exhausted for the last timestamp, waits with
  `setTimeout` polling at about 1 millisecond intervals. It does not block the
  event loop and does not spin synchronously.
- When the clock advances, the next identifier is generated normally with
  sequence 0 for the new timestamp. Concurrent sync and async callers share
  generator state and receive distinct identifiers.
- If the clock moves backwards during the wait, rejects with
  `ClockRegressionError`.
- If `signal` aborts, clears the timer and removes the abort listener, then
  rejects with exported `AbortError`. Cancellation does not change state.
- `maxWaitMs` defaults to `DEFAULT_ASYNC_MAX_WAIT_MS` (**1000 ms**). Valid values
  are non-negative finite numbers and `Infinity`. Use `maxWaitMs: Infinity` as
  the explicit opt-in for indefinite waiting. An expired finite timeout rejects
  with `ClockStalledError`. `maxWaitMs` is measured with monotonic real time
  (`performance.now`, with `Date.now` fallback); it is a wait limit, not a
  logical clock.
- Timers and event listeners are cleaned up on success, timeout and
  cancellation.
- Invalid options reject with `IdentifierValidationError`.
- Ordering between concurrent waiters is not guaranteed; uniqueness is.
- Waiting can be cancelled after any successful identifier; cancellation does
  not consume a sequence value. When capacity is available, the function resolves
  immediately before waiting.

## Timestamp semantics and uniqueness

The 41-bit field is elapsed milliseconds from the consumer's `offset` (default
0). `generate` and `generateAsync` use the supplied clock timestamp directly.
They do not add a logical offset or generate future timestamps. Bounded
logical-clock generation is deferred and is not part of this API.

State is local to one `Sixtytwoflake` instance. The library does not coordinate
multiple instances, processes, restarts, or rollbacks. It provides no
cross-process, restart-safe, or crash-safe uniqueness claim. External
coordination is required for those guarantees. Identifiers are predictable
metadata and must not be used as credentials or secrets.
