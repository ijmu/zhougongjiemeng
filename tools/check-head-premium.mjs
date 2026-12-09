#!/usr/bin/env node
/* check-head-premium.mjs · 头部精选解读数据校验：键命中语料、每条≥300字、两两相似度抽测 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DATA = join(ROOT, 'data');
const corpus = new Set();
for (const f of readdirSync(DATA).filter(f => f.endsWith('.json') && !f.startsWith('_'))) {
  for (const e of JSON.parse(readFileSync(join(DATA, f), 'utf8'))) corpus.add(e.k);
}
const premium = JSON.parse(readFileSync(join(DATA, '_head-premium.json'), 'utf8'));
const keys = Object.keys(premium).filter(k => !k.startsWith('_'));
let fail = 0;
const texts = new Map();
for (const k of keys) {
  if (!corpus.has(k)) { console.error(`✗ ${k} 不在语料中`); fail++; continue; }
  const paras = premium[k].paras || [];
  const joined = paras.join('');
  const n = [...joined.replace(/\s+/g, '')].length;
  texts.set(k, joined.replace(/\s+/g, ''));
  console.log(`${k}: ${paras.length} 段，${n} 字${n >= 300 ? '' : ' ✗ 不足300'}`);
  if (n < 300 || paras.length < 2) fail++;
}
function ngrams(s, n) { const set = new Set(); for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n)); return set; }
function jaccard(a, b) { let inter = 0; for (const x of a) if (b.has(x)) inter++; return inter / (a.size + b.size - inter || 1); }
const grams = keys.filter(k => texts.has(k)).map(k => [k, ngrams(texts.get(k), 5)]);
let maxSim = 0, maxPair = '';
for (let i = 0; i < grams.length; i++) for (let j = i + 1; j < grams.length; j++) {
  const s = jaccard(grams[i][1], grams[j][1]);
  if (s > maxSim) { maxSim = s; maxPair = `${grams[i][0]} vs ${grams[j][0]}`; }
}
console.log(`头部页 ${keys.length} 条；两两 5-gram 相似度 max ${maxSim.toFixed(3)}（${maxPair}）`);
if (maxSim > 0.15) { console.error('✗ 相似度超 0.15'); fail++; }
console.log(fail ? `✗ 校验失败 ${fail} 项` : '✓ 头部精选解读校验全过');
process.exit(fail ? 1 : 0);
