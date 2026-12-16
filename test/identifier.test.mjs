import test from "node:test";
import assert from "node:assert/strict";
import {
  ClockRegressionError,
  IdentifierValidationError,
  MAX_ELAPSED_MS,
  MAX_IDENTIFIER_LENGTH,
  MAX_IDENTIFIER_VALUE,
  MAX_MACHINE_ID,
  MAX_SEQUENCE,
  MACHINE_ID_BITS,
  SEQUENCE_BITS,
  TIMESTAMP_BITS,
  TIMESTAMP_SHIFT,
  composeIdentifier,
  decodeIdentifier,
  decomposeIdentifier,
  elapsedMsToTimestamp,
  encodeIdentifier,
  timestampToElapsedMs,
  validateElapsedMs,
  validateMachineId,
  validateOffsetMs,
  validateSequence,
  validateTimestampMs,
} from "sixtytwoflake";

const EPOCH_2025 = 1735689600000;

test("bit layout constants match the Snowflake representation", () => {
  assert.equal(TIMESTAMP_BITS, 41);
  assert.equal(MACHINE_ID_BITS, 10);
  assert.equal(SEQUENCE_BITS, 12);
  assert.equal(TIMESTAMP_SHIFT, 22);
  assert.equal(MAX_ELAPSED_MS, 2 ** 41 - 1);
  assert.equal(MAX_MACHINE_ID, 1023);
  assert.equal(MAX_SEQUENCE, 4095);
  assert.equal(MAX_IDENTIFIER_VALUE, 2n ** 63n - 1n);
  assert.equal(MAX_IDENTIFIER_LENGTH, 11);
});

test("deterministic construction matches the exact bit layout", () => {
  const components = { elapsedMs: 123456789, machineId: 321, sequence: 4095 };
  const expected =
    (BigInt(components.elapsedMs) << 22n) |
    (BigInt(components.machineId) << 12n) |
    BigInt(components.sequence);
  assert.equal(composeIdentifier(components), expected);
  assert.equal(
    decodeIdentifier(encodeIdentifier(components)).elapsedMs,
    components.elapsedMs,
  );
  assert.equal(
    decodeIdentifier(encodeIdentifier(components)).machineId,
    components.machineId,
  );
  assert.equal(
    decodeIdentifier(encodeIdentifier(components)).sequence,
    components.sequence,
  );
  assert.deepEqual(decodeIdentifier(encodeIdentifier(components)), components);
  assert.equal(encodeIdentifier(components), encodeIdentifier(components));
});

test("deterministic components use boundaries and reject every invalid field", () => {
  assert.equal(
    encodeIdentifier({ elapsedMs: 0, machineId: 0, sequence: 0 }),
    "0",
  );
  assert.equal(
    encodeIdentifier({ elapsedMs: 0, machineId: 1, sequence: 0 }),
    "144",
  );
  assert.equal(
    encodeIdentifier({
      elapsedMs: MAX_ELAPSED_MS,
      machineId: MAX_MACHINE_ID,
      sequence: MAX_SEQUENCE,
    }),
    "aZl8N0y58M7",
  );

  const elapsedLimits = [0, 1, 2 ** 40, MAX_ELAPSED_MS];
  const machineLimits = [0, 1, 1022, 1023];
  const sequenceLimits = [0, 1, 4094, 4095];
  for (const elapsedMs of elapsedLimits) {
    for (const machineId of machineLimits) {
      for (const sequence of sequenceLimits) {
        const encoded = encodeIdentifier({ elapsedMs, machineId, sequence });
        assert.ok(encoded.length <= MAX_IDENTIFIER_LENGTH);
        assert.deepEqual(decodeIdentifier(encoded), {
          elapsedMs,
          machineId,
          sequence,
        });
      }
    }
  }

  for (const elapsedMs of [-1, MAX_ELAPSED_MS + 1, 1.5, NaN, Infinity, "0"]) {
    assert.throws(
      () => encodeIdentifier({ elapsedMs, machineId: 1, sequence: 0 }),
      IdentifierValidationError,
    );
    assert.throws(
      () => validateElapsedMs(elapsedMs),
      IdentifierValidationError,
    );
  }
  for (const machineId of [-1, 1024, 1.5, NaN, Infinity, "1", null]) {
    assert.throws(
      () => encodeIdentifier({ elapsedMs: 0, machineId, sequence: 0 }),
      IdentifierValidationError,
    );
    assert.throws(
      () => validateMachineId(machineId),
      IdentifierValidationError,
    );
  }
  for (const sequence of [-1, 4096, 1.5, NaN, Infinity, "0"]) {
    assert.throws(
      () => encodeIdentifier({ elapsedMs: 0, machineId: 1, sequence }),
      IdentifierValidationError,
    );
    assert.throws(() => validateSequence(sequence), IdentifierValidationError);
  }
  assert.throws(() => encodeIdentifier(null), IdentifierValidationError);
  assert.throws(() => encodeIdentifier(undefined), IdentifierValidationError);
});

