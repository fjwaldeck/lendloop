import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Runs the tests that `tsc -p tsconfig.test.json` compiled.
 *
 * Node's test runner is given explicit file paths rather than a directory, so the
 * result never depends on how a given Node version discovers files. When the build
 * produced nothing, this fails with the reason instead of a bare module error.
 */
const root = resolve(".test-build/tests");

if (!existsSync(root)) {
  console.error(`Compiled tests are missing: ${root} does not exist.`);
  console.error("The test build did not emit. Run `npm run test:build` and check its output.");
  process.exit(1);
}

const files = readdirSync(root)
  .filter((name) => name.endsWith(".test.js"))
  .map((name) => join(root, name))
  .filter((path) => statSync(path).isFile())
  .sort();

if (files.length === 0) {
  console.error(`No *.test.js files in ${root}.`);
  process.exit(1);
}

console.log(`Running ${files.length} compiled test file(s) from ${root}`);
for (const file of files) console.log(`  - ${file.replace(`${process.cwd()}/`, "")}`);

const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
