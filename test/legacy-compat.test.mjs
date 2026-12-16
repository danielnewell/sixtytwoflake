import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  ClockRegressionError,
  IdentifierValidationError,
  MAX_ELAPSED_MS,
  SequenceExhaustedError,
  Sixtytwoflake,
  decodeIdentifier,
  encodeIdentifier,
  isValidIdentifier,
  parseIdentifier,
} from "sixtytwoflake";

const require = createRequire(import.meta.url);
const legacyPackage = require("sixtytwoflake-legacy");
const LegacySixtytwoflake = legacyPackage.Sixtytwoflake;

if (typeof LegacySixtytwoflake !== "function") {
  throw new Error(
    "Published sixtytwoflake@1.0.1 compatibility package not found",
  );
}

const realDateNow = Date.now;

function withLegacyClock(timestampMs, fn) {
  Date.now = () => timestampMs;
  try {
    return fn();
  } finally {
    Date.now = realDateNow;
  }
}

function legacyIdentifier({ mid, offset, timestampMs, sequence }) {
  return withLegacyClock(timestampMs, () => {
    const generator = new LegacySixtytwoflake({ mid, offset });
    let id = "";
    for (let index = 0; index <= sequence; index++) {
      id = generator.generate();
    }
    return id;
  });
}

test("published 1.0.1 matches new deterministic output across valid bit boundaries", () => {
  const offsetsAndElapsed = [
    { offset: 0, elapsedMs: 1 },
    { offset: 1, elapsedMs: 0 },
    { offset: 1_735_689_600_000, elapsedMs: 123_456_789 },
    { offset: -500_000, elapsedMs: 1_099_511_627_776 },
    { offset: 1_735_689_600_000, elapsedMs: MAX_ELAPSED_MS },
  ];
  const machineIds = [1, 2, 7, 512, 1022];
  const sequences = [0, 1, 2, 63, 64, 511, 1023, 2048, 4094, 4095];

  let vectorCount = 0;
  for (const { offset, elapsedMs } of offsetsAndElapsed) {
    const timestampMs = offset + elapsedMs;
    for (const mid of machineIds) {
      const legacyIds = withLegacyClock(timestampMs, () => {
        const generator = new LegacySixtytwoflake({ mid, offset });
        const ids = [];
        for (let index = 0; index <= 4095; index++) {
          ids.push(generator.generate());
        }
        return ids;
      });

      for (const sequence of sequences) {
        const legacyId = legacyIds[sequence];
        const expectedId = encodeIdentifier({
          elapsedMs,
          machineId: mid,
          sequence,
        });
        assert.equal(
          expectedId,
          legacyId,
          `legacy vector offset=${offset} elapsed=${elapsedMs} mid=${mid} seq=${sequence}`,
        );
        assert.ok(isValidIdentifier(legacyId));
        assert.deepEqual(decodeIdentifier(legacyId), {
          elapsedMs,
          machineId: mid,
          sequence,
        });
        vectorCount++;
      }
    }
  }
  assert.equal(vectorCount, 250);
});

test("published 1.0.1 timestamp-zero sequence quirk is corrected", () => {
  const offset = 0;
  const newFirst = new Sixtytwoflake({
    mid: 1,
    offset,
    clock: () => 0,
  }).generate();
  assert.deepEqual(decodeIdentifier(newFirst), {
    elapsedMs: 0,
    machineId: 1,
    sequence: 0,
  });

  Date.now = () => 0;
  let legacyFirst;
  let legacySecond;
  try {
    const generator = new LegacySixtytwoflake({ mid: 1, offset });
    legacyFirst = generator.generate();
    legacySecond = generator.generate();
  } finally {
    Date.now = realDateNow;
  }
  assert.deepEqual(decodeIdentifier(legacyFirst), {
    elapsedMs: 0,
    machineId: 1,
    sequence: 1,
  });
  assert.deepEqual(decodeIdentifier(legacySecond), {
    elapsedMs: 0,
    machineId: 1,
    sequence: 2,
  });
  assert.notEqual(newFirst, legacyFirst);
});

