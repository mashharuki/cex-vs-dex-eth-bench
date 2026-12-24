import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { render, SCHEMA_NAMES } from "./render.js";

const outDir = resolve(import.meta.dirname, "../src/generated");
mkdirSync(outDir, { recursive: true });
for (const name of SCHEMA_NAMES) {
  writeFileSync(join(outDir, `${name}.ts`), await render(name));
}
