import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tempRoot = mkdtempSync(join(tmpdir(), "sixtytwoflake-package-"));

function run(command, args, cwd = root) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
}

try {
  const packOutput = run("npm", [
    "pack",
    "--ignore-scripts",
    "--json",
    "--pack-destination",
    tempRoot,
  ]);
  const packed = JSON.parse(packOutput);
  const files = packed[0].files.map((file) => file.path).sort();
  const required = [
    "CHANGELOG.md",
    "LICENSE",
    "README.md",
    "dist/index.js",
    "dist/index.d.ts",
    "dist/esm/index.js",
    "dist/esm/index.d.ts",
    "dist/esm/package.json",
    "docs/API.md",
    "docs/COMPATIBILITY.md",
    "package.json",
  ];
  for (const path of required) {
    if (!files.includes(path)) {
      throw new Error(`Missing required packed file: ${path}`);
    }
  }
  const forbidden = files.filter(
    (path) =>
      path.startsWith("src/") ||
      path.startsWith("test/") ||
      path.startsWith("scripts/") ||
      path.startsWith("benchmark/") ||
      path.startsWith("node_modules/") ||
      path === "package-lock.json" ||
      path === "docs/RELEASE_CANDIDATE.md" ||
      path.endsWith(".tgz"),
  );
  if (forbidden.length > 0) {
    throw new Error(`Unexpected packed files: ${forbidden.join(", ")}`);
  }

  const tarballPath = join(tempRoot, packed[0].filename);
  const packedManifest = JSON.parse(
    execFileSync("tar", ["-xOf", tarballPath, "package/package.json"], {
      encoding: "utf8",
    }),
  );
  if (packedManifest.dependencies !== undefined) {
    throw new Error("Packed manifest must not contain runtime dependencies");
  }

  const consumerDir = join(tempRoot, "consumer");
  mkdirSync(consumerDir, { recursive: true });
  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify(
      { name: "consumer", private: true, type: "module" },
      null,
      2,
    ),
  );
  run(
    "npm",
    ["install", "--ignore-scripts", "--no-audit", "--no-fund", tarballPath],
    consumerDir,
  );

  writeFileSync(
    join(consumerDir, "consume.mjs"),
    `import { AbortError, DEFAULT_ASYNC_MAX_WAIT_MS, Sixtytwoflake, decodeIdentifier, encodeIdentifier } from "sixtytwoflake";
const id = encodeIdentifier({ elapsedMs: 0, machineId: 1, sequence: 0 });
if (id !== "144") throw new Error("Unexpected ESM encoding: " + id);
if (decodeIdentifier(id).machineId !== 1) throw new Error("Unexpected ESM decoding");
if (DEFAULT_ASYNC_MAX_WAIT_MS !== 1000) throw new Error("Unexpected ESM default timeout");
if (new AbortError().name !== "AbortError") throw new Error("Unexpected ESM AbortError");
let now = 1735689600000;
const generator = new Sixtytwoflake({ mid: 1, offset: now, clock: () => now });
if (generator.generate() !== "144") throw new Error("Unexpected ESM generation");
if ((await generator.generateAsync()) === "144") throw new Error("Unexpected ESM async result");
console.log("ESM consumption OK");
`,
  );
  writeFileSync(
    join(consumerDir, "consume.cjs"),
    `const { AbortError, DEFAULT_ASYNC_MAX_WAIT_MS, Sixtytwoflake, decodeIdentifier, encodeIdentifier } = require("sixtytwoflake");
const id = encodeIdentifier({ elapsedMs: 0, machineId: 1, sequence: 0 });
if (id !== "144") throw new Error("Unexpected CJS encoding: " + id);
if (decodeIdentifier(id).machineId !== 1) throw new Error("Unexpected CJS decoding");
if (DEFAULT_ASYNC_MAX_WAIT_MS !== 1000) throw new Error("Unexpected CJS default timeout");
if (new AbortError().name !== "AbortError") throw new Error("Unexpected CJS AbortError");
let now = 1735689600000;
const generator = new Sixtytwoflake({ mid: 1, offset: now, clock: () => now });
if (generator.generate() !== "144") throw new Error("Unexpected CJS generation");
console.log("CJS consumption OK");
`,
  );
  process.stdout.write(run(process.execPath, ["consume.mjs"], consumerDir));
  process.stdout.write(run(process.execPath, ["consume.cjs"], consumerDir));

  // Type-consumer check using the local TypeScript compiler.
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
  writeFileSync(
    join(consumerDir, "consume.mts"),
    `import { AbortError, DEFAULT_ASYNC_MAX_WAIT_MS, Sixtytwoflake, encodeIdentifier, decodeIdentifier, type GenerateAsyncOptions, type IdentifierComponents } from "sixtytwoflake";
const parts: IdentifierComponents = { elapsedMs: 0, machineId: 1, sequence: 0 };
const id: string = encodeIdentifier(parts);
const decoded = decodeIdentifier(id);
const options: GenerateAsyncOptions = { maxWaitMs: DEFAULT_ASYNC_MAX_WAIT_MS };
const generator = new Sixtytwoflake({ mid: decoded.machineId, clock: () => 1735689600000 });
const next: string = generator.generate();
const pending: Promise<string> = generator.generateAsync(options);
const abortError: AbortError = new AbortError();
void pending;
void abortError;
void next;
`,
  );
  writeFileSync(
    join(consumerDir, "consume.cts"),
    `import { DEFAULT_ASYNC_MAX_WAIT_MS, Sixtytwoflake, encodeIdentifier } from "sixtytwoflake";
const id: string = encodeIdentifier({ elapsedMs: 0, machineId: 1, sequence: 0 });
const generator = new Sixtytwoflake({ mid: 1, clock: () => 1735689600000 });
const next: string = generator.generate();
const timeout: number = DEFAULT_ASYNC_MAX_WAIT_MS;
void id;
void next;
void timeout;
`,
  );
  run(
    process.execPath,
    [
      tsc,
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "consume.mts",
      "consume.cts",
    ],
    consumerDir,
  );
  console.log("TypeScript consumption OK");
  console.log(`Packed files (${files.length}):`);
  for (const file of files) console.log(`  ${file}`);
} finally {
  rmSync(tempRoot, { recursive: true, force: true });
}
