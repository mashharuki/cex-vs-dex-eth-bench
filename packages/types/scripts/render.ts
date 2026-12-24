import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { compile } from "json-schema-to-typescript";

const schemaDir = resolve(import.meta.dirname, "../../../schemas");

/** 生成する型のファイル名（schemas/<name>.schema.json に対応する） */
export const SCHEMA_NAMES = ["strategy", "trial"] as const;

/** 1つの JSON Schema から TypeScript の型定義を作る */
export async function render(name: string): Promise<string> {
  const file = `${name}.schema.json`;
  const schema = JSON.parse(readFileSync(join(schemaDir, file), "utf8"));
  return compile(schema, name, {
    bannerComment: `// schemas/${file} から \`pnpm types\` で生成。手で直さない。`,
  });
}
