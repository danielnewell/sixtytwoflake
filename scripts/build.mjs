import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsc = fileURLToPath(
  new URL("../node_modules/typescript/bin/tsc", import.meta.url),
);

process.chdir(root);
rmSync("dist", { recursive: true, force: true });
execFileSync(process.execPath, [tsc, "-p", "tsconfig.json"], {
  stdio: "inherit",
});
execFileSync(process.execPath, [tsc, "-p", "tsconfig.esm.json"], {
  stdio: "inherit",
});
mkdirSync("dist/esm", { recursive: true });
writeFileSync(
  "dist/esm/package.json",
  `${JSON.stringify({ type: "module" }, null, 2)}\n`,
);
