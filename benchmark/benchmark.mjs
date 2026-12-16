import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import {
  MAX_IDENTIFIER_VALUE,
  SequenceExhaustedError,
  Sixtytwoflake,
  decodeBase62,
  decodeIdentifier,
  encodeBase62,
  encodeIdentifier,
} from "sixtytwoflake";
import {
  LegacySixtytwoflake,
  legacyEncodeIdentifier,
  legacyToBase62,
} from "./legacy-1.0.1.mjs";

const require = createRequire(import.meta.url);
const publishedLegacy = require("sixtytwoflake-legacy");
const PublishedLegacySixtytwoflake = publishedLegacy.Sixtytwoflake;
if (typeof PublishedLegacySixtytwoflake !== "function") {
  throw new Error(
    "Published sixtytwoflake@1.0.1 compatibility package not found",
  );
}
const realDateNow = Date.now;

const results = {
  measuredAt: new Date().toISOString(),
  nodeVersion: process.version,
  platform: process.platform,
  arch: process.arch,
  benchmarks: {},
  sequenceExhaustion: {},
  dependencies: {},
  notes: [],
};

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

function measure(name, iterations, fn, samples = 3) {
  // Warm up the code path before timing.
  fn(Math.min(iterations, 5000));
  const runs = [];
  let checksum = 0;
  for (let sample = 0; sample < samples; sample++) {
    const started = performance.now();
    const sampleChecksum = fn(iterations);
    const elapsedMs = performance.now() - started;
    checksum ^= Number(sampleChecksum) || 0;
    runs.push({
      iterations,
      elapsedMs,
      opsPerSec: iterations / (elapsedMs / 1000),
    });
  }
  const measuredMs = median(runs.map((run) => run.elapsedMs));
  const measuredOps = median(runs.map((run) => run.opsPerSec));
  results.benchmarks[name] = {
    iterations,
    samples,
    medianMs: Number(measuredMs.toFixed(3)),
    opsPerSec: Number(measuredOps.toFixed(2)),
    checksum,
  };
  console.log(
    `${name}: ${measuredOps.toFixed(0)} ops/sec (${measuredMs.toFixed(2)} ms for ${iterations})`,
  );
}

// Deterministic workload inputs.
const ENCODE_COUNT = 100_000;
const values = [];
const decimalStrings = [];
for (let index = 0; index < ENCODE_COUNT; index++) {
  const value =
    (BigInt(index + 1) * 1_000_003n * 982_451_653n + 12345n) &
    MAX_IDENTIFIER_VALUE;
  values.push(value);
  decimalStrings.push(value.toString());
}

const encodedIdentifiers = values.map((value) => encodeBase62(value));
const parts = Array.from({ length: ENCODE_COUNT }, (_, index) => ({
  elapsedMs: (index * 1_000_003) % 2_199_023_255_552,
  machineId: index % 1024,
  sequence: index % 4096,
}));

// Verify that the benchmark fixture matches known legacy output.
const fixture = new LegacySixtytwoflake({
  mid: 1,
  offset: 1_735_689_600_000,
  clock: () => 1_735_689_600_000,
});
if (fixture.generate() !== "144") {
  throw new Error("Legacy benchmark fixture does not match known 1.0.1 vector");
}

measure("encodeBase62_new", ENCODE_COUNT, (count) => {
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += encodeBase62(values[index % values.length]).length;
  }
  return checksum;
});

measure("encodeBase62_legacy_1_0_1", ENCODE_COUNT, (count) => {
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += legacyToBase62(
      decimalStrings[index % decimalStrings.length],
    ).length;
  }
  return checksum;
});

measure("decodeBase62_new", ENCODE_COUNT, (count) => {
  let checksum = 0n;
  for (let index = 0; index < count; index++) {
    checksum ^= decodeBase62(
      encodedIdentifiers[index % encodedIdentifiers.length],
    );
  }
  return Number(checksum & 0xffffn);
});

measure("decodeIdentifier_new", ENCODE_COUNT, (count) => {
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    const decoded = decodeIdentifier(
      encodedIdentifiers[index % encodedIdentifiers.length],
    );
    checksum += decoded.elapsedMs + decoded.machineId + decoded.sequence;
  }
  return checksum;
});

measure("singleGenerate_new", ENCODE_COUNT, (count) => {
  let now = 1_700_000_000_000;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: 0,
    clock: () => now++,
  });
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += generator.generate().length;
  }
  return checksum;
});

measure("singleGenerate_legacy_1_0_1_reference", ENCODE_COUNT, (count) => {
  let now = 1_700_000_000_000;
  const generator = new LegacySixtytwoflake({
    mid: 1,
    offset: 0,
    clock: () => now++,
  });
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += generator.generate().length;
  }
  return checksum;
});

measure("singleGenerate_legacy_1_0_1_published", 20_000, (count) => {
  let now = 1_700_000_000_000;
  Date.now = () => now++;
  try {
    const generator = new PublishedLegacySixtytwoflake({ mid: 1, offset: 0 });
    let checksum = 0;
    for (let index = 0; index < count; index++) {
      checksum += generator.generate().length;
    }
    return checksum;
  } finally {
    Date.now = realDateNow;
  }
});

