#!/usr/bin/env node
/* check-cat-intro.mjs · 分类导读校验：12 类齐全、每类 3 段且合计≥650字、两两相似度抽测、生成页含导读 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const gen = readFileSync(join(ROOT, 'tools/gen-longtail.mjs'), 'utf8');
const m = gen.match(/const CAT_INTRO = \{([\s\S]*?)\n\};\nfor \(const \[c, paras\]/);
if (!m) { console.error('✗ 找不到 CAT_INTRO 定义'); process.exit(1); }
const CATS = ['animal', 'person', 'body', 'nature', 'plant', 'object', 'place', 'action', 'event', 'emotion', 'spirit', 'misc'];
let fail = 0;
const texts = new Map();
const chunks = new Map();
for (const part of m[1].split(/\n  (?=\w+: \[)/)) {
  const km = part.trimStart().match(/^(\w+): \[/);
  if (km) chunks.set(km[1], part);
}
for (const c of CATS) {
  const block = chunks.get(c);
  if (!block) { console.error(`✗ ${c} 导读缺失`); fail++; continue; }
  const paras = [...block.matchAll(/'([^']*)'/g)].map(x => x[1]);
  const joined = paras.join('').replace(/\s+/g, '');
  const n = [...joined].length;
  texts.set(c, joined);
  console.log(`${c}: ${paras.length} 段，${n} 字${n >= 650 ? '' : ' ✗ 不足650'}`);
  if (n < 650 || paras.length < 3) fail++;
  const page = join(ROOT, 'web/dream', `category-${c}.html`);
  if (existsSync(page)) {
    const html = readFileSync(page, 'utf8');
    if (!html.includes(paras[0].slice(0, 20))) { console.error(`✗ ${c} 生成页未含导读首段`); fail++; }
  }
}
function ngrams(s, n) { const set = new Set(); for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n)); return set; }
function jaccard(a, b) { let inter = 0; for (const x of a) if (b.has(x)) inter++; return inter / (a.size + b.size - inter || 1); }
const grams = [...texts.entries()].map(([c, t]) => [c, ngrams(t, 5)]);
let maxSim = 0, maxPair = '';
for (let i = 0; i < grams.length; i++) for (let j = i + 1; j < grams.length; j++) {
  const s = jaccard(grams[i][1], grams[j][1]);
  if (s > maxSim) { maxSim = s; maxPair = `${grams[i][0]} vs ${grams[j][0]}`; }
}
console.log(`分类导读 ${texts.size} 类；两两 5-gram 相似度 max ${maxSim.toFixed(3)}（${maxPair}）`);
if (maxSim > 0.15) { console.error('✗ 相似度超 0.15'); fail++; }
console.log(fail ? `✗ 校验失败 ${fail} 项` : '✓ 分类导读校验全过');
process.exit(fail ? 1 : 0);
