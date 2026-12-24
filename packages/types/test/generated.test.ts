import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, SCHEMA_NAMES } from "../scripts/render.js";

describe("生成した型", () => {
  it.each(SCHEMA_NAMES)(
    "%s の型が schemas/ と一致する（違えば pnpm types）",
    async (name) => {
      const committed = readFileSync(
        join(import.meta.dirname, `../src/generated/${name}.ts`),
        "utf8",
      );
      expect(committed).toBe(await render(name));
    },
  );
});
