#!/usr/bin/env node
/* gen-longtail.mjs · 程序化长尾页生成器
 * 把 data/ 语料（1045 梦象）生成可被搜索引擎收录的静态页：
 *   web/dream/<梦象>.html          每梦象一页（梦见X是什么意思）
 *   web/dream/category-<码>.html   12 个分类页
 *   web/dream/index.html           解梦大全枢纽页
 * 并全量重写 web/sitemap.xml、更新 web/robots.txt、给首页注入分类导航区。
 *
 * URL 结构说明：梦象页用中文 slug（/dream/蛇.html）。
 * 理由：零依赖、无拼音撞车、百度/Google 均可收录中文 URL 且 URL 本身带关键词；
 * canonical 与 sitemap 中使用 percent-encoded 形式。Cloudflare Pages 对
 * /dream/蛇 与 /dream/蛇.html 均可达，canonical 统一指向 .html 形式。
 *
 * 内容纪律：解读文字只来自语料字段（ct/ps/sc/tg/nm/g）的结构化呈现，
 * 模板连接语不新增梦象含义；吉凶一律标注为传统说法倾向，页脚保留娱乐参考声明。
 *
 * 用法: node tools/gen-longtail.mjs
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DATA = join(ROOT, 'data');
const WEB = join(ROOT, 'web');
const OUT = join(WEB, 'dream');
const SITE = 'https://useai.us.ci';
const TODAY = new Date().toISOString().slice(0, 10);

const CATS = {
  animal: '动物', person: '人物', body: '身体', nature: '天象自然',
  plant: '植物', object: '物品器物', place: '场所建筑', action: '行为动作',
  event: '人生事件', emotion: '情绪心绪', spirit: '鬼神超自然', misc: '其他',
};
const GRADE = { '-2': '大凶', '-1': '凶', '0': '平', '1': '吉', '2': '大吉' };
const GRADE_CLASS = { '-2': 'bad', '-1': 'bad', '0': 'neu', '1': 'good', '2': 'good' };
/* 预兆维度 → 读者处境的框架句（只做结构引导，不新增断语） */
const TG_FRAME = {
  '财运': '关心钱财进出的人，可对照下面情境里与得失有关的条目细看',
  '事业': '正处在工作变动或项目推进期的人，可对照下面情境里与进退有关的条目细看',
  '感情': '在意感情走向的人，可对照下面情境里与亲疏有关的条目细看',
  '健康': '留意身体状态的人，可对照下面情境里与起居有关的条目细看（梦不构成健康判断）',
  '人际': '正为人事关系费心的人，可对照下面情境里与往来有关的条目细看',
  '心绪': '近期情绪起伏明显的人，可对照下面情境里与心境有关的条目细看',
  '出行': '有出行安排的人，可对照下面情境里与远行有关的条目细看',
  '学业': '在备考或学习攻坚的人，可对照下面情境里与进退有关的条目细看',
};
/* 热门梦象候选（按 k 或 nm 命中语料才展示，标签用命中的词） */
const HOT = ['蛇', '掉牙', '考试', '死人', '怀孕', '结婚', '鬼', '钱', '血', '水', '火', '飞', '猫', '狗', '鱼', '龙', '车', '房子', '老虎', '牙'];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const enc = s => encodeURIComponent(s);
const trunc = (s, n) => { s = String(s).replace(/\s+/g, ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/* ---------- 读语料 ---------- */
const entries = [];
for (const f of readdirSync(DATA).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort()) {
  const arr = JSON.parse(readFileSync(join(DATA, f), 'utf8'));
  for (const e of arr) entries.push(e);
}
const byK = new Map(entries.map(e => [e.k, e]));
if (byK.size !== entries.length) { console.error('✗ 语料 k 有重复，中止'); process.exit(1); }
const byCat = {};
for (const e of entries) (byCat[e.c] ||= []).push(e);
for (const c of Object.keys(byCat)) byCat[c].sort((a, b) => a.k.localeCompare(b.k, 'zh'));
console.log(`语料 ${entries.length} 条，${Object.keys(byCat).length} 类`);

/* 相关梦象：同类 +3、共享预兆维度 +2/个、别名互含 +1；同分按 k 码点序，保证确定性 */
function related(e, n = 8) {
  const scored = [];
  for (const o of entries) {
    if (o.k === e.k) continue;
    let s = 0;
    if (o.c === e.c) s += 3;
    for (const t of e.tg || []) if ((o.tg || []).includes(t)) s += 2;
    if ((e.nm || []).includes(o.k) || (o.nm || []).includes(e.k)) s += 1;
    if (s > 0) scored.push([s, o]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].k.localeCompare(b[1].k, 'zh'));
  const out = scored.slice(0, n).map(x => x[1]);
  if (out.length < 6) { /* 同类补齐到至少 6 条 */
    for (const o of byCat[e.c]) { if (o.k !== e.k && !out.includes(o)) out.push(o); if (out.length >= 6) break; }
  }
  return out;
}

/* 热门：按候选词命中 k 或 nm */
function hotList() {
  const out = [];
  for (const w of HOT) {
    let hit = byK.get(w);
    if (!hit) hit = entries.find(e => (e.nm || []).includes(w));
    if (hit && !out.some(x => x.e.k === hit.k)) out.push({ label: w, e: hit });
  }
  return out.slice(0, 16);
}
const HOTLIST = hotList();

const symUrl = e => `/dream/${enc(e.k)}.html`;
const catUrl = c => `/dream/category-${c}.html`;

const ADSENSE = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5633189368787002" crossorigin="anonymous"></script>`;

const ANALYTICS = `<!-- 统计埋点占位（等站点 ID 下发后启用，勿填假 ID）：
  GA4: 将 G-XXXXXXXXXX 换成真实测量 ID 后取消注释，并同步在 _headers 的 CSP 中
       为 script-src/connect-src 增加 https://www.googletagmanager.com https://www.google-analytics.com
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
  百度统计: 将 BAIDU_TONGJI_ID 换成真实站点 ID 后取消注释，并同步在 _headers 的 CSP 中
       为 script-src/connect-src 增加 https://hm.baidu.com
  <script>var _hmt=_hmt||[];(function(){var hm=document.createElement("script");hm.src="https://hm.baidu.com/hm.js?BAIDU_TONGJI_ID";var s=document.getElementsByTagName("script")[0];s.parentNode.insertBefore(hm,s);})();</script>
  免费备选：Cloudflare Web Analytics（控制台一键开启，无需改代码与 CSP）。
-->`;

const PAGE_CSS = `<style>
.crumb{font-size:12.5px;color:var(--dim2);margin:4px 0 14px}
.crumb a{color:var(--dim);text-decoration:none}
.crumb a:hover{color:var(--jade2)}
.dream-page h1{font-family:var(--ffs);font-size:26px;margin:2px 0 10px;letter-spacing:.04em}
.grade-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.grade{font-family:var(--ffs);font-weight:700;font-size:15px;padding:4px 14px;border-radius:999px;border:1px solid var(--line2)}
.grade.good{color:var(--good)} .grade.neu{color:var(--neu)} .grade.bad{color:var(--bad)}
.alias{font-size:12.5px;color:var(--dim2)}
.dream-page h2{font-family:var(--ffs);font-size:17.5px;margin:22px 0 10px;letter-spacing:.08em}
.dream-page p{line-height:1.85;color:var(--txt)}
.sc-list{list-style:none;padding:0;margin:0}
.sc-list li{padding:11px 13px;margin:0 0 9px;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);line-height:1.75}
.sc-list b{color:var(--jade2);font-family:var(--ffs)}
.rel-grid{display:flex;flex-wrap:wrap;gap:8px}
.rel-grid a{color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:6px 13px;font-size:13.5px}
.rel-grid a:hover{border-color:var(--jaded);color:var(--jade2)}
.ai-cta{display:block;text-align:center;margin:22px 0 4px;padding:14px;border-radius:var(--rs);border:1px solid var(--jaded);color:var(--jade2);text-decoration:none;font-family:var(--ffs);letter-spacing:.06em;background:rgba(127,216,196,.06)}
.ai-note{font-size:12px;color:var(--dim2);text-align:center;line-height:1.7}
.faq dt{font-weight:600;margin:14px 0 5px;color:var(--gold2)}
.faq dd{margin:0;line-height:1.8;color:var(--dim)}
.cat-list{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.cat-list a{display:flex;justify-content:space-between;gap:6px;color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);padding:9px 12px;font-size:14px}
.cat-list a:hover{border-color:var(--jaded)}
.cat-list .g{font-size:11px;color:var(--dim2)}
</style>`;

function head({ title, desc, canonical, ld }) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#080a14">
<meta name="format-detection" content="telephone=no">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="周公解梦">
<meta property="og:locale" content="zh_CN">
<meta property="og:url" content="${canonical}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='88'>🌙</text></svg>">
<link rel="stylesheet" href="/style.css">
${PAGE_CSS}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${ADSENSE}
${ANALYTICS}
</head>
<body>
<div class="bg" aria-hidden="true"><div class="bg-glow"></div><div class="bg-stars"></div><div class="bg-moon"></div></div>
<header class="top">
  <div class="mark">🌙</div>
  <h1>周公解梦</h1>
  <p class="tag">梦境详解 · 逐象拆解</p>
</header>
<main>`;
}

const FOOT = `</main>
<footer>
  <p>本站内容为传统民俗解梦说法与心理学象征理论的<b>文化娱乐参考</b>，不构成任何医学、心理、投资、法律或人生决策建议。</p>
  <p>梦是大脑整理记忆与情绪的方式，它提示状态，不预告命运——真正决定走向的是你醒着时做的事。</p>
  <p class="cr">周公解梦 · <a href="/" style="color:inherit">在线解梦</a> · <a href="/dream/" style="color:inherit">解梦大全</a> · <a href="/about.html" style="color:inherit">关于本站</a> · <a href="/privacy.html" style="color:inherit">隐私政策</a> · <a href="/contact.html" style="color:inherit">联系我们</a></p>
</footer>
</body>
</html>
`;

function faqLd(qa) {
  return {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
}
function crumbLd(items) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })),
  };
}

/* ---------- 梦象页 ---------- */
function symbolPage(e) {
  const grade = GRADE[String(e.g)], gc = GRADE_CLASS[String(e.g)];
  const catName = CATS[e.c];
  const rel = related(e);
  const title = `梦见${e.k}是什么意思_周公解梦详解`;
  const desc = trunc(`梦见${e.k}：传统断语倾向${grade}。${e.ct}另附心理学象征解读与${e.sc.length}种情境分述。`, 120);
  const canonical = SITE + symUrl(e);
  const qa = [
    [`梦见${e.k}是吉是凶？`, `按传统周公解梦说法，梦见${e.k}的吉凶倾向为「${grade}」。${trunc(e.ct, 90)}吉凶只是民俗说法的倾向归类，不预告具体结果。`],
    [`梦见${e.k}预示什么？`, `本站梦书把「${e.k}」的预兆维度归在${(e.tg || []).join('、')}。${trunc(e.ps, 90)}`],
    [`梦见${e.k}的不同情境有什么区别？`, e.sc.map(s => `${s.s}：${trunc(s.v, 40)}`).join('；')],
    [`梦见${e.k}需要担心吗？`, `梦更多是大脑整理记忆与情绪的方式，它提示状态，不预告命运。若反复做噩梦并影响白天状态，可参考本站「梦与心理」一节的意象排演自助法，或拨打全国心理援助热线 12356。`],
  ];
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `梦见${e.k}是什么意思`, description: desc, inLanguage: 'zh-CN',
      dateModified: TODAY, mainEntityOfPage: canonical,
      author: { '@type': 'Organization', name: '周公解梦' },
    },
    faqLd(qa),
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)]]),
  ];
  const tgFrame = (e.tg || []).map(t => TG_FRAME[t]).filter(Boolean);
  return head({ title, desc, canonical, ld }) + `
<nav class="crumb"><a href="/">周公解梦</a> › <a href="/dream/">解梦大全</a> › <a href="${catUrl(e.c)}">${catName}类</a> › 梦见${esc(e.k)}</nav>
<article class="card dream-page">
  <h1>梦见${esc(e.k)}是什么意思</h1>
  <div class="grade-row">
    <span class="grade ${gc}">吉凶倾向 · ${grade}</span>
    ${(e.tg || []).map(t => `<span class="chip ghost">${esc(t)}</span>`).join('')}
    ${e.nm && e.nm.length ? `<span class="alias">也作：${e.nm.map(esc).join('、')}</span>` : ''}
  </div>
  <h2>传统断语</h2>
  <p>${esc(e.ct)}</p>
  <h2>心理象征</h2>
  <p>${esc(e.ps)}</p>
  <h2>情境分述</h2>
  <ul class="sc-list">
${e.sc.map(s => `    <li><b>梦见${esc(s.s)}</b>　${esc(s.v)}</li>`).join('\n')}
  </ul>
  <h2>按处境对照</h2>
${tgFrame.map(f => `  <p>${esc(f)}。预兆维度只是梦书的归类框架，梦提示的是状态，不是预告。</p>`).join('\n')}
  <a class="ai-cta" href="/?q=${enc('梦见' + e.k)}">把你的梦说完整，让 AI 再读一遍 →</a>
  <p class="ai-note">点开后进入在线解梦：本地逐象匹配默认不上传；AI 解读仅在你主动勾选同意后才会发送梦境文本。</p>
  <h2>常见问题</h2>
  <dl class="faq">
${qa.map(([q, a]) => `    <dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('\n')}
  </dl>
  <h2>相关梦象</h2>
  <div class="rel-grid">
${rel.map(r => `    <a href="${symUrl(r)}">梦见${esc(r.k)}</a>`).join('\n')}
  </div>
</article>
` + FOOT;
}

/* ---------- 分类页 ---------- */
function categoryPage(c) {
  const list = byCat[c], catName = CATS[c];
  const title = `${catName}类梦象大全_周公解梦`;
  const desc = trunc(`周公解梦${catName}类共收录 ${list.length} 个梦象：${list.slice(0, 8).map(e => '梦见' + e.k).join('、')}等，逐象传统断语与心理学象征双线解读。`, 120);
  const canonical = SITE + catUrl(c);
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: title,
      numberOfItems: list.length,
      itemListElement: list.slice(0, 50).map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: `梦见${e.k}`, url: SITE + symUrl(e) })),
    },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(c)]]),
  ];
  return head({ title, desc, canonical, ld }) + `
<nav class="crumb"><a href="/">周公解梦</a> › <a href="/dream/">解梦大全</a> › ${catName}类</nav>
<article class="card dream-page">
  <h1>${catName}类梦象大全</h1>
  <p>梦书${catName}类共收录 ${list.length} 个梦象。点开任意一项，看传统断语、心理象征与情境分述；想整段解梦，可回到<a href="/">在线解梦</a>把梦说完整。</p>
  <ul class="cat-list">
${list.map(e => `    <li><a href="${symUrl(e)}"><span>梦见${esc(e.k)}</span><span class="g">${GRADE[String(e.g)]}</span></a></li>`).join('\n')}
  </ul>
  <h2>其他分类</h2>
  <div class="rel-grid">
${Object.keys(CATS).filter(x => x !== c).map(x => `    <a href="${catUrl(x)}">${CATS[x]}类</a>`).join('\n')}
  </div>
</article>
` + FOOT;
}

