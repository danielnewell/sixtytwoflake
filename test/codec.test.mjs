import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE62_ALPHABET,
  IdentifierValidationError,
  MAX_IDENTIFIER_LENGTH,
  MAX_IDENTIFIER_VALUE,
  decodeBase62,
  decomposeIdentifierValue,
  encodeBase62,
  isValidIdentifier,
  parseIdentifier,
} from "sixtytwoflake";

test("base62 alphabet and small known values are compatible", () => {
  assert.equal(
    BASE62_ALPHABET,
    "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  );
  assert.equal(encodeBase62(0n), "0");
  assert.equal(encodeBase62(1n), "1");
  assert.equal(encodeBase62(35n), "z");
  assert.equal(encodeBase62(36n), "A");
  assert.equal(encodeBase62(61n), "Z");
  assert.equal(encodeBase62(62n), "10");
  assert.equal(encodeBase62(62n * 62n - 1n), "ZZ");
  assert.equal(encodeBase62(4096n), "144");
});

test("base62 round-trips exact numeric boundaries", () => {
  const values = [
    0n,
    1n,
    61n,
    62n,
    63n,
    3843n,
    3844n,
    4095n,
    4096n,
    (1n << 32n) - 1n,
    (1n << 63n) - 2n,
    MAX_IDENTIFIER_VALUE,
  ];
  for (const value of values) {
    const encoded = encodeBase62(value);
    assert.ok(encoded.length <= MAX_IDENTIFIER_LENGTH);
    assert.equal(decodeBase62(encoded), value);
    assert.equal(parseIdentifier(encoded), value);
  }
  assert.equal(encodeBase62(MAX_IDENTIFIER_VALUE), "aZl8N0y58M7");
  assert.equal(decodeBase62("aZl8N0y58M7"), MAX_IDENTIFIER_VALUE);
});

test("base62 decoding accepts known 1.0.1 identifiers", () => {
  const expectedValues = {
    144: 4096n,
    hCc8: 1n * (1n << 22n) + 4096n,
    "1jTogqA5Q1q": 264310400000n * (1n << 22n) + (7n << 12n),
    "1jTogqA5Q1r": 264310400000n * (1n << 22n) + (7n << 12n) + 1n,
    aZl8N0y58M7: MAX_IDENTIFIER_VALUE,
  };
  for (const [identifier, expected] of Object.entries(expectedValues)) {
    assert.equal(decodeBase62(identifier), expected);
    assert.equal(encodeBase62(expected), identifier);
    assert.equal(isValidIdentifier(identifier), true);
  }
});

test("base62 encoding rejects invalid values", () => {
  assert.throws(() => encodeBase62(-1n), IdentifierValidationError);
  assert.throws(
    () => encodeBase62(MAX_IDENTIFIER_VALUE + 1n),
    IdentifierValidationError,
  );
  assert.throws(() => encodeBase62(1), IdentifierValidationError);
  assert.throws(() => encodeBase62("1"), IdentifierValidationError);
});

test("canonical identifier decoding rejects malformed input", () => {
  const invalid = [
    "",
    "0x10",
    "01",
    "00",
    "00a",
    "-1",
    "+1",
    " 144",
    "144 ",
    "144\n",
    "abC!",
    "zzzzzzzzzzz",
    "aZl8N0y59Qc",
    "aZl8N0y58M70",
  ];
  for (const value of invalid) {
    assert.throws(
      () => decodeBase62(value),
      IdentifierValidationError,
      `expected rejection for ${JSON.stringify(value)}`,
    );
    assert.equal(isValidIdentifier(value), false);
  }
  assert.throws(() => decodeBase62(null), IdentifierValidationError);
  assert.throws(() => decodeBase62(144), IdentifierValidationError);
});

test("signature characters are case-sensitive", () => {
  assert.notEqual(decodeBase62("aZl8N0y58M7"), decodeBase62("azl8n0y58m7"));
  assert.equal(decodeBase62("A"), 36n);
  assert.equal(decodeBase62("a"), 10n);
});

test("identifier value decomposition rejects invalid numeric values", () => {
  assert.deepEqual(decomposeIdentifierValue(0n), {
    elapsedMs: 0,
    machineId: 0,
    sequence: 0,
  });
  assert.deepEqual(decomposeIdentifierValue(MAX_IDENTIFIER_VALUE), {
    elapsedMs: 2199023255551,
    machineId: 1023,
    sequence: 4095,
  });
  assert.throws(() => decomposeIdentifierValue(-1n), IdentifierValidationError);
  assert.throws(
    () => decomposeIdentifierValue(MAX_IDENTIFIER_VALUE + 1n),
    IdentifierValidationError,
  );
  assert.throws(() => decomposeIdentifierValue(1), IdentifierValidationError);
});
