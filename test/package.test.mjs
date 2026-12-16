import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import {
  Sixtytwoflake as EsmSixtytwoflake,
  decodeIdentifier as esmDecodeIdentifier,
  encodeIdentifier as esmEncodeIdentifier,
} from "sixtytwoflake";

const require = createRequire(import.meta.url);

test("ESM and CommonJS package exports provide equivalent APIs", async () => {
  assert.match(import.meta.resolve("sixtytwoflake"), /dist\/esm\/index\.js$/);
  assert.match(require.resolve("sixtytwoflake"), /dist\/index\.js$/);

  const cjs = require("sixtytwoflake");
  const esm = await import("sixtytwoflake");
  assert.equal(typeof cjs.Sixtytwoflake, "function");
  assert.equal(typeof esm.Sixtytwoflake, "function");

  const parts = { elapsedMs: 264310400000, machineId: 7, sequence: 3 };
  assert.equal(cjs.encodeIdentifier(parts), esmEncodeIdentifier(parts));
  assert.deepEqual(
    cjs.decodeIdentifier("1jTogqA5Q1t"),
    esmDecodeIdentifier("1jTogqA5Q1t"),
  );

  let now = 1735689600000;
  const cjsGenerator = new cjs.Sixtytwoflake({
    mid: 2,
    offset: 1735689600000,
    clock: () => now,
  });
  const esmGenerator = new EsmSixtytwoflake({
    mid: 2,
    offset: 1735689600000,
    clock: () => now,
  });
  assert.equal(cjsGenerator.generate(), esmGenerator.generate());
  now += 1;
  assert.equal(cjsGenerator.generate(), esmGenerator.generate());
});

test("package metadata declares dual module exports and no runtime dependencies", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(packageJson.name, "sixtytwoflake");
  assert.equal(packageJson.version, "2.0.0-rc.0");
  assert.equal(packageJson.license, "MPL-2.0");
  assert.equal(packageJson.dependencies, undefined);
  assert.equal(packageJson.main, "./dist/index.js");
  assert.equal(packageJson.module, "./dist/esm/index.js");
  assert.equal(packageJson.types, "./dist/index.d.ts");
  assert.deepEqual(packageJson.exports["."].import, {
    types: "./dist/esm/index.d.ts",
    default: "./dist/esm/index.js",
  });
  assert.deepEqual(packageJson.exports["."].require, {
    types: "./dist/index.d.ts",
    default: "./dist/index.js",
  });
  assert.deepEqual(packageJson.files, [
    "dist",
    "README.md",
    "CHANGELOG.md",
    "LICENSE",
    "docs/API.md",
    "docs/COMPATIBILITY.md",
  ]);

  const esmManifest = JSON.parse(
    await readFile(
      new URL("../dist/esm/package.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(esmManifest, { type: "module" });
});
