# sixtytwoflake

Generate and decode base62-encoded 63-bit Snowflake identifiers.

Version 2 replaces the `snowflake-id` dependency with a direct, validated
implementation. It has zero runtime dependencies and provides both deterministic
construction primitives and safe stateful generation.

- Package formats: CommonJS and ES modules with TypeScript declarations.
- Node.js: 18 or later (verified in CI on Node 18, 20, 22 and 24).
- Runtime dependencies: none.
- License: MPL-2.0.

## Install

```bash
npm install sixtytwoflake
```

## Quick start

```ts
import { Sixtytwoflake } from "sixtytwoflake";

const flake = new Sixtytwoflake({
  mid: 1,
  offset: new Date("2025-01-01T00:00:00.000Z").getTime(),
});

const id = flake.generate();
console.log(id);
```

CommonJS:

```js
const { Sixtytwoflake } = require("sixtytwoflake");

const flake = new Sixtytwoflake({ mid: 1 });
const id = flake.generate();
```

`mid` is the 10-bit machine identifier (0 to 1023). It defaults to 1. `offset` is
the consumer's epoch in Unix milliseconds. It defaults to 0. Passing an invalid
value throws `IdentifierValidationError`; the library never normalizes invalid
machine identifiers or offsets.

## Deterministic construction and external allocation

The deterministic API does not read a clock and does not coordinate uniqueness.
It supports external allocation authorities, including a database high-water
allocator.

```ts
import {
  composeIdentifier,
  decodeIdentifier,
  elapsedMsToTimestamp,
  encodeIdentifier,
  timestampToElapsedMs,
} from "sixtytwoflake";

const epochMs = Date.UTC(2025, 0, 1);
const timestampMs = Date.now();
const elapsedMs = timestampToElapsedMs(timestampMs, epochMs);

// Choose and durably reserve components with your own authority.
const numericValue = composeIdentifier({
  elapsedMs,
  machineId: 1,
  sequence: 0,
});
const identifier = encodeIdentifier({ elapsedMs, machineId: 1, sequence: 0 });

const parts = decodeIdentifier(identifier);
const originalTimestampMs = elapsedMsToTimestamp(parts.elapsedMs, epochMs);
```

`composeIdentifier` returns the exact 63-bit numeric value, suitable for a
durable high-water column. `encodeIdentifier` returns its canonical base62
string. `decodeIdentifier` and `decomposeIdentifier` return
`{ elapsedMs, machineId, sequence }`. Timestamps are only another view of
`elapsedMs` plus the consumer's offset.

## Identifier format

| Field                                          | Bits | Range                  |
| ---------------------------------------------- | ---: | ---------------------- |
| Elapsed milliseconds since the consumer offset |   41 | `0` to `2199023255551` |
| Machine identifier                             |   10 | `0` to `1023`          |
| Sequence                                       |   12 | `0` to `4095`          |

The numeric layout is:

```text
(elapsedMs << 22) | (machineId << 12) | sequence
```

Canonical base62 encoding uses the alphabet
`0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ`, has no zero
padding, rejects leading zero characters, is case-sensitive, and has a maximum
length of 11 characters. The maximum numeric value is `2^63 - 1`
(`9223372036854775807`, encoded as `aZl8N0y58M7`).

The epoch is consumer-defined. Version 1.0.1 identifiers with valid inputs decode
and re-encode identically. The library does not assume Virtulix's epoch or
machine identifiers.

## Stateful generation behavior

`new Sixtytwoflake({ mid, offset, clock })` keeps per-instance state:

- Same millisecond: sequence increments from 0 to 4095.
- Newer millisecond: sequence resets to 0.
- Clock regression: fails closed with `ClockRegressionError`; state is unchanged.
- Sequence exhaustion: `generate()` throws `SequenceExhaustedError`. It never
  duplicates an identifier and never busy-waits.
- Bounded logical-clock generation and future timestamps are not implemented.

`generateAsync(options?)` provides a non-blocking wait for sequence exhaustion:

```ts
const controller = new AbortController();
const id = await flake.generateAsync({
  signal: controller.signal,
  maxWaitMs: 1000,
});
```

If capacity is available it returns immediately. If capacity is exhausted it
waits with a timer until the clock advances. The default timeout is **1000 ms**
(`DEFAULT_ASYNC_MAX_WAIT_MS`). Pass `maxWaitMs: Infinity` to explicitly opt in to
indefinite waiting. Cancellation rejects with the exported `AbortError` class.
A timeout rejects with `ClockStalledError`. If the clock regresses during a wait
it rejects with `ClockRegressionError`. Timers and abort listeners are cleaned
up on success, timeout and cancellation. State changes only when an identifier
is returned.

`clock` is an optional function returning Unix milliseconds. It defaults to
`Date.now` and exists for tests and controlled environments; invalid clock
results fail closed.

## Uniqueness limits

The stateful generator guarantees monotonic, non-repeating sequence values for
one generator instance while its own observed clock does not move backwards.
It does **not** provide cross-process or restart-safe uniqueness. Two instances,
processes, or restarted processes using the same machine id and timestamp can
generate the same identifier. Use an external coordination mechanism, such as a
durable database high-water authority, when uniqueness must span processes,
machines, restarts, or rollback. Identifiers are predictable metadata and must
never be used as secrets or credentials.

## API documentation

See [docs/API.md](docs/API.md) for every export, option, error, boundary, and
cancellation rule. See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) for the
1.0.1 compatibility and migration guide, and [CHANGELOG.md](CHANGELOG.md) for the
2.0.0-rc.0 changes.

## Development and verification

```bash
npm install
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
npm run verify:package
npm run benchmark
```

- `npm run format:check` / `npm run format` check or apply Prettier formatting.
- `npm run lint` runs ESLint with zero allowed warnings.
- `npm run typecheck` checks both CommonJS and ESM TypeScript source.
- `npm run build` compiles CommonJS to `dist/` and ES modules to `dist/esm/`.
- `npm test` builds first, then runs the Node.js test suite, including
  compatibility vectors against published `sixtytwoflake@1.0.1`.
- `npm run verify:package` packs the package, checks its file list and manifest,
  installs the tarball into a temporary consumer, and verifies CommonJS, ESM and
  TypeScript consumption.
- `npm run benchmark` runs the equivalent-workload benchmark and writes
  `benchmark/results.json`.
- `npm run check` runs formatting, linting, typechecking, tests and package
  verification in sequence.

All development tools are dev dependencies. The packed package has no runtime
dependencies. GitHub Actions runs lint/format/type checks and a Node 18, 20, 22
and 24 test matrix.

## License

MPL-2.0. See [LICENSE](LICENSE).