test("machine identifiers are used exactly and are never normalized", () => {
  const parts = (machineId) =>
    encodeIdentifier({ elapsedMs: 1000, machineId, sequence: 0 });
  assert.notEqual(parts(0), parts(1));
  assert.notEqual(parts(1023), parts(0));
  assert.notEqual(parts(1023), parts(1));
  assert.deepEqual(decodeIdentifier(parts(0)), {
    elapsedMs: 1000,
    machineId: 0,
    sequence: 0,
  });
  assert.deepEqual(decodeIdentifier(parts(1023)), {
    elapsedMs: 1000,
    machineId: 1023,
    sequence: 0,
  });
  for (const invalid of [1024, 2047, -1, 1.5]) {
    assert.throws(() => parts(invalid), IdentifierValidationError);
  }
});

test("valid identifiers from 1.0.1 decode and re-encode identically", () => {
  const vectors = [
    { id: "144", elapsedMs: 0, machineId: 1, sequence: 0 },
    { id: "hCc8", elapsedMs: 1, machineId: 1, sequence: 0 },
    { id: "8uIVrOCQOyY", elapsedMs: 1700000000000, machineId: 2, sequence: 0 },
    { id: "8uIVrOCQNuU", elapsedMs: 1700000000000, machineId: 1, sequence: 0 },
    { id: "4A8r4s", elapsedMs: 1000, machineId: 1022, sequence: 0 },
  ];
  for (const vector of vectors) {
    const { id, ...components } = vector;
    assert.deepEqual(decodeIdentifier(id), components);
    assert.equal(encodeIdentifier(components), id);
  }

  const sequenceVectors = [
    "1jTogqA5Q1q",
    "1jTogqA5Q1r",
    "1jTogqA5Q1s",
    "1jTogqA5Q1t",
  ];
  sequenceVectors.forEach((id, sequence) => {
    assert.deepEqual(decodeIdentifier(id), {
      elapsedMs: 264310400000,
      machineId: 7,
      sequence,
    });
    assert.equal(
      encodeIdentifier({ elapsedMs: 264310400000, machineId: 7, sequence }),
      id,
    );
  });
  assert.deepEqual(decodeIdentifier("1jTogqAnr9u"), {
    elapsedMs: 264310400001,
    machineId: 7,
    sequence: 0,
  });
});

test("decomposeIdentifier is an alias of decodeIdentifier", () => {
  assert.equal(decomposeIdentifier, decodeIdentifier);
  assert.deepEqual(decomposeIdentifier("hCc8"), {
    elapsedMs: 1,
    machineId: 1,
    sequence: 0,
  });
});

test("timestamp and epoch boundaries are validated explicitly", () => {
  assert.equal(timestampToElapsedMs(EPOCH_2025, EPOCH_2025), 0);
  assert.equal(
    timestampToElapsedMs(EPOCH_2025 + MAX_ELAPSED_MS, EPOCH_2025),
    MAX_ELAPSED_MS,
  );
  assert.equal(elapsedMsToTimestamp(0, EPOCH_2025), EPOCH_2025);
  assert.equal(
    elapsedMsToTimestamp(MAX_ELAPSED_MS, EPOCH_2025),
    EPOCH_2025 + MAX_ELAPSED_MS,
  );
  assert.equal(timestampToElapsedMs(-1000, -2000), 1000);

  for (const timestamp of [EPOCH_2025 - 1, EPOCH_2025 + MAX_ELAPSED_MS + 1]) {
    assert.throws(
      () => timestampToElapsedMs(timestamp, EPOCH_2025),
      IdentifierValidationError,
    );
    assert.throws(
      () => validateTimestampMs(timestamp, EPOCH_2025),
      IdentifierValidationError,
    );
  }
  for (const timestamp of [NaN, Infinity, 1.5, "1735689600000"]) {
    assert.throws(
      () => timestampToElapsedMs(timestamp, 0),
      IdentifierValidationError,
    );
    assert.throws(
      () => validateTimestampMs(timestamp, 0),
      IdentifierValidationError,
    );
  }
  for (const offset of [NaN, Infinity, 1.5, "0"]) {
    assert.throws(() => validateOffsetMs(offset), IdentifierValidationError);
    assert.throws(
      () => timestampToElapsedMs(EPOCH_2025, offset),
      IdentifierValidationError,
    );
  }
  assert.throws(
    () => elapsedMsToTimestamp(1, Number.MAX_SAFE_INTEGER),
    IdentifierValidationError,
  );
});

test("pure construction does not depend on a clock or system state", () => {
  const realNow = Date.now;
  Date.now = () => {
    throw new Error("clock must not be read by deterministic construction");
  };
  try {
    const id = encodeIdentifier({ elapsedMs: 42, machineId: 9, sequence: 7 });
    assert.deepEqual(decodeIdentifier(id), {
      elapsedMs: 42,
      machineId: 9,
      sequence: 7,
    });
    assert.equal(
      composeIdentifier({ elapsedMs: 42, machineId: 9, sequence: 7 }),
      composeIdentifier({ elapsedMs: 42, machineId: 9, sequence: 7 }),
    );
  } finally {
    Date.now = realNow;
  }
});

test("error classes expose expected names and fields", () => {
  try {
    encodeIdentifier({ elapsedMs: -1, machineId: 1, sequence: 0 });
    assert.fail("expected validation error");
  } catch (error) {
    assert.equal(error.name, "IdentifierValidationError");
    assert.equal(error instanceof Error, true);
    assert.equal(error instanceof IdentifierValidationError, true);
  }
  const regression = new ClockRegressionError(10, 9);
  assert.equal(regression.name, "ClockRegressionError");
  assert.equal(regression.previousTimestampMs, 10);
  assert.equal(regression.currentTimestampMs, 9);
});