/* ---------- 枢纽页 ---------- */
function hubPage() {
  const title = '解梦大全_周公解梦梦象索引';
  const desc = `周公解梦梦象索引：${entries.length} 个梦象按动物、人物、身体、自然等 12 类编排，逐象传统断语与心理学象征双线解读，附热门梦象入口。`;
  const canonical = SITE + '/dream/';
  const ld = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, inLanguage: 'zh-CN', dateModified: TODAY },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/']]),
  ];
  return head({ title, desc, canonical, ld }) + `
<nav class="crumb"><a href="/">周公解梦</a> › 解梦大全</nav>
<article class="card dream-page">
  <h1>解梦大全</h1>
  <p>梦书共收录 ${entries.length} 个梦象、${entries.reduce((n, e) => n + (e.nm || []).length, 0)} 个别名说法，按 12 类编排。每项含传统断语、心理象征与情境分述。想整段解梦，回到<a href="/">在线解梦</a>把梦见的写下来即可。</p>
  <h2>热门梦象</h2>
  <div class="rel-grid">
${HOTLIST.map(({ label, e }) => `    <a href="${symUrl(e)}">梦见${esc(label)}</a>`).join('\n')}
  </div>
  <h2>按分类翻梦书</h2>
  <ul class="cat-list">
${Object.keys(CATS).map(c => `    <li><a href="${catUrl(c)}"><span>${CATS[c]}类</span><span class="g">${byCat[c].length} 象</span></a></li>`).join('\n')}
  </ul>
</article>
` + FOOT;
}

