#!/usr/bin/env node
/* check-peer.mjs · 同行研究 P0/P1 机检（2026-12-10）
 * 1. 情绪锚点命中率：20 高频页，情绪格锚点指向同情绪情境段的比例 ≥60%
 * 2. 「不意味着什么」全站存在率 100% + 敏感扫描（保证/必定/预示着你将/一定会/必然）
 * 3. 自问三题：3 题编号卡且位于情境分述之前
 * 4. 情境子页：100–150 条、与主键页相似度中位 <0.3（字符 5-gram Jaccard）、sitemap 同步
 * 5. 支柱页：三跳可达（支柱→分类→梦象）、首页与梦象页页脚有入口
 * 6. 首屏结构：结论卡→情绪行→不意味着什么→目录（390px 首屏可见结论卡+情绪行）
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const WEB = join(ROOT, 'web');
const DREAM = join(WEB, 'dream');
let errs = 0;
const bad = m => { console.log('✗ ' + m); errs++; };
const ok = m => console.log('✓ ' + m);

const dreamHtml = [];
(function walk(dir, rel) {
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + n.name : n.name;
    if (n.isDirectory()) walk(join(dir, n.name), r);
    else if (n.name.endsWith('.html')) dreamHtml.push(r);
  }
})(DREAM, '');
const topPages = dreamHtml.filter(f => !f.includes('/') && !f.startsWith('category-') && f !== 'index.html' && f !== '读梦方法.html');
const subPages = dreamHtml.filter(f => f.includes('/'));
const read = f => readFileSync(join(DREAM, f), 'utf8');

/* 1. 情绪锚点命中率（20 高频页） */
const HOT = ['蛇', '掉牙', '考试', '死人', '怀孕', '结婚', '鬼', '钱', '血', '水', '火', '飞', '猫', '狗', '鱼', '龙', '车', '房子', '老虎', '牙'];
const DATA = join(ROOT, 'data');
const entries = [];
for (const f of readdirSync(DATA).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort())
  entries.push(...JSON.parse(readFileSync(join(DATA, f), 'utf8')));
const byK = new Map(entries.map(e => [e.k, e]));
const hot = [];
for (const w of HOT) { const h = byK.get(w) || entries.find(e => (e.nm || []).includes(w)); if (h && !hot.includes(h)) hot.push(h); }
let cells = 0, hits = 0;
for (const e of hot.slice(0, 20)) {
  const h = read(`${e.k}.html`);
  const emoOf = {};
  for (const m of h.matchAll(/<li id="sc-(\d+)" data-emotion="(\w+)"/g)) emoOf[m[1]] = m[2];
  for (const m of h.matchAll(/<a class="emo-cell[^"]*" href="#sc-(\d+)" data-emo="(\w+)"/g)) {
    cells++;
    if (emoOf[m[1]] === m[2]) hits++;
  }
  cells += [...h.matchAll(/emo-cell emo-miss/g)].length;
}
const hitRate = cells ? hits / cells : 0;
if (hitRate >= 0.6) ok(`情绪锚点命中率 ${hits}/${cells} = ${(hitRate * 100).toFixed(1)}% ≥60%（20 高频页）`);
else bad(`情绪锚点命中率 ${hits}/${cells} = ${(hitRate * 100).toFixed(1)}% <60%`);

/* 2. 不意味着什么存在率 + 敏感扫描 */
const SENSITIVE = ['保证', '必定', '预示着你将', '一定会', '必然'];
let notmeanCount = 0, sensHits = [];
for (const f of [...topPages, ...subPages]) {
  const h = read(f);
  if (h.includes('id="notmean"') && h.includes('这个梦不意味着什么')) notmeanCount++;
  const seg = h.match(/<section class="notmean"[\s\S]*?<\/section>/);
  if (seg) for (const w of SENSITIVE) if (seg[0].includes(w)) sensHits.push(`${f}:${w}`);
}
const total = topPages.length + subPages.length;
if (notmeanCount === total) ok(`「不意味着什么」存在率 ${notmeanCount}/${total} = 100%`);
else bad(`「不意味着什么」存在率 ${notmeanCount}/${total} ≠ 100%`);
if (!sensHits.length) ok('不意味着什么段敏感扫描 0 命中（保证/必定/预示着你将/一定会/必然）');
else bad(`敏感扫描命中: ${sensHits.slice(0, 5).join(', ')}`);
/* 子页与支柱页全文敏感扫描（新增文案面） */
let sens2 = [];
for (const f of [...subPages, '读梦方法.html']) {
  const h = read(f).replace(/<[^>]+>/g, '');
  for (const w of ['预示着你将', '必定', '保证会']) if (h.includes(w)) sens2.push(`${f}:${w}`);
}
if (!sens2.length) ok('子页+支柱页敏感扫描 0 命中（预示着你将/必定/保证会）');
else bad(`子页敏感命中: ${sens2.slice(0, 5).join(', ')}`);

