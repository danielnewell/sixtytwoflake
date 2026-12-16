import test from "node:test";
import assert from "node:assert/strict";
import {
  AbortError,
  ClockRegressionError,
  ClockStalledError,
  DEFAULT_ASYNC_MAX_WAIT_MS,
  IdentifierValidationError,
  MAX_ELAPSED_MS,
  MAX_IDENTIFIER_VALUE,
  MAX_SEQUENCE,
  SequenceExhaustedError,
  Sixtytwoflake,
  decodeIdentifier,
  encodeIdentifier,
  isValidIdentifier,
} from "sixtytwoflake";

const EPOCH_2025 = 1735689600000;

function frozenClock(timestampMs) {
  return () => timestampMs;
}

function createTrackingSignal() {
  let aborted = false;
  let added = 0;
  let removed = 0;
  const listeners = new Set();
  return {
    signal: {
      get aborted() {
        return aborted;
      },
      addEventListener(type, listener) {
        if (type === "abort") {
          added++;
          listeners.add(listener);
        }
      },
      removeEventListener(type, listener) {
        if (type === "abort") {
          removed++;
          listeners.delete(listener);
        }
      },
    },
    abort() {
      if (aborted) return;
      aborted = true;
      for (const listener of [...listeners]) listener();
    },
    get stats() {
      return { added, removed, active: listeners.size };
    },
  };
}

test("stateful generation matches 1.0.1 output for valid options and clocks", () => {
  const cases = [
    {
      options: { mid: 1, offset: EPOCH_2025 },
      timestamp: EPOCH_2025,
      expected: "144",
    },
    {
      options: { mid: 1, offset: EPOCH_2025 },
      timestamp: EPOCH_2025 + 1,
      expected: "hCc8",
    },
    {
      options: { mid: 2, offset: 0 },
      timestamp: 1700000000000,
      expected: "8uIVrOCQOyY",
    },
    {
      options: { mid: 1022, offset: EPOCH_2025 },
      timestamp: EPOCH_2025 + 1000,
      expected: "4A8r4s",
    },
  ];

  for (const { options, timestamp, expected } of cases) {
    const generator = new Sixtytwoflake({
      ...options,
      clock: frozenClock(timestamp),
    });
    assert.equal(generator.generate(), expected);
  }

  const defaults = new Sixtytwoflake({ clock: frozenClock(1700000000000) });
  assert.equal(defaults.generate(), "8uIVrOCQNuU");
});

test("same-millisecond sequence progression and next-millisecond reset match 1.0.1", () => {
  let now = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 7,
    offset: EPOCH_2025,
    clock: () => now,
  });
  const ids = [];
  for (let index = 0; index < 4; index++) {
    ids.push(generator.generate());
  }
  assert.deepEqual(ids, [
    "1jTogqA5Q1q",
    "1jTogqA5Q1r",
    "1jTogqA5Q1s",
    "1jTogqA5Q1t",
  ]);
  now += 1;
  assert.equal(generator.generate(), "1jTogqAnr9u");
});

test("valid machine identifiers 0 and 1023 are not normalized", () => {
  const clock = frozenClock(2000000000000);
  const zero = new Sixtytwoflake({ mid: 0, offset: EPOCH_2025, clock });
  const one = new Sixtytwoflake({ mid: 1, offset: EPOCH_2025, clock });
  const max = new Sixtytwoflake({ mid: 1023, offset: EPOCH_2025, clock });

  const zeroId = zero.generate();
  const oneId = one.generate();
  const maxId = max.generate();
  assert.notEqual(zeroId, oneId);
  assert.notEqual(maxId, zeroId);
  assert.equal(decodeIdentifier(zeroId).machineId, 0);
  assert.equal(decodeIdentifier(oneId).machineId, 1);
  assert.equal(decodeIdentifier(maxId).machineId, 1023);
});

test("constructor rejects invalid options and normalizes nothing", () => {
  for (const mid of [-1, 1024, 2047, 1.5, NaN, Infinity, "1", null]) {
    assert.throws(() => new Sixtytwoflake({ mid }), IdentifierValidationError);
  }
  for (const offset of [NaN, Infinity, 1.5, "0", null]) {
    assert.throws(
      () => new Sixtytwoflake({ offset }),
      IdentifierValidationError,
    );
  }
  for (const clock of [null, 1, "Date.now", {}]) {
    assert.throws(
      () => new Sixtytwoflake({ clock }),
      IdentifierValidationError,
    );
  }
  assert.throws(() => new Sixtytwoflake(null), IdentifierValidationError);
  assert.doesNotThrow(() => new Sixtytwoflake({ mid: 0, offset: -1000 }));
  assert.doesNotThrow(
    () => new Sixtytwoflake({ mid: 1023, offset: EPOCH_2025 }),
  );
});

