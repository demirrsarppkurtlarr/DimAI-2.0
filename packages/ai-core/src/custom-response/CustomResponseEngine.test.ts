import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { CustomResponseEngine, diceCoefficient } from './CustomResponseEngine.js';

const tmpDir = path.join(process.cwd(), 'tmp-test-custom-responses');
const filePath = path.join(tmpDir, 'responses.json');

const sample = {
  version: 1,
  enabled: true,
  normalize: {
    ignoreCase: true,
    collapseWhitespace: true,
    trim: true,
    stripPunctuation: false,
  },
  fuzzy: { enabled: true, threshold: 0.86, algorithm: 'dice' },
  rules: [
    {
      id: 'kk22',
      enabled: true,
      priority: 100,
      match: { type: 'alias', patterns: ['kk22', 'kk 22'] },
      response: 'Facebook olan Kaan!!!',
    },
    {
      id: 'angel',
      enabled: true,
      priority: 100,
      match: { type: 'alias', patterns: ['angel'] },
      response: 'triple whopper',
    },
    {
      id: 'who',
      enabled: true,
      priority: 50,
      match: {
        type: 'regex',
        patterns: ['(?i)^\\s*(who\\s+are\\s+you|sen\\s+kimsin)\\s*\\??\\s*$'],
      },
      response: 'Ben DimAI',
    },
  ],
};

test('custom response engine matching', async (t) => {
  await mkdir(tmpDir, { recursive: true });
  await writeFile(filePath, JSON.stringify(sample), 'utf8');
  const engine = new CustomResponseEngine({ filePath, fuzzyThreshold: 0.86 });
  await engine.start();

  await t.test('alias ignore case and spaces', () => {
    const hit = engine.match('  KK   22  ');
    assert.equal(hit.matched, true);
    if (hit.matched) {
      assert.equal(hit.response, 'Facebook olan Kaan!!!');
      assert.equal(hit.ruleId, 'kk22');
    }
  });

  await t.test('exact alias', () => {
    const hit = engine.match('angel');
    assert.equal(hit.matched, true);
    if (hit.matched) assert.equal(hit.response, 'triple whopper');
  });

  await t.test('regex', () => {
    const hit = engine.match('Sen kimsin?');
    assert.equal(hit.matched, true);
    if (hit.matched) assert.equal(hit.response, 'Ben DimAI');
  });

  await t.test('no match falls through', () => {
    const hit = engine.match('explain quantum entanglement please');
    assert.equal(hit.matched, false);
  });

  await t.test('dice coefficient identity', () => {
    assert.equal(diceCoefficient('kettle', 'kettle'), 1);
  });

  engine.stop();
});