/* 3. 自问三题位置与题数 */
let qBad = 0;
for (const f of topPages) {
  const h = read(f);
  const qi = h.indexOf('id="selfask"'), si = h.indexOf('id="scenarios"');
  const seg = h.slice(qi, si);
  const n = (seg.match(/<li>/g) || []).length;
  if (!(qi > 0 && qi < si && n === 3)) qBad++;
}
if (!qBad) ok(`自问三题：${topPages.length} 页均 3 题编号卡且在情境分述之前`);
else bad(`自问三题异常 ${qBad} 页`);

/* 4. 子页数量 + 相似度 + sitemap */
if (subPages.length >= 100 && subPages.length <= 150) ok(`情境子页 ${subPages.length} 条（100–150）`);
else bad(`情境子页 ${subPages.length} 条不在 100–150`);
function grams(text) {
  const t = text.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '');
  const set = new Set();
  for (let i = 0; i + 5 <= t.length; i++) set.add(t.slice(i, i + 5));
  return set;
}
const sims = [];
for (const f of subPages) {
  const k = f.split('/')[0];
  const a = grams(read(f)), b = grams(read(`${k}.html`));
  let inter = 0;
  for (const g of a) if (b.has(g)) inter++;
  sims.push(inter / (a.size + b.size - inter));
}
sims.sort((x, y) => x - y);
const median = sims[Math.floor(sims.length / 2)];
if (median < 0.3) ok(`子页↔主键页相似度中位 ${median.toFixed(3)} <0.3（max ${sims[sims.length - 1].toFixed(3)}）`);
else bad(`子页相似度中位 ${median.toFixed(3)} ≥0.3`);
const sm = readFileSync(join(WEB, 'sitemap.xml'), 'utf8');
const smLocs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const missingSm = subPages.filter(f => !smLocs.some(u => { try { return decodeURIComponent(u).endsWith('/dream/' + f.replace(/\.html$/, '')); } catch { return false; } }));
if (!missingSm.length && smLocs.some(u => decodeURIComponent(u).includes('读梦方法'))) ok(`sitemap 同步：子页 ${subPages.length} + 支柱页均在列（共 ${smLocs.length} 条）`);
else bad(`sitemap 缺失: 子页 ${missingSm.length} 条，支柱页在列=${smLocs.some(u => decodeURIComponent(u).includes('读梦方法'))}`);

/* 5. 支柱三跳可达 + 入口 */
function linksOf(html) {
  return [...html.matchAll(/href="(\/[^"]*)"/g)].map(m => { try { return decodeURIComponent(m[1].split('#')[0].split('?')[0]); } catch { return m[1]; } });
}
const pillar = read('读梦方法.html');
const hop1 = new Set(linksOf(pillar));
const hop2 = new Set();
for (const p of hop1) {
  const f = p.replace('/dream/', '') + '.html';
  if (p.startsWith('/dream/category-') && existsSync(join(DREAM, f))) linksOf(read(f)).forEach(x => hop2.add(x));
}
const reachedSymbols = [...hop2].filter(p => /^\/dream\/[^/]+$/.test(p) && !p.includes('category-') && p !== '/dream/读梦方法');
if (hop1.size && reachedSymbols.length >= 100) ok(`支柱三跳可达：支柱→分类（${[...hop1].filter(p => p.includes('category-')).length}）→梦象 ${reachedSymbols.length} 页`);
else bad(`支柱三跳可达异常：hop1=${hop1.size} 梦象=${reachedSymbols.length}`);
const idx = readFileSync(join(WEB, 'index.html'), 'utf8');
const sampleTop = read(topPages[0]);
if (idx.includes('读梦方法') && sampleTop.includes('读梦方法')) ok('支柱入口：首页 + 梦象页页脚均在位');
else bad('支柱入口缺失');

/* 6. 首屏结构（390px 结构机检：结论卡→情绪行→不意味着什么→目录，情绪行在目录前且距结论卡近） */
let structBad = 0;
for (const f of topPages) {
  const h = read(f);
  const vc = h.indexOf('class="verdict-card"'), emo = h.indexOf('class="emo-row"'), nm = h.indexOf('id="notmean"'), toc = h.indexOf('class="toc"');
  if (!(vc > 0 && vc < emo && emo < nm && nm < toc && emo - vc < 4000)) structBad++;
}
if (!structBad) ok(`首屏结构：${topPages.length} 页结论卡→情绪行→不意味着什么→目录顺序正确（390px 首屏可见结论卡+情绪行）`);
else bad(`首屏结构异常 ${structBad} 页`);

console.log(errs ? `\n✗ ${errs} 项未通过` : '\n✓ 全部通过');
process.exit(errs ? 1 : 0);