test("published 1.0.1 normalization defects are corrected and documented", () => {
  const offset = 1_735_689_600_000;
  const timestampMs = 2_000_000_000_000;
  const validOne = legacyIdentifier({
    mid: 1,
    offset,
    timestampMs,
    sequence: 0,
  });
  const validTwo = legacyIdentifier({
    mid: 2,
    offset,
    timestampMs,
    sequence: 0,
  });

  assert.equal(
    legacyIdentifier({ mid: 0, offset, timestampMs, sequence: 0 }),
    validOne,
  );
  assert.equal(
    legacyIdentifier({ mid: 1024, offset, timestampMs, sequence: 0 }),
    validOne,
  );
  assert.equal(
    legacyIdentifier({ mid: 2047, offset, timestampMs, sequence: 0 }),
    validOne,
  );
  assert.equal(
    legacyIdentifier({ mid: 1.5, offset, timestampMs, sequence: 0 }),
    validOne,
  );
  assert.equal(
    legacyIdentifier({ mid: -1, offset, timestampMs, sequence: 0 }),
    legacyIdentifier({ mid: 1023, offset, timestampMs, sequence: 0 }),
  );

  // New behavior: exact valid ids 0 and 1023, invalid ids rejected.
  const newZero = new Sixtytwoflake({
    mid: 0,
    offset,
    clock: () => timestampMs,
  }).generate();
  const newOne = new Sixtytwoflake({
    mid: 1,
    offset,
    clock: () => timestampMs,
  }).generate();
  const newMax = new Sixtytwoflake({
    mid: 1023,
    offset,
    clock: () => timestampMs,
  }).generate();
  assert.notEqual(newZero, newOne);
  assert.notEqual(newZero, validOne);
  assert.deepEqual(decodeIdentifier(newZero), {
    elapsedMs: timestampMs - offset,
    machineId: 0,
    sequence: 0,
  });
  assert.deepEqual(decodeIdentifier(newMax), {
    elapsedMs: timestampMs - offset,
    machineId: 1023,
    sequence: 0,
  });
  assert.notEqual(
    newMax,
    legacyIdentifier({ mid: 1023, offset, timestampMs, sequence: 0 }),
  );

  for (const invalidMid of [-1, 1024, 2047, 1.5]) {
    assert.throws(
      () => new Sixtytwoflake({ mid: invalidMid, offset }),
      IdentifierValidationError,
    );
  }
  assert.notEqual(validTwo, validOne);
});

test("published 1.0.1 sequence wrap duplicate is not emitted by 2.0", () => {
  const baseTimestamp = 2_000_000_000_000;
  const offset = 1_735_689_600_000;
  let clockCalls = 0;
  Date.now = () => {
    clockCalls++;
    return clockCalls < 4103 ? baseTimestamp : baseTimestamp + 1;
  };
  let legacyIds;
  try {
    const generator = new LegacySixtytwoflake({ mid: 1, offset });
    legacyIds = [];
    for (let index = 0; index < 4097; index++) {
      legacyIds.push(generator.generate());
    }
  } finally {
    Date.now = realDateNow;
  }
  assert.equal(new Set(legacyIds.slice(0, 4096)).size, 4096);
  assert.equal(legacyIds[4096], legacyIds[0]);
  assert.equal(clockCalls, 4103);

  const generator = new Sixtytwoflake({
    mid: 1,
    offset,
    clock: () => baseTimestamp,
  });
  const seen = new Set();
  for (let index = 0; index < 4096; index++) {
    seen.add(generator.generate());
  }
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  assert.equal(seen.size, 4096);
  assert.equal(seen.has(legacyIds[0]), true);
});

test("published 1.0.1 clock and range failures are rejected by 2.0", () => {
  const offset = 1_735_689_600_000;
  const timestampMs = 2_000_000_000_000;

  Date.now = () => timestampMs;
  let legacyFirst;
  let legacyBackward;
  try {
    const generator = new LegacySixtytwoflake({ mid: 1, offset });
    legacyFirst = generator.generate();
    Date.now = () => timestampMs - 5;
    legacyBackward = generator.generate();
  } finally {
    Date.now = realDateNow;
  }
  assert.ok(parseIdentifier(legacyBackward) < parseIdentifier(legacyFirst));

  let now = timestampMs;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset,
    clock: () => now,
  });
  const first = generator.generate();
  assert.equal(first, legacyFirst);
  now = timestampMs - 5;
  assert.throws(() => generator.generate(), ClockRegressionError);

  let legacyPreEpoch;
  try {
    withLegacyClock(offset - 1, () => {
      legacyPreEpoch = new LegacySixtytwoflake({ mid: 1, offset }).generate();
    });
  } catch (error) {
    legacyPreEpoch = error;
  }
  assert.equal(legacyPreEpoch instanceof TypeError, true);
  assert.throws(
    () =>
      new Sixtytwoflake({
        mid: 1,
        offset,
        clock: () => offset - 1,
      }).generate(),
    IdentifierValidationError,
  );

  const legacyOverflow = withLegacyClock(offset + MAX_ELAPSED_MS + 1, () =>
    new LegacySixtytwoflake({ mid: 1, offset }).generate(),
  );
  assert.equal(isValidIdentifier(legacyOverflow), false);
  assert.throws(
    () =>
      new Sixtytwoflake({
        mid: 1,
        offset,
        clock: () => offset + MAX_ELAPSED_MS + 1,
      }).generate(),
    IdentifierValidationError,
  );
});
