#!/usr/bin/env node
/* check-thin-pages.mjs · 薄页机检（与 tool-sites/checks 同口径：Latin 词 + CJK 字/2，线 650 词）
 * 覆盖：首页、枢纽页、12 分类页、4 合规页全量；梦象页报 min/中位。任一抽样类页面 <650 即失败。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const WEB = join(ROOT, 'web');

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ');
}
function wordCount(text) {
  const latin = (text.match(/[A-Za-z0-9][A-Za-z0-9'-]*/g) || []).length;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return latin + Math.floor(cjk / 2);
}
const LINE = 650;
let fail = 0;
const targets = [
  ['首页', 'index.html'], ['枢纽页', 'dream/index.html'],
  ['about', 'about.html'], ['privacy', 'privacy.html'], ['contact', 'contact.html'], ['terms', 'terms.html'],
  ...readdirSync(join(WEB, 'dream')).filter(f => f.startsWith('category-')).sort().map(f => [f, `dream/${f}`]),
];
for (const [name, rel] of targets) {
  const wc = wordCount(visibleText(readFileSync(join(WEB, rel), 'utf8')));
  console.log(`${name}: ${wc} 词${wc >= LINE ? '' : ' ✗ <650'}`);
  if (wc < LINE) fail++;
}
const dreamWc = readdirSync(join(WEB, 'dream'))
  .filter(f => f.endsWith('.html') && !f.startsWith('category-') && f !== 'index.html')
  .map(f => wordCount(visibleText(readFileSync(join(WEB, 'dream', f), 'utf8'))))
  .sort((a, b) => a - b);
console.log(`梦象页 ${dreamWc.length} 页：min ${dreamWc[0]} / 中位 ${dreamWc[Math.floor(dreamWc.length / 2)]} 词`);
if (dreamWc[0] < LINE) { console.error('✗ 存在 <650 词梦象页'); fail++; }
console.log(fail ? `✗ 薄页机检失败 ${fail} 项` : '✓ 薄页机检全过（全部 ≥650 词）');
process.exit(fail ? 1 : 0);