measure("batchConstruction_new", ENCODE_COUNT, (count) => {
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += encodeIdentifier(parts[index % parts.length]).length;
  }
  return checksum;
});

measure("batchConstruction_legacy_1_0_1_reference", ENCODE_COUNT, (count) => {
  let checksum = 0;
  for (let index = 0; index < count; index++) {
    checksum += legacyEncodeIdentifier(parts[index % parts.length]).length;
  }
  return checksum;
});

// Sequence exhaustion behavior.
const exhaustionTimestamp = 2_000_000_000_000;
const exhaustionOffset = 1_735_689_600_000;

{
  let clockCalls = 0;
  const legacy = new LegacySixtytwoflake({
    mid: 1,
    offset: exhaustionOffset,
    clock: () => {
      clockCalls++;
      return clockCalls < 4103 ? exhaustionTimestamp : exhaustionTimestamp + 1;
    },
  });
  const seen = new Set();
  let duplicateAt = -1;
  const started = performance.now();
  for (let index = 0; index < 4097; index++) {
    const id = legacy.generate();
    if (seen.has(id)) {
      duplicateAt = index + 1;
      break;
    }
    seen.add(id);
  }
  results.sequenceExhaustion.legacy = {
    duplicateAt,
    uniqueCount: seen.size,
    clockCalls,
    elapsedMs: Number((performance.now() - started).toFixed(3)),
  };
}

{
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: exhaustionOffset,
    clock: () => exhaustionTimestamp,
  });
  const seen = new Set();
  for (let index = 0; index < 4096; index++) seen.add(generator.generate());
  const started = performance.now();
  let errorName = null;
  try {
    generator.generate();
  } catch (error) {
    errorName = error instanceof SequenceExhaustedError ? error.name : "other";
  }
  results.sequenceExhaustion.newSynchronous = {
    errorName,
    duplicate: false,
    uniqueCount: seen.size,
    throwElapsedMs: Number((performance.now() - started).toFixed(3)),
  };
}

{
  let now = exhaustionTimestamp;
  const generator = new Sixtytwoflake({
    mid: 1,
    offset: exhaustionOffset,
    clock: () => now,
  });
  const seen = new Set();
  for (let index = 0; index < 4096; index++) seen.add(generator.generate());
  const started = performance.now();
  const pending = generator.generateAsync();
  setTimeout(() => {
    now = exhaustionTimestamp + 1;
  }, 5);
  const next = await pending;
  results.sequenceExhaustion.newAsynchronous = {
    duplicate: seen.has(next),
    nextSequence: decodeIdentifier(next).sequence,
    waitedMs: Number((performance.now() - started).toFixed(3)),
  };
}

const packageJson = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);
results.dependencies = {
  newRuntimeDependencies: Object.keys(packageJson.dependencies ?? {}).length,
  legacyPublishedRuntimeDependencies: Object.keys({
    base62: "^2.0.2",
    "snowflake-id": "^1.1.0",
  }).length,
  legacyPublishedInstalledPackages: 5,
  newInstalledRuntimePackages: 0,
};

function measureRetainedHeap(buildItems) {
  if (typeof global.gc !== "function") {
    return null;
  }
  global.gc();
  const before = process.memoryUsage().heapUsed;
  const items = buildItems();
  global.gc();
  const after = process.memoryUsage().heapUsed;
  const bytes = after - before;
  return {
    itemCount: items.length,
    retainedBytesApprox: bytes,
    bytesPerItemApprox: Number((bytes / items.length).toFixed(2)),
    retainedLengthSum: items.reduce((sum, item) => sum + item.length, 0),
  };
}

results.memory = {
  newIdentifierStrings: measureRetainedHeap(() =>
    parts.slice(0, 50_000).map((item) => encodeIdentifier(item)),
  ),
  legacyReferenceIdentifierStrings: measureRetainedHeap(() =>
    parts.slice(0, 50_000).map((item) => legacyEncodeIdentifier(item)),
  ),
  note: "Approximate retained V8 heap after manual GC for 50,000 identifier strings; local measurement only.",
};

results.notes = [
  "Timings are local measurements and are not production sizing.",
  "The legacy reference preserves 1.0.1 bit, sequence and base62 behavior; it uses BigInt decimal conversion instead of the deprecated hex2dec helper.",
  "Published 1.0.1 stateful generation is measured directly from the pinned sixtytwoflake-legacy development package.",
  "The legacy reference is used for the base62 path, batch construction (1.0.1 had no deterministic API) and exhaustion behavior.",
  "Memory figures are approximate retained V8 heap after manual GC.",
  "Database-coordinated allocator throughput is outside this library benchmark.",
];

const outputUrl = new URL("./results.json", import.meta.url);
await writeFile(outputUrl, `${JSON.stringify(results, null, 2)}\n`);

console.log("\nSequence exhaustion:");
console.log(JSON.stringify(results.sequenceExhaustion, null, 2));
console.log(`\nDependencies: ${JSON.stringify(results.dependencies)}`);
console.log("Wrote benchmark/results.json");