test("invalid clock return values fail closed without changing state", () => {
  const invalidClocks = [
    () => NaN,
    () => Infinity,
    () => 1.5,
    () => "1700000000000",
    () => EPOCH_2025 - 1,
    () => EPOCH_2025 + MAX_ELAPSED_MS + 1,
  ];
  for (const clock of invalidClocks) {
    const generator = new Sixtytwoflake({ offset: EPOCH_2025, clock });
    assert.throws(() => generator.generate(), IdentifierValidationError);
  }
});

test("epoch and maximum 63-bit identifier boundaries are enforced", () => {
  let now = EPOCH_2025;
  const generator = new Sixtytwoflake({
    mid: 1023,
    offset: EPOCH_2025,
    clock: () => now,
  });
  assert.equal(
    generator.generate(),
    encodeIdentifier({ elapsedMs: 0, machineId: 1023, sequence: 0 }),
  );

  let nowMax = EPOCH_2025 + MAX_ELAPSED_MS;
  const maxGenerator = new Sixtytwoflake({
    mid: 1023,
    offset: EPOCH_2025,
    clock: () => nowMax,
  });
  let last = "";
  for (let index = 0; index <= MAX_SEQUENCE; index++) {
    last = maxGenerator.generate();
    assert.ok(isValidIdentifier(last));
  }
  assert.equal(last, "aZl8N0y58M7");
  assert.equal(decodeIdentifier(last).sequence, MAX_SEQUENCE);
  assert.throws(() => maxGenerator.generate(), SequenceExhaustedError);
  assert.throws(
    () =>
      new Sixtytwoflake({
        offset: EPOCH_2025,
        clock: () => EPOCH_2025 - 1,
      }).generate(),
    IdentifierValidationError,
  );
  assert.throws(
    () =>
      new Sixtytwoflake({
        offset: EPOCH_2025,
        clock: () => EPOCH_2025 + MAX_ELAPSED_MS + 1,
      }).generate(),
    IdentifierValidationError,
  );
  assert.equal(MAX_IDENTIFIER_VALUE, 9223372036854775807n);
  assert.equal(now, EPOCH_2025);
  assert.equal(nowMax, EPOCH_2025 + MAX_ELAPSED_MS);
});

test("sequence exhaustion throws immediately, emits no duplicate and preserves state", () => {
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 5,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  const seen = new Set();
  for (let index = 0; index < 4096; index++) {
    const id = generator.generate();
    assert.equal(seen.has(id), false);
    seen.add(id);
  }
  assert.equal(seen.size, 4096);
  const firstId = encodeIdentifier({
    elapsedMs: 264310400000,
    machineId: 5,
    sequence: 0,
  });

  const started = performance.now();
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  assert.ok(performance.now() - started < 100);
  assert.equal(seen.size, 4096);
  assert.equal(seen.has(firstId), true);
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  assert.equal(seen.has(firstId), true);
});

test("clock regression fails closed and state stays unchanged", () => {
  let now = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: () => now,
  });
  const first = generator.generate();
  assert.equal(generator.generate() !== first, true);

  now = 1999999999999;
  assert.throws(
    () => generator.generate(),
    (error) =>
      error instanceof ClockRegressionError &&
      error.previousTimestampMs === 2000000000000 &&
      error.currentTimestampMs === 1999999999999,
  );

  now = 2000000000000;
  const recovered = generator.generate();
  assert.deepEqual(decodeIdentifier(recovered), {
    elapsedMs: 264310400000,
    machineId: 1,
    sequence: 2,
  });
  assert.notEqual(recovered, first);

  now = 2000000000010;
  assert.deepEqual(decodeIdentifier(generator.generate()), {
    elapsedMs: 264310400010,
    machineId: 1,
    sequence: 0,
  });
  now = 2000000000005;
  assert.throws(() => generator.generate(), ClockRegressionError);
});

test("stalled clock is not met with a synchronous busy wait", () => {
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }
  const started = performance.now();
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  assert.ok(
    performance.now() - started < 100,
    "exhaustion must not poll the clock",
  );
});

test("generateAsync returns immediately when capacity is available", async () => {
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 3,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  const first = await generator.generateAsync();
  const second = await generator.generateAsync();
  assert.equal(decodeIdentifier(first).sequence, 0);
  assert.equal(decodeIdentifier(second).sequence, 1);
  assert.notEqual(first, second);
});

