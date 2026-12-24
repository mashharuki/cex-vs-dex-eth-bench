/**
 * data/*.csv を読み、取引所 × サイズごとの集計を data/SUMMARY.md に書き出す。
 * 記事の表のたたき台にする。
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { config } from "./lib/config.js";
import { parseCsvLine } from "./lib/record-rows.js";
import { type CsvRecord, summarize, toMarkdown } from "./lib/summary.js";

function readRows(dir: string): CsvRecord[] {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(f))
    .sort();
  const rows: CsvRecord[] = [];
  for (const file of files) {
    const lines = readFileSync(join(dir, file), "utf8")
      .split("\n")
      .filter((l) => l.trim() !== "");
    const [headerLine, ...body] = lines;
    if (headerLine === undefined) continue;
    const header = parseCsvLine(headerLine);
    for (const line of body) {
      const cells = parseCsvLine(line);
      rows.push(Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
    }
  }
  return rows;
}

const rows = readRows(config.dataDir);
const markdown = toMarkdown(summarize(rows), new Date().toISOString());
mkdirSync(config.dataDir, { recursive: true });
const out = join(config.dataDir, "SUMMARY.md");
writeFileSync(out, markdown);
console.log(markdown);
console.log(`${rows.length} 行を集計して ${out} に書きました。`);
