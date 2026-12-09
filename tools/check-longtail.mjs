#!/usr/bin/env node
/* check-longtail.mjs · 长尾页验证：抽查渲染要素 + 全量内链无断链 + sitemap 条数对账 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const WEB = join(ROOT, 'web');
const DREAM = join(WEB, 'dream');
let errs = 0;
const bad = m => { console.log('✗ ' + m); errs++; };
const ok = m => console.log('✓ ' + m);

/* 1. 抽查 5 页 */
const samples = ['蛇', '考试', '怀孕', '乌鸦', '死人'];
for (const k of samples) {
  const p = join(DREAM, `${k}.html`);
  if (!existsSync(p)) { bad(`抽查页缺失 ${k}`); continue; }
  const h = readFileSync(p, 'utf8');
  const checks = [
    [`<title>梦见${k}是什么意思`, 'title'],
    ['rel="canonical"', 'canonical'],
    ['application/ld+json', 'JSON-LD'],
    ['FAQPage', 'FAQ 结构化数据'],
    ['传统断语', '传统断语段'],
    ['心理象征', '心理象征段'],
    ['情境分述', '情境分述段'],
    ['相关梦象', '相关梦象段'],
    ['文化娱乐参考', '合规声明'],
    ['/?q=', 'AI 入口'],
    ['统计埋点（未启用', '统计埋点'],
    ['class="verdict-card"', '首屏结论卡'],
    ['class="toc"', '吸顶目录'],
    ['id="scenarios"', '情境锚点'],
    ['id="related"', '相关锚点'],
    ['rel-cards', '相关梦象卡片'],
    ['aria-label="面包屑"', '语义面包屑'],
    ['data-dream-search', '搜索入口'],
    ['民俗倾向', '吉凶民俗口径'],
    ['class="emo-row"', '情绪四格行'],
    ['data-emotion=', '情境情绪打标'],
    ['id="notmean"', '不意味着什么段'],
    ['id="selfask"', '自问三题'],
    ['读梦方法', '支柱页入口'],
  ];
  const miss = checks.filter(([s]) => !h.includes(s)).map(([, n]) => n);
  const relCount = (h.match(/href="\/dream\/%/g) || []).length;
  if (miss.length) bad(`${k} 缺要素: ${miss.join(',')}`);
  else if (relCount < 6) bad(`${k} 相关内链仅 ${relCount} 条`);
  else ok(`抽查 ${k}：要素齐全，相关内链 ${relCount} 条，${(h.length / 1024).toFixed(1)}KB`);
}

/* 2. 全量内链检查：所有 dream 页 + 首页的站内 href 必须落到真实文件 */
const files = new Set();
(function walk(dir, rel) {
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + n.name : n.name;
    if (n.isDirectory()) walk(join(dir, n.name), r); else files.add('/' + r);
  }
})(WEB, '');
function resolves(href) {
  let p = href.split('?')[0].split('#')[0];
  try { p = decodeURIComponent(p); } catch { return false; }
  if (p === '' || p === '/') return true;
  if (files.has(p)) return true;
  if (p.endsWith('/') && files.has(p + 'index.html')) return true;
  if (files.has(p + '.html')) return true;
  if (files.has(p + '/index.html')) return true;
  return false;
}
let linkTotal = 0, broken = [];
const dreamHtml = [];
(function walkDream(dir, rel) {
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + n.name : n.name;
    if (n.isDirectory()) walkDream(join(dir, n.name), r);
    else if (n.name.endsWith('.html')) dreamHtml.push(r);
  }
})(DREAM, '');
const pagesToCheck = ['index.html', ...dreamHtml.map(f => 'dream/' + f)];
for (const rel of pagesToCheck) {
  const h = readFileSync(join(WEB, rel), 'utf8');
  for (const m of h.matchAll(/href="(\/[^"]*)"/g)) {
    linkTotal++;
    if (!resolves(m[1])) broken.push(`${rel} → ${m[1]}`);
  }
}
if (broken.length) { bad(`断链 ${broken.length} 条`); broken.slice(0, 10).forEach(b => console.log('   ' + b)); }
else ok(`内链全量 ${linkTotal} 条无断链（覆盖 ${pagesToCheck.length} 页）`);

/* 3. sitemap 对账 */
const sm = readFileSync(join(WEB, 'sitemap.xml'), 'utf8');
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
const dreamFiles = readdirSync(DREAM, { recursive: true }).filter(f => String(f).endsWith('.html')).length;
const staticPages = ['about.html', 'privacy.html', 'contact.html', 'terms.html'].filter(f => existsSync(join(WEB, f))).length;
const expected = 1 + dreamFiles + staticPages; /* 首页 + dream 全部页 + 合规静态页 */
if (locs.length !== expected) bad(`sitemap ${locs.length} 条 ≠ 期望 ${expected}（首页1 + dream ${dreamFiles} + 静态 ${staticPages}）`);
else ok(`sitemap ${locs.length} 条 = 首页 1 + dream 页 ${dreamFiles} + 静态页 ${staticPages}`);
const smBroken = locs.filter(u => !resolves(u.replace('https://useai.us.ci', '') || '/'));
if (smBroken.length) bad(`sitemap 指向不存在页面 ${smBroken.length} 条: ${smBroken.slice(0, 5).join(', ')}`);
else ok('sitemap 全部 URL 可达');

/* 4. robots */
const rb = readFileSync(join(WEB, 'robots.txt'), 'utf8');
if (rb.includes('Sitemap: https://useai.us.ci/sitemap.xml') && rb.includes('Disallow: /data/')) ok('robots.txt 正确');
else bad('robots.txt 异常');

/* 5. 首页导航注入 */
const idx = readFileSync(join(WEB, 'index.html'), 'utf8');
if (idx.includes('longtail-nav:start') && idx.includes('href="/dream/"')) ok('首页分类导航已注入');
else bad('首页导航缺失');

console.log(errs ? `\n✗ ${errs} 项未通过` : '\n✓ 全部通过');
process.exit(errs ? 1 : 0);