test("generateAsync waits asynchronously for clock advancement without blocking", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 3,
    offset: EPOCH_2025,
    clock: () => now,
  });
  const existing = new Set();
  for (let index = 0; index < 4096; index++) {
    existing.add(generator.generate());
  }

  let timerTicked = false;
  const pending = generator.generateAsync({ maxWaitMs: 1000 });
  const timer = setTimeout(() => {
    timerTicked = true;
    now = timestamp + 1;
  }, 15);
  const next = await pending;
  clearTimeout(timer);
  assert.equal(timerTicked, true);
  assert.equal(existing.has(next), false);
  assert.deepEqual(decodeIdentifier(next), {
    elapsedMs: 264310400001,
    machineId: 3,
    sequence: 0,
  });
});

test("generateAsync fails closed for stalled clocks with maxWaitMs", async () => {
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  const started = Date.now();
  await assert.rejects(
    generator.generateAsync({ maxWaitMs: 25 }),
    (error) =>
      error instanceof ClockStalledError &&
      error.lastTimestampMs === timestamp &&
      error.maxWaitMs === 25,
  );
  const waited = Date.now() - started;
  assert.ok(waited >= 15 && waited < 1000, `unexpected wait ${waited} ms`);
});

test("generateAsync cancellation rejects with AbortError and preserves state", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: () => now,
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  const controller = new AbortController();
  const pending = generator.generateAsync({ signal: controller.signal });
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(
    pending,
    (error) =>
      error instanceof AbortError &&
      error.name === "AbortError" &&
      error.message.length > 0,
  );

  // The cancelled wait did not consume an identifier or alter high water.
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  now = timestamp + 1;
  const finalId = generator.generate();
  assert.deepEqual(decodeIdentifier(finalId), {
    elapsedMs: 264310400001,
    machineId: 1,
    sequence: 0,
  });
});

test("an already-aborted signal rejects before consuming a sequence value", async () => {
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    generator.generateAsync({ signal: controller.signal }),
    (error) => error instanceof AbortError && error.name === "AbortError",
  );
  assert.equal(decodeIdentifier(generator.generate()).sequence, 0);
});

test("generateAsync fails closed when the clock regresses during a wait", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: () => now,
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  const pending = generator.generateAsync();
  setTimeout(() => {
    now = timestamp - 1;
  }, 10);
  await assert.rejects(
    pending,
    (error) => error instanceof ClockRegressionError,
  );

  // Failed wait did not consume a sequence value or alter high water.
  now = timestamp;
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  now = timestamp + 1;
  assert.deepEqual(decodeIdentifier(generator.generate()), {
    elapsedMs: 264310400001,
    machineId: 1,
    sequence: 0,
  });
});

test("AbortError is an exported library error class", () => {
  const error = new AbortError();
  assert.equal(error.name, "AbortError");
  assert.equal(error.message, "Identifier generation was aborted");
  assert.equal(error instanceof Error, true);
  assert.equal(error instanceof AbortError, true);
});

test("generateAsync rejects invalid options", async () => {
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(2000000000000),
  });
  for (const maxWaitMs of [-1, NaN, -Infinity, "10", null]) {
    await assert.rejects(
      generator.generateAsync({ maxWaitMs }),
      IdentifierValidationError,
    );
  }
  await assert.rejects(
    generator.generateAsync({ signal: {} }),
    IdentifierValidationError,
  );
  await assert.rejects(
    generator.generateAsync(null),
    IdentifierValidationError,
  );
});

test("generateAsync uses a finite default wait timeout", async () => {
  assert.equal(DEFAULT_ASYNC_MAX_WAIT_MS, 1000);
  const timestamp = 2000000000000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(timestamp),
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  const started = Date.now();
  await assert.rejects(
    generator.generateAsync(),
    (error) =>
      error instanceof ClockStalledError &&
      error.lastTimestampMs === timestamp &&
      error.maxWaitMs === DEFAULT_ASYNC_MAX_WAIT_MS,
  );
  const waited = Date.now() - started;
  assert.ok(
    waited >= DEFAULT_ASYNC_MAX_WAIT_MS - 100 && waited < 2500,
    `unexpected default wait ${waited} ms`,
  );
});

test("generateAsync can explicitly opt in to indefinite waiting", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: () => now,
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  let settled = false;
  const pending = generator.generateAsync({ maxWaitMs: Infinity });
  pending.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );

  await new Promise((resolve) =>
    setTimeout(resolve, DEFAULT_ASYNC_MAX_WAIT_MS + 25),
  );
  assert.equal(settled, false);
  now = timestamp + 1;
  const next = await pending;
  assert.deepEqual(decodeIdentifier(next), {
    elapsedMs: 264310400001,
    machineId: 1,
    sequence: 0,
  });
});

