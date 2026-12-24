// Inspect generated modules without evaluating them. A computed import has no
// fixed file to verify, so it must fail the same check as an external URL.
import { stdin, stdout } from "node:process";
import { json } from "node:stream/consumers";
import { init, parse } from "es-module-lexer";

await init();
const sources = await json(stdin);
const imports = {};
for (const [file, source] of Object.entries(sources)) {
  const [entries] = parse(source);
  imports[file] = entries
    .filter((entry) => entry.type !== "import-meta")
    .map((entry) => entry.specifier ?? null);
}
stdout.write(JSON.stringify(imports));
