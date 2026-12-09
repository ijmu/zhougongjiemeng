#!/usr/bin/env node
/* adsense-audit-20261209.mjs · AdSense 过审要素复核（只读报告，不改文件）
 * 检查：正文深度、模板相似度（5-gram Jaccard 抽样）、导航/必需页可达（本地文件+页内链接）、
 * viewport、标题/描述/canonical 唯一性、内链完整性（相关梦象链接指向存在）、
 * 页面体积、sitemap/robots/ads.txt 本地一致性。
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const WEB = join(ROOT, 'web');
const DREAM = join(WEB, 'dream');

function bodyText(html) {
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  let t = m ? m[1] : html;
  t = t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '');
  return t.replace(/\s+/g, '');
}
function ngrams(s, n) {
  const set = new Set();
  for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n));
  return set;
}
function jaccard(a, b) {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

const dreamFiles = readdirSync(DREAM).filter(f => f.endsWith('.html') && !f.startsWith('category-') && f !== 'index.html').sort();
console.log(`梦象页 ${dreamFiles.length}（含分类/枢纽共 ${readdirSync(DREAM).filter(f => f.endsWith('.html')).length}）`);

// 1. 正文深度
const lens = [];
let thin = 0, minPage = '', minLen = Infinity;
const texts = new Map();
for (const f of dreamFiles) {
  const html = readFileSync(join(DREAM, f), 'utf8');
  const t = bodyText(html);
  texts.set(f, t);
  lens.push(t.length);
  if (t.length < 300) thin++;
  if (t.length < minLen) { minLen = t.length; minPage = f; }
}
lens.sort((a, b) => a - b);
console.log(`[深度] 薄页(<300字) ${thin}；min ${minLen}(${minPage}) / 中位 ${lens[Math.floor(lens.length / 2)]} / max ${lens[lens.length - 1]}`);

// 2. 相似度抽测：确定性抽样 24 页两两 5-gram Jaccard
const step = Math.max(1, Math.floor(dreamFiles.length / 24));
const sample = [];
for (let i = 0; i < dreamFiles.length && sample.length < 24; i += step) sample.push(dreamFiles[i]);
const grams = sample.map(f => ngrams(texts.get(f), 5));
let maxSim = 0, maxPair = '', sims = [];
for (let i = 0; i < sample.length; i++) for (let j = i + 1; j < sample.length; j++) {
  const s = jaccard(grams[i], grams[j]);
  sims.push(s);
  if (s > maxSim) { maxSim = s; maxPair = `${sample[i]} vs ${sample[j]}`; }
}
sims.sort((a, b) => a - b);
console.log(`[相似度] 抽样 ${sample.length} 页两两 ${sims.length} 对 5-gram Jaccard：中位 ${sims[Math.floor(sims.length / 2)].toFixed(3)} / p95 ${sims[Math.floor(sims.length * 0.95)].toFixed(3)} / max ${maxSim.toFixed(3)}（${maxPair}）`);
// 同类相邻页相似度（最易撞模板的一组）
const adjSims = [];
for (let i = 0; i + 1 < Math.min(dreamFiles.length, 60); i++) {
  adjSims.push(jaccard(ngrams(texts.get(dreamFiles[i]), 5), ngrams(texts.get(dreamFiles[i + 1]), 5)));
}
adjSims.sort((a, b) => a - b);
console.log(`[相似度·相邻] 前 60 页相邻对：中位 ${adjSims[Math.floor(adjSims.length / 2)].toFixed(3)} / max ${adjSims[adjSims.length - 1].toFixed(3)}`);

// 3. 每页必备要素
let noViewport = 0, noAds = 0, noCanon = 0, noDesc = 0, noFooterLinks = 0, noH1 = 0;
const titles = new Map(); let dupTitle = 0;
const descs = new Map(); let dupDesc = 0;
let brokenRel = 0, relChecked = 0;
for (const f of dreamFiles) {
  const html = readFileSync(join(DREAM, f), 'utf8');
  if (!html.includes('name="viewport"')) noViewport++;
  if (!html.includes('ca-pub-5633189368787002')) noAds++;
  if (!html.includes('rel="canonical"')) noCanon++;
  const dm = html.match(/<meta name="description" content="([^"]*)"/);
  if (!dm || dm[1].length < 20) noDesc++;
  else { if (descs.has(dm[1])) dupDesc++; descs.set(dm[1], f); }
  const tm = html.match(/<title>([^<]*)<\/title>/);
  if (tm) { if (titles.has(tm[1])) dupTitle++; titles.set(tm[1], f); }
  if (!html.includes('href="/about"') || !html.includes('href="/privacy"') || !html.includes('href="/contact"') || !html.includes('href="/terms"')) noFooterLinks++;
  if (!/<h1>/.test(html)) noH1++;
  if (html.includes('.html"') && /href="\/dream\/[^"]*\.html"/.test(html)) brokenRel += 0; // 旧形式由下方统一判定
  for (const m of html.matchAll(/href="\/dream\/([^"#]+)"/g)) {
    const raw = m[1];
    if (raw === '' ) continue;
    relChecked++;
    const target = decodeURIComponent(raw.replace(/\.html$/, ''));
    if (!existsSync(join(DREAM, target + '.html'))) brokenRel++;
    if (raw.endsWith('.html')) brokenRel++; // 指向会 308 的旧形式计为缺陷
  }
}
console.log(`[要素] 缺viewport ${noViewport} / 缺广告加载器 ${noAds} / 缺canonical ${noCanon} / 描述缺失或<20字 ${noDesc} / 页脚必需链接缺失 ${noFooterLinks} / 缺h1 ${noH1}`);
console.log(`[唯一性] 重复title ${dupTitle} / 重复description ${dupDesc}（共 ${dreamFiles.length} 页）`);
console.log(`[内链] /dream/ 链接共 ${relChecked} 条，指向不存在文件 ${brokenRel} 条`);

// 4. 必需页与站点文件
for (const p of ['about.html', 'privacy.html', 'contact.html', 'index.html', '404.html', 'ads.txt', 'robots.txt', 'sitemap.xml', 'style.css', 'og.png']) {
  const fp = join(WEB, p);
  console.log(`[文件] ${p}: ${existsSync(fp) ? statSync(fp).size + ' B' : '缺失'}`);
}
const adsTxt = readFileSync(join(WEB, 'ads.txt'), 'utf8').trim();
console.log(`[ads.txt] ${adsTxt}`);
const sm = readFileSync(join(WEB, 'sitemap.xml'), 'utf8');
console.log(`[sitemap] URL 条数 ${(sm.match(/<url>/g) || []).length}；含 about/privacy/contact/terms: ${sm.includes('/about<') && sm.includes('/privacy<') && sm.includes('/contact<') && sm.includes('/terms<')}；含旧 .html 形式: ${/useai\.us\.ci[^<]*\.html/.test(sm)}`);
const premiumCount = dreamFiles.filter(f => readFileSync(join(DREAM, f), 'utf8').includes('编辑精选解读')).length;
console.log(`[头部精选] 含「编辑精选解读」梦象页 ${premiumCount} 页（期望 26）`);
// sitemap URL 与文件对照抽样
const locs = [...sm.matchAll(/<loc>https:\/\/useai\.us\.ci([^<]*)<\/loc>/g)].map(m => m[1]);
let smMissing = 0;
for (const loc of locs) {
  const rel = decodeURIComponent(loc).replace(/^\//, '');
  const fp = rel === '' ? join(WEB, 'index.html') : rel.endsWith('/') ? join(WEB, rel, 'index.html') : join(WEB, rel + '.html');
  if (!existsSync(fp)) smMissing++;
}
console.log(`[sitemap对照] ${locs.length} 条中本地文件缺失 ${smMissing} 条`);

// 5. 体积抽测
const sizes = dreamFiles.map(f => statSync(join(DREAM, f)).size).sort((a, b) => a - b);
console.log(`[体积] 梦象页 HTML：min ${sizes[0]} / 中位 ${sizes[Math.floor(sizes.length / 2)]} / max ${sizes[sizes.length - 1]} B；style.css ${statSync(join(WEB, 'style.css')).size} B`);
const idxHtml = readFileSync(join(WEB, 'index.html'), 'utf8');
console.log(`[首页] viewport ${idxHtml.includes('name="viewport"')} / 广告加载器 ${idxHtml.includes('ca-pub-5633189368787002')} / 分类导航 ${idxHtml.includes('longtail-nav:start')} / 页脚必需链接 ${idxHtml.includes('href="/privacy"')} / 主导航 ${idxHtml.includes('top-nav')}`);
console.log(`[姊妹站] 首页互链 ${idxHtml.includes('laicai.us.ci')} / 最新页面模块 ${idxHtml.includes('latest-nav:start')}`);
for (const p of ['about.html', 'privacy.html', 'contact.html']) {
  const h = readFileSync(join(WEB, p), 'utf8');
  console.log(`[${p}] 正文 ${bodyText(h).length} 字 / viewport ${h.includes('name="viewport"')} / 广告加载器 ${h.includes('ca-pub-5633189368787002')}`);
}
const priv = readFileSync(join(WEB, 'privacy.html'), 'utf8');
console.log(`[隐私政策] AdSense/DoubleClick 说明 ${priv.includes('DoubleClick')} / 广告设置退出链接 ${priv.includes('adssettings.google.com')} / aboutads ${priv.includes('aboutads.info')}`);