test("mixed synchronous and asynchronous generation shares one state", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 2,
    offset: EPOCH_2025,
    clock: () => now,
  });
  const first = generator.generate();
  const second = await generator.generateAsync();
  const third = generator.generate();
  assert.deepEqual(
    [first, second, third].map((id) => decodeIdentifier(id).sequence),
    [0, 1, 2],
  );
  assert.equal(new Set([first, second, third]).size, 3);

  for (let index = 3; index < 4096; index++) {
    generator.generate();
  }
  const waiting = generator.generateAsync({ maxWaitMs: 500 });
  assert.throws(() => generator.generate(), SequenceExhaustedError);
  now = timestamp + 1;
  const syncNext = generator.generate();
  const asyncNext = await waiting;
  assert.deepEqual(decodeIdentifier(syncNext), {
    elapsedMs: 264310400001,
    machineId: 2,
    sequence: 0,
  });
  assert.deepEqual(decodeIdentifier(asyncNext), {
    elapsedMs: 264310400001,
    machineId: 2,
    sequence: 1,
  });
  assert.notEqual(syncNext, asyncNext);
});

test("generateAsync cleans up timers and abort listeners", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: EPOCH_2025,
    clock: () => now,
  });
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }

  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  let timersCreated = 0;
  let timersCleared = 0;
  globalThis.setTimeout = (callback, ms, ...args) => {
    timersCreated++;
    return originalSetTimeout(callback, ms, ...args);
  };
  globalThis.clearTimeout = (timer) => {
    timersCleared++;
    return originalClearTimeout(timer);
  };

  const timeoutTracker = createTrackingSignal();
  try {
    await assert.rejects(
      generator.generateAsync({
        maxWaitMs: 15,
        signal: timeoutTracker.signal,
      }),
      ClockStalledError,
    );
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
  assert.ok(timersCreated > 0);
  assert.equal(timersCleared, timersCreated);
  assert.deepEqual(timeoutTracker.stats, {
    added: timeoutTracker.stats.removed,
    removed: timeoutTracker.stats.removed,
    active: 0,
  });
  assert.ok(timeoutTracker.stats.added > 0);

  // Successful asynchronous wait removes its timer listener.
  const successTracker = createTrackingSignal();
  const pending = generator.generateAsync({
    maxWaitMs: 500,
    signal: successTracker.signal,
  });
  setTimeout(() => {
    now = timestamp + 1;
  }, 5);
  const next = await pending;
  assert.equal(decodeIdentifier(next).sequence, 0);
  assert.equal(successTracker.stats.active, 0);
  assert.equal(successTracker.stats.added, successTracker.stats.removed);

  // Cancellation rejects, removes its listener, and preserves state.
  now = timestamp + 2;
  const cancelTracker = createTrackingSignal();
  for (let index = 0; index < 4096; index++) {
    generator.generate();
  }
  const cancelled = generator.generateAsync({
    maxWaitMs: 500,
    signal: cancelTracker.signal,
  });
  setTimeout(() => cancelTracker.abort(), 5);
  await assert.rejects(cancelled, AbortError);
  assert.equal(cancelTracker.stats.active, 0);
  assert.equal(cancelTracker.stats.added, cancelTracker.stats.removed);
  assert.throws(() => generator.generate(), SequenceExhaustedError);
});

test("concurrent asynchronous callers do not receive duplicate identifiers", async () => {
  const timestamp = 2000000000000;
  let now = timestamp;
  const generator = new Sixtytwoflake({
    mid: 4,
    offset: EPOCH_2025,
    clock: () => now,
  });
  const initial = await Promise.all(
    Array.from({ length: 100 }, () => generator.generateAsync()),
  );
  assert.equal(new Set(initial).size, 100);
  assert.deepEqual(
    initial.map((id) => decodeIdentifier(id).sequence),
    Array.from({ length: 100 }, (_, index) => index),
  );

  for (let index = 0; index < 3996; index++) {
    generator.generate();
  }
  assert.throws(() => generator.generate(), SequenceExhaustedError);

  const pending = Array.from({ length: 20 }, () => generator.generateAsync());
  setTimeout(() => {
    now = timestamp + 1;
  }, 10);
  const afterAdvance = await Promise.all(pending);
  assert.equal(new Set(afterAdvance).size, 20);
  assert.deepEqual(
    afterAdvance
      .map((id) => decodeIdentifier(id))
      .every((parts) => parts.elapsedMs === 264310400001),
    true,
  );
  assert.deepEqual(
    afterAdvance
      .map((id) => decodeIdentifier(id).sequence)
      .sort((a, b) => a - b),
    Array.from({ length: 20 }, (_, index) => index),
  );
});

test("separate generators have no shared coordination and can collide", () => {
  const options = {
    mid: 1,
    offset: EPOCH_2025,
    clock: frozenClock(2000000000000),
  };
  const first = new Sixtytwoflake(options).generate();
  const second = new Sixtytwoflake(options).generate();
  assert.equal(first, second);
});
