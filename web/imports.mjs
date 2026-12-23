// Inspect generated modules without evaluating them. A computed import has no
// fixed file to verify, so it must fail the same check as an external URL.
import { readFileSync } from "node:fs";
import { stdout } from "node:process";
import { init, parse } from "es-module-lexer";

await init();
const sources = JSON.parse(readFileSync(0, "utf8"));
const imports = {};
for (const [file, source] of Object.entries(sources)) {
  const [entries] = parse(source);
  imports[file] = entries
    .filter((entry) => entry.type !== "import-meta")
    .map((entry) => (entry.type === "dynamic" ? null : entry.specifier));
}
stdout.write(JSON.stringify(imports));