/* ---------- 写出 ---------- */
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const e of entries) writeFileSync(join(OUT, `${e.k}.html`), symbolPage(e));
for (const c of Object.keys(CATS)) writeFileSync(join(OUT, `category-${c}.html`), categoryPage(c));
writeFileSync(join(OUT, 'index.html'), hubPage());
console.log(`梦象页 ${entries.length} + 分类页 ${Object.keys(CATS).length} + 枢纽页 1 → web/dream/`);

/* ---------- sitemap / robots ---------- */
const urls = [
  [`${SITE}/`, '1.0', 'weekly'],
  [`${SITE}/dream/`, '0.9', 'weekly'],
  [`${SITE}/about.html`, '0.5', 'monthly'],
  [`${SITE}/privacy.html`, '0.3', 'monthly'],
  [`${SITE}/contact.html`, '0.3', 'monthly'],
  ...Object.keys(CATS).map(c => [SITE + catUrl(c), '0.7', 'monthly']),
  ...entries.map(e => [SITE + symUrl(e), '0.6', 'monthly']),
];
writeFileSync(join(WEB, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map(([u, p, f]) => `  <url><loc>${u}</loc><lastmod>${TODAY}</lastmod><changefreq>${f}</changefreq><priority>${p}</priority></url>`).join('\n') +
  `\n</urlset>\n`);
console.log(`sitemap ${urls.length} 条`);

writeFileSync(join(WEB, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /data/\n\nSitemap: ${SITE}/sitemap.xml\n`);

/* ---------- 首页注入分类导航（幂等：标记区整体替换） ---------- */
const idxPath = join(WEB, 'index.html');
let idx = readFileSync(idxPath, 'utf8');
const navBlock = `<!-- longtail-nav:start -->
  <section class="card" id="card-dream-index">
    <div class="card-h"><span class="ci">索</span><h2>解梦大全</h2><span class="hint">${entries.length} 个梦象 · 静态索引页</span></div>
    <p class="tip">不想打字也可以按梦象查：下面是热门梦象与 12 个分类入口，每项都有独立详解页（传统断语 + 心理象征 + 情境分述）。</p>
    <div class="quick">
${HOTLIST.slice(0, 12).map(({ label, e }) => `      <a class="qk" href="${symUrl(e)}" style="text-decoration:none;display:inline-block">梦见${esc(label)}</a>`).join('\n')}
    </div>
    <div class="quick">
${Object.keys(CATS).map(c => `      <a class="qk" href="${catUrl(c)}" style="text-decoration:none;display:inline-block">${CATS[c]}类</a>`).join('\n')}
      <a class="qk" href="/dream/" style="text-decoration:none;display:inline-block">全部梦象 →</a>
    </div>
  </section>
<!-- longtail-nav:end -->`;
if (idx.includes('<!-- longtail-nav:start -->')) {
  idx = idx.replace(/<!-- longtail-nav:start -->[\s\S]*?<!-- longtail-nav:end -->/, navBlock);
} else {
  idx = idx.replace('</main>', navBlock + '\n</main>');
}
writeFileSync(idxPath, idx);
console.log('首页分类导航已注入');
console.log('完成。');
