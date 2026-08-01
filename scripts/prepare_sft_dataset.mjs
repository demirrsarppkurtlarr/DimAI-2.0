#!/usr/bin/env node
/**
 * Convert a simple JSON array of {instruction,input,output} into chat JSONL for SFT.
 * Usage: node scripts/prepare_sft_dataset.mjs ./fine-tuning/datasets/raw/examples.json
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node scripts/prepare_sft_dataset.mjs <input.json>');
  process.exit(1);
}

const raw = JSON.parse(await readFile(inputPath, 'utf8'));
if (!Array.isArray(raw)) {
  console.error('Input must be a JSON array');
  process.exit(1);
}

const outDir = path.resolve('fine-tuning/datasets/processed');
await mkdir(outDir, { recursive: true });
const outPath = path.join(outDir, 'train.jsonl');

const lines = raw.map((row) => {
  const instruction = String(row.instruction ?? row.prompt ?? '');
  const input = String(row.input ?? '');
  const output = String(row.output ?? row.response ?? '');
  const user = input ? `${instruction}\n\n${input}` : instruction;
  return JSON.stringify({
    messages: [
      { role: 'system', content: 'You are DimAI, a helpful branded assistant.' },
      { role: 'user', content: user },
      { role: 'assistant', content: output },
    ],
  });
});

await writeFile(outPath, lines.join('\n') + '\n', 'utf8');
console.log(`Wrote ${lines.length} examples → ${outPath}`);
