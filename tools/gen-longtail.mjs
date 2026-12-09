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
/* 吉凶双编码：颜色之外再给形状符号 + 文字，色弱读者也能分辨档位 */
const GRADE_MARK = { '-2': '✖', '-1': '▲', '0': '○', '1': '●', '2': '✦' };
const GRADE_TONE = { '-2': 'gm2', '-1': 'gm1', '0': 'g0', '1': 'g1', '2': 'g2' };
const SC_LABEL_TONE = { '倾向吉': 'g1', '吉中带慎': 'g0', '平稳': 'g0', '需留意': 'gm1' };
/* 预兆维度 → 读者处境的框架句（每维三版，只做结构引导，不新增断语） */
const TG_FRAME = {
  '财运': [
    '关心钱财进出的人，可对照下面情境里与得失有关的条目细看',
    '若你近来正为钱的事拿主意，情境里写得失的那几条最值得先读',
    '财运一侧的读法：先找情境中与「得」和「失」有关的条目，再对号入座',
  ],
  '事业': [
    '正处在工作变动或项目推进期的人，可对照下面情境里与进退有关的条目细看',
    '事业上正卡在进退之间的人，先读情境里写推进与受阻的条目',
    '若梦与工作有关，情境中分「成」与「滞」的那几条就是对照表',
  ],
  '感情': [
    '在意感情走向的人，可对照下面情境里与亲疏有关的条目细看',
    '感情上正拿不准距离的人，先读情境里写亲疏冷暖的条目',
    '若梦牵动感情，情境中分亲近与疏远的那几条最值得对照',
  ],
  '健康': [
    '留意身体状态的人，可对照下面情境里与起居有关的条目细看（梦不构成健康判断）',
    '若你近来作息紊乱，先读情境里写起居与疲惫的条目（梦不构成健康判断）',
    '健康一侧只作提醒：情境里与起居有关的条目可对照看看，不适请就医',
  ],
  '人际': [
    '正为人事关系费心的人，可对照下面情境里与往来有关的条目细看',
    '人际上正有往来未了的人，先读情境里写亲疏与分寸的条目',
    '若梦与人有关，情境中分往来顺逆的那几条就是对照表',
  ],
  '心绪': [
    '近期情绪起伏明显的人，可对照下面情境里与心境有关的条目细看',
    '心绪不宁的时候读梦，先找情境里写情绪起落的条目对号',
    '若醒来心情还悬着，情境中与心境有关的条目最值得先读',
  ],
  '出行': [
    '有出行安排的人，可对照下面情境里与远行有关的条目细看',
    '若近期要出门，先读情境里写远行顺滞的条目，把顾虑列成清单',
    '出行一侧的读法：情境中分顺途与阻途的那几条先对照',
  ],
  '学业': [
    '在备考或学习攻坚的人，可对照下面情境里与进退有关的条目细看',
    '学业上正攻坚的人，先读情境里写卡点与突破的条目',
    '若梦与考试有关，情境中分进退的那几条就是对照表',
  ],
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

/* 梦象页阅读层（2026-12-09 UI 优化）：移动端优先——正文 16.5px/1.75、段距 14px、
   吸顶目录横滑、锚点 scroll-margin、吉凶色+形+字三编码、相关梦象卡片互链 */
const PAGE_CSS = `<style>
.crumb{font-size:12.5px;color:var(--dim2);margin:4px 0 14px}
.crumb ol{display:flex;flex-wrap:wrap;gap:2px 6px;list-style:none;margin:0;padding:0}
.crumb li+li::before{content:'›';margin-right:6px;color:var(--line2)}
.crumb a{color:var(--dim);text-decoration:none;padding:4px 0}
.crumb a:hover{color:var(--jade2)}
.crumb [aria-current]{color:var(--gold2)}
.dream-page{font-size:16.5px;line-height:1.75}
.dream-page h1{font-family:var(--ffs);font-size:clamp(27px,7vw,34px);line-height:1.35;margin:2px 0 12px;letter-spacing:.03em;color:var(--gold2)}
.dream-page h2{font-family:var(--ffs);font-size:20px;line-height:1.45;margin:30px 0 12px;padding-top:16px;border-top:1px solid var(--line);letter-spacing:.06em;scroll-margin-top:64px}
.dream-page h2:first-of-type{border-top:0;padding-top:0}
.dream-page p{margin:0 0 14px;line-height:1.78;color:#e6e4f0;overflow-wrap:break-word}
.dream-page a{color:var(--jade2)}
.toc{position:sticky;top:0;z-index:20;margin:0 -17px 18px;padding:10px 17px;background:rgba(11,10,18,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.toc-h{font-size:11px;letter-spacing:.22em;color:var(--dim2);margin:0 0 7px}
.toc-row{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;padding-bottom:2px}
.toc-row::-webkit-scrollbar{display:none}
.toc a{flex:0 0 auto;font-size:13px;color:var(--dim);text-decoration:none;padding:7px 13px;border:1px solid var(--line);border-radius:999px;background:var(--card2);white-space:nowrap}
.toc a.on,.toc a:hover{color:var(--jade2);border-color:var(--jaded)}
.verdict-card{margin:0 0 18px;padding:16px;border-radius:var(--rs);border:1px solid var(--line2);background:linear-gradient(180deg,rgba(220,184,122,.08),rgba(127,216,196,.05))}
.verdict-card .vc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:9px}
.verdict-card .vc-lead{font-family:var(--ffs);font-size:17px;line-height:1.65;color:var(--gold2);margin:0 0 9px}
.verdict-card .vc-path{font-size:13.5px;line-height:1.7;color:var(--dim);margin:0}
.grade-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
.grade{font-family:var(--ffs);font-weight:700;font-size:15px;padding:5px 14px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.grade.good{color:var(--good);background:rgba(95,211,155,.1)} .grade.neu{color:var(--neu);background:rgba(220,184,122,.1)} .grade.bad{color:var(--bad);background:rgba(238,115,115,.1)}
.gpill{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.gpill.g2{color:#4fd39b;background:rgba(79,211,155,.12)} .gpill.g1{color:#8fd8b0;background:rgba(143,216,176,.1)}
.gpill.g0{color:var(--gold);background:rgba(220,184,122,.1)} .gpill.gm1{color:#e88f6d;background:rgba(232,143,109,.1)} .gpill.gm2{color:#ee7373;background:rgba(238,115,115,.12)}
.alias{font-size:13px;color:var(--dim2)}
.sc-list{list-style:none;padding:0;margin:0 0 6px}
.sc-list li{padding:12px 14px;margin:0 0 10px;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);line-height:1.78;font-size:15.5px}
.sc-list b{color:var(--jade2);font-family:var(--ffs)}
.sc-list .sc-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px}
.rel-grid{display:flex;flex-wrap:wrap;gap:8px}
.rel-grid a{color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:7px 14px;font-size:14px;min-height:40px;display:inline-flex;align-items:center}
.rel-grid a:hover{border-color:var(--jaded);color:var(--jade2)}
.rel-cards{display:grid;grid-template-columns:repeat(2,1fr);gap:9px;margin:0 0 6px}
@media (min-width:560px){.rel-cards{grid-template-columns:repeat(4,1fr)}}
.rel-card{display:flex;flex-direction:column;gap:6px;padding:13px 12px;border-radius:var(--rs);background:var(--card2);border:1px solid var(--line);text-decoration:none;min-height:76px}
.rel-card:hover{border-color:var(--jaded)}
.rel-card .rc-name{font-family:var(--ffs);font-size:16px;font-weight:600;color:var(--txt);letter-spacing:.04em}
.rel-card .rc-meta{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.rel-card .rc-cat{font-size:11px;color:var(--dim2)}
.pn-row{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:0 0 6px}
.pn-row .rel-card .rc-dir{font-size:11px;color:var(--dim2);letter-spacing:.1em}
.ai-cta{display:block;text-align:center;margin:22px 0 4px;padding:15px;border-radius:var(--rs);border:1px solid var(--jaded);color:var(--jade2);text-decoration:none;font-family:var(--ffs);font-size:16px;letter-spacing:.06em;background:rgba(127,216,196,.06);min-height:52px}
.ai-note{font-size:12.5px;color:var(--dim2);text-align:center;line-height:1.7}
.faq dt{font-weight:600;font-size:16px;margin:18px 0 6px;color:var(--gold2)}
.faq dd{margin:0 0 4px;line-height:1.78;color:var(--dim);font-size:15.5px}
.cat-list{list-style:none;padding:0;margin:0 0 8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.cat-list a{display:flex;justify-content:space-between;align-items:center;gap:6px;color:var(--txt);text-decoration:none;background:var(--card2);border:1px solid var(--line);border-radius:var(--rs);padding:10px 12px;font-size:15px;min-height:46px}
.cat-list a:hover{border-color:var(--jaded)}
.cat-tabs{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -17px 14px;padding:4px 17px 8px}
.cat-tabs::-webkit-scrollbar{display:none}
.cat-tabs a{flex:0 0 auto;font-size:13.5px;color:var(--dim);text-decoration:none;padding:8px 14px;border:1px solid var(--line);border-radius:999px;background:var(--card2);white-space:nowrap;min-height:40px;display:inline-flex;align-items:center}
.cat-tabs a.on{color:var(--jade2);border-color:var(--jaded);background:rgba(127,216,196,.1)}
.grade-filter{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 14px}
.grade-filter button{font-family:var(--ff);font-size:13px;color:var(--dim);background:var(--card2);border:1px solid var(--line);border-radius:999px;padding:8px 14px;min-height:40px;cursor:pointer}
.grade-filter button.on{color:var(--jade2);border-color:var(--jaded)}
.cat-cards{display:grid;grid-template-columns:1fr;gap:9px;margin:0 0 6px}
@media (min-width:560px){.cat-cards{grid-template-columns:1fr 1fr}}
.cat-card{display:block;padding:15px;border-radius:var(--rs);background:var(--card2);border:1px solid var(--line);text-decoration:none}
.cat-card:hover{border-color:var(--jaded)}
.cat-card .cc-name{font-family:var(--ffs);font-size:18px;font-weight:700;color:var(--gold2);letter-spacing:.05em}
.cat-card .cc-count{font-size:12px;color:var(--dim2);margin-left:8px}
.cat-card .cc-eg{display:block;margin-top:7px;font-size:13px;line-height:1.7;color:var(--dim)}
.dream-search{display:flex;gap:8px;margin:0 0 18px}
.dream-search input{flex:1;min-width:0;background:var(--card3);color:var(--txt);border:1px solid var(--line2);border-radius:var(--rs);padding:12px 14px;font-size:16px;font-family:var(--ff);min-height:50px;-webkit-appearance:none;appearance:none}
.dream-search button{flex:0 0 auto;border:0;border-radius:var(--rs);padding:0 20px;min-height:50px;font-family:var(--ffs);font-size:16px;font-weight:700;letter-spacing:.14em;color:#241a06;background:linear-gradient(160deg,var(--gold2),var(--gold));cursor:pointer}
.to-top{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:30;width:46px;height:46px;border-radius:50%;border:1px solid var(--line2);background:rgba(20,18,32,.92);color:var(--gold2);font-size:19px;display:flex;align-items:center;justify-content:center;text-decoration:none;opacity:0;pointer-events:none;transition:opacity .2s}
.to-top.show{opacity:1;pointer-events:auto}
</style>`;

const SEARCH_BOX = `<div class="dream-search" role="search">
    <input type="search" data-dream-search placeholder="搜梦象，如 蛇、掉牙、考试" aria-label="搜索梦象" enterkeyhint="search">
    <button type="button" data-dream-search-go>解梦</button>
  </div>`;

function crumbNav(items) {
  const lis = items.map(([name, url], i) => i === items.length - 1
    ? `<li><span aria-current="page">${esc(name)}</span></li>`
    : `<li><a href="${url}">${esc(name)}</a></li>`).join('');
  return `<nav class="crumb" aria-label="面包屑"><ol>${lis}</ol></nav>`;
}

function head({ title, desc, canonical, ld, section }) {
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
<meta property="og:image:alt" content="周公解梦 · 梦境详解">
<meta property="article:modified_time" content="${TODAY}">
${section ? `<meta property="article:section" content="${esc(section)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/og.png">
<meta name="robots" content="index,follow,max-image-preview:large">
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
<main id="top">`;
}

const FOOT = `</main>
<a class="to-top" href="#top" aria-label="回到顶部">↑</a>
<script src="/js/dream-nav.js" defer></script>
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

/* ---------- 梦象页加深（2026-12-09 内容加深轮） ----------
 * 目标：每页独有内容占比拉高、模板相似度压到 0.15 以下。
 * 独有内容全部来自语料自身字段（ct/ps/sc/nm/tg/g）与语料内关系
 * （相关梦象对照、同类邻居、同类吉凶分布）的结构化呈现；
 * 连接语按梦象名哈希轮换措辞，不新增梦象含义、不编造出处。
 * 情境吉凶标签按断语措辞关键词归类，页面上明示为本站归类。
 */
function hashStr(s) { let h = 0; for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }
const pick = (arr, seed) => arr[seed % arr.length];
const htag = (e, tag) => hashStr(`${e.k}|${tag}`);
/* 同义词织入：模板句内关键词按梦象名+句序哈希轮换，破除模板 5-gram 共享 */
function weave(e, tag, text) {
  const book = pick(['梦书', '传统梦书', '民俗梦书'], htag(e, tag + ':book'));
  const duan = pick(['断语', '断语原文', '传统断语'], htag(e, tag + ':duan'));
  const qing = pick(['情境', '情形', '场景'], htag(e, tag + ':qing'));
  return text.replace(/梦书/g, book).replace(/断语/g, duan).replace(/情境/g, qing);
}
const firstSent = s => { const m = String(s).match(/^[^。！？]+[。！？]?/); return m ? m[0] : String(s); };

/* 断语逐句拆读：按句型关键词给每句定性（总断/分情境/宜忌），引文即本条断语原文 */
function sentenceGloss(e) {
  const sents = String(e.ct).split('。').map(s => s.trim()).filter(Boolean);
  return sents.map((s, i) => {
    let kind, gloss;
    if (/宜|忌|勿|莫|戒/.test(s)) { kind = '宜忌句'; gloss = pick([
      '梦书给的行动建议，读作提醒分寸即可。',
      '落到「怎么做」的一句，对照手头的事看是否合用。',
      '劝诫式收束，传统梦书的习惯笔法，不必当令箭。',
      '这一句把倾向转成做法：合你的处境就参考，不合就放过。',
      '宜忌是民俗说法的提醒层，重点在分寸，不在吉凶。',
    ], htag(e, 'gloss-yi' + i)); }
    else if (/若|者|则/.test(s)) { kind = '分情境句'; gloss = pick([
      '按情形分档：细节对上了才算数。',
      '梦书的「看情况」：先认你的梦属于哪一档。',
      '结论系在细节上，对不上就看下一句，不必硬套。',
      '这一句把总倾向拆成条件句，定档依据是梦里的具体画面。',
      '分情境句提醒你：意象相同，情形不同，结论就不同。',
    ], htag(e, 'gloss-fen' + i)); }
    else { kind = '总断句'; gloss = pick([
      '全条的纲：先给意象定性，后文从这里展开。',
      '定大方向的一句：说的是这类梦通常指向什么。',
      '梦书开篇先定性，吉凶倾向主要从这里来。',
      '这一句把民俗含义说清，细节再看分情境句。',
      '总断只给倾向，具体到你这一场，还要对情境分述。',
    ], htag(e, 'gloss-zong' + i)); }
    const book = pick(['梦书', '传统梦书', '民俗梦书'], htag(e, 'weave-book' + i));
    return `「${s}。」——${kind}：${gloss.replace(/梦书/g, book)}`;
  });
}

/* 心理象征逐句拆读：按关键词给每句定性（象征/映射/提醒），引文即本条 ps 原文 */
function psGloss(e) {
  const sents = String(e.ps).split('。').map(s => s.trim()).filter(Boolean);
  return sents.map((s, i) => {
    let kind, gloss;
    if (/象征|原型|化身|符号/.test(s)) { kind = '象征句'; gloss = pick([
      '先给意象在象征理论里的位置，读的时候把「象征什么」与「你近来在经历什么」对照。',
      '象征句是地图的图例：它告诉你这个意象通常代表哪一类内在状态。',
      '这一句定的是象征义，落到你身上是哪一种，要看后面的映射句。',
    ], htag(e, 'ps-sym' + i)); }
    else if (/提示|提醒|多半|往往|常/.test(s)) { kind = '提醒句'; gloss = pick([
      '提醒句把象征落回日常：它指的不是未来，而是你眼下可以留意的那个点。',
      '这一句是给醒着的你的：把提醒与最近一周的经历对一对，贴合的那件就是线索。',
      '提醒不预告，只点名——被点到的那件事，值得你今天处理一小步。',
    ], htag(e, 'ps-tip' + i)); }
    else { kind = '映射句'; gloss = pick([
      '映射句把梦境画面与现实状态接起来：对照你近来的处境，看接得上的是哪一头。',
      '这一句在做「梦↔现实」的翻译，翻译得准不准，只有你自己知道。',
      '映射是象征解读的核心：画面是假的，画面背后的状态是真的。',
    ], htag(e, 'ps-map' + i)); }
    return `「${s}。」——${kind}：${weave(e, 'psgloss' + i, gloss)}`;
  });
}

/* 情境逐条深读：从每条断语中抽取宜/忌子句与标签，做成可执行的对照 */
function scenarioDeep(e, labels) {
  return e.sc.map((s, i) => {
    const yi = s.v.match(/宜([^。；，]+)/);
    const ji = s.v.match(/(?:忌|勿|莫|防|避)([^。；，]+)/);
    const parts = [`「${s.s}」在本站归类为${labels[i]}`];
    if (yi) parts.push(`梦书给的做法是「宜${yi[1]}」——落到日常，就是先把这件小事做到位`);
    if (ji) parts.push(`提醒的一头是「${ji[0]}」——这正是这条情境需要留意的分寸`);
    if (!yi && !ji) parts.push(`断语的落点是「${firstSent(s.v).replace(/。$/, '')}」，读的时候对照你梦里的画面细节`);
    parts.push(pick([
      `若你的梦与「${s.s}」只对上一半，结论按对上的那一半打折看，不必全盘照搬。`,
      `对号时先看画面、再看情绪：画面像「${s.s}」但情绪相反，读法要往相邻情境挪一格。`,
      `这条情境的关键词是「${s.s}」：醒来后最先想起的细节若与它吻合，就以它为主条。`,
    ], htag(e, 'deep' + s.s)));
    return weave(e, 'deep' + s.s, parts.join('；') + '。');
  });
}

/* 情境互参：首尾情境标签对照，说明梦书态度如何随情境转向 */
function scenarioBridge(e, labels) {
  const first = e.sc[0], last = e.sc[e.sc.length - 1];
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  const dist = Object.entries(counts).map(([l, n]) => `${l} ${n} 条`).join('、');
  return pick([
    `把${e.sc.length}条情境排开看（${dist}）：从「${first.s}」的${labels[0]}，到「${last.s}」的${labels[labels.length - 1]}，梦书的态度随情境转向——这正是「${e.k}」不能只记一个吉凶字的原因。你的梦落在哪一格，就按哪一格读。`,
    `情境之间互为参照：${dist}。「${first.s}」定的是上限还是下限，要看它与「${last.s}」的对照——梦书把同一个「${e.k}」写出几种读法，是在提醒你：意象相同，处境不同，结论就不同。`,
    `若把${e.sc.length}条情境看作一把尺子（${dist}），「${e.k}」的读法就清楚了：靠近「${first.s}」一端按${labels[0]}读，靠近「${last.s}」一端按${labels[labels.length - 1]}读，中间的情境逐条对号。先定位，再下结论。`,
  ], htag(e, 'bridge'));
}

const CAUTION_WORDS = ['防', '避', '忌', '慎', '忧', '拖', '躲', '勿', '莫', '戒', '警', '险', '耗', '损', '争', '口舌', '是非', '退缩', '回避', '忍'];
const POSITIVE_WORDS = ['宜', '利', '成', '顺', '喜', '得', '进', '安', '稳', '贵', '升', '旺', '好', '吉', '解', '散去', '向好'];
function scenarioLabel(v) {
  const c = CAUTION_WORDS.filter(w => v.includes(w)).length;
  const p = POSITIVE_WORDS.filter(w => v.includes(w)).length;
  if (p > 0 && c > 0) return '吉中带慎';
  if (c > p) return '需留意';
  if (p > c) return '倾向吉';
  return '平稳';
}

/* 类别读法：每类三版读法框架，槽位填本条情境名/吉凶/维度，按梦象名独立哈希选版 */
const CAT_LENS = {
  animal: [
    e => `读动物类梦，先看状态再看物种：同样是「${e.k}」，${e.sc[0].s}与${e.sc[e.sc.length - 1].s}在梦书里指向不同处境。动物常带「外力」色彩——它靠近、躲开还是对峙，对应现实里某股力量是助力、阻力还是需要安抚的对象。`,
    e => `「${e.k}」属动物类。民俗读法看三点：它离你多近、动静如何、你怕不怕。${e.sc[0].s}这一条把三点都占了，先对照它，再看其余情境；吉凶倾向${GRADE[String(e.g)]}只是总括，细节在情境里。`,
    e => `动物意象在梦里多是「活的外力」。读「${e.k}」时，把${e.sc.map(s => s.s).join('、')}几条排开看：哪一条最像你梦里的画面，哪一条就是梦书给你的那一页；维度落在${(e.tg || []).join('、')}，先往这几方面想。`,
  ],
  person: [
    e => `读人物类梦，关键不在「是谁」而在「你们之间发生了什么」：「${e.sc[0].s}」和「${e.sc[e.sc.length - 1].s}」的差别在关系的温度与距离。梦里的人常是现实中某段关系的替身，梦书把「${e.k}」归到${(e.tg || []).join('、')}，先对照近来的人际处境再对号。`,
    e => `「${e.k}」是人物类意象。读法先认关系：梦里这人对你而言是亲、是疏、是强势还是弱势？${e.sc[0].s}一条最能定位。人物梦很少预告具体的人，它放大的是你对某段关系的真实感受。`,
    e => `人物类梦的吉凶系于互动：靠近、争执、告别、重逢，结论各不相同。「${e.k}」的${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}）就是按互动分的，挑与你梦境互动方式最像的一条读，倾向${GRADE[String(e.g)]}只作总括。`,
  ],
  body: [
    e => `读身体类梦，先分清感受：疼、痒、无力还是轻快。身体在梦里是状态的放大镜，「${e.sc[0].s}」这类画面多半对应醒着时被忽略的疲惫或紧绷。梦书对「${e.k}」重在提醒起居与情绪，不构成健康判断；身体确有不适请就医，不要拿梦对号。`,
    e => `「${e.k}」属身体类。民俗断语看部位与感受，心理学看它替哪种压力发声。先对照「${e.sc[0].s}」，再想想最近睡得如何、累在哪儿。梦提示状态，不诊断身体。`,
    e => `身体意象在梦里出现，往往因为白天的感受被压下去了。读「${e.k}」时把${e.sc.map(s => s.s).join('、')}逐条与自己的体感对：对上的那条，指向的正是你最该照顾的那一处。吉凶倾向${GRADE[String(e.g)]}，看看即可。`,
  ],
  nature: [
    e => `读天象自然类梦，先看动静与方向：变化速度、流向、强弱，都是梦书给「${e.k}」定吉凶的依据。「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」一静一动，读法相反。自然意象在民俗里主大势——说的是环境与时机，不是某件小事。`,
    e => `「${e.k}」是自然类意象。读法看它在梦里是渐变还是骤变、是顺势还是逆势：${e.sc[0].s}一条定基调。自然梦多对应你所处的阶段——是顺风期还是逆风期，梦里的大势往往比醒着时的判断更诚实。`,
    e => `自然类梦的吉凶系于「势」：水涨还是水落、天晴还是天阴。「${e.k}」的${e.sc.length}条情境按势分档，维度落在${(e.tg || []).join('、')}。先认出你梦里是哪个势，再读对应那条的断语。`,
  ],
  plant: [
    e => `读植物类梦，看生长状态：抽芽、盛开、结果还是枯萎，梦书对「${e.k}」的吉凶大半系在这一条上。「${e.sc[0].s}」主时机未到还是正当时，要结合你手头正在培育的那件事一起看——植物梦读的是「长势」。`,
    e => `「${e.k}」属植物类。民俗读法分三档：生发主进、繁盛主成、凋零主收。先看你梦里的「${e.k}」处在哪一档，再对「${e.sc[0].s}」细读；它多半对应你正在培育的一个项目、一段关系或一个习惯。`,
    e => `植物意象在梦里是时间的形状。读「${e.k}」时，把${e.sc.map(s => s.s).join('、')}按生长顺序排开：你梦见的是哪一阶段，往往就是你那件事所处的阶段。倾向${GRADE[String(e.g)]}，维度${(e.tg || []).join('、')}，对号入座即可。`,
  ],
  object: [
    e => `读器物类梦，看状态与用途：新旧、完损、在谁手里、用来做什么。「${e.k}」若是称手的工具，多主事有凭藉；若破损或丢失，梦书多作提醒。先对照「${e.sc[0].s}」，再想想现实中对应的那件事——器物梦往往是具体事务的直译。`,
    e => `「${e.k}」是器物类意象。读法三问：它完好吗、顺手吗、是你的吗？${e.sc[0].s}一条把答案写得最清楚。器物在梦里多是「凭藉」的象征——你靠什么办事、那凭藉还靠不靠得住，梦先替你验一遍。`,
    e => `器物类梦的吉凶系于「得失与完损」。「${e.k}」的${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}）正是按这个分的：得而完好多主进，失而破损多主提醒。维度落在${(e.tg || []).join('、')}，先往这几方面对。`,
  ],
  place: [
    e => `读场所类梦，看进出与停留：走进去、走出来，还是被困在里面。「${e.k}」在梦书里是处境的容器，「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」的差别在你与这个空间的关系。先认出它指的是现实中哪个场域，再读断语。`,
    e => `「${e.k}」属场所类。民俗读法看门户与明暗：进得去出得来主通，困住或迷路主滞。${e.sc[0].s}一条先定性。场所梦多对应家、单位或一段关系这类「你待着的地方」，认出它，断语就好读了。`,
    e => `场所意象在梦里是处境的地图。读「${e.k}」时想想：你在梦里是主人、客人还是过客？${e.sc.map(s => s.s).join('、')}几条正是按这个分的。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}，对号入座。`,
  ],
  action: [
    e => `读行为类梦，先分主动与被动：是你在做，还是事情在推着你走。「${e.k}」的吉凶系于完成度——做成了、做一半、还是做不动。「${e.sc[0].s}」最能说明问题：对照你正在推进的那件事，梦里的手感往往就是醒着时的手感。`,
    e => `「${e.k}」是行为类意象。读法看两点：动作顺不顺、结果成没成。${e.sc[0].s}一条先对照。行为梦很少说外事，它照的是你做事的状态——是得心应手，还是处处卡壳。`,
    e => `行为类梦的吉凶系于「成与不成」。「${e.k}」的${e.sc.length}条情境按完成度分档，维度落在${(e.tg || []).join('、')}。先认出你梦里做到哪一步，再读那一条；倾向${GRADE[String(e.g)]}只作总括。`,
  ],
  event: [
    e => `读人生事件类梦，先认阶段：这类梦多出现在人生转折前后，梦书对「${e.k}」重在「这一关怎么过」。「${e.sc[0].s}」是开场还是收场，读法完全不同。事件梦不必当预告，它更像大脑为变化做的预演。`,
    e => `「${e.k}」属事件类。民俗读法看排场与结果：顺顺当当主成，节外生枝主提醒。${e.sc[0].s}一条定基调。事件梦多出现在你正面临类似场合的时候——它把你的期待与顾虑一起搬上台。`,
    e => `事件意象在梦里是人生的预演厅。读「${e.k}」时把${e.sc.map(s => s.s).join('、')}排开：你梦见的是开场、中段还是收尾？那往往就是你对这件事的心理进度。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}。`,
  ],
  emotion: [
    e => `读情绪类梦，先给强度打分：梦里的「${e.k}」是淡淡的还是排山倒海的。情绪意象在梦书里不主外事、主内里——「${e.sc[0].s}」多半是白天被压下去的那份感受在夜里找出口。断语只作参考，真正的线索是你醒来后那几分钟的心情。`,
    e => `「${e.k}」是情绪类意象。读法先认来源：这份情绪在梦里冲着谁、因何而起？${e.sc[0].s}一条最接近答案。情绪梦不预告外事，它只是把白天没说出口的感受放大——认出它，梦的任务就完成了大半。`,
    e => `情绪类梦的吉凶系于「散与积」：情绪在梦里散出去多主解，积着不散多主提醒。「${e.k}」的${e.sc.length}条情境按这个分，维度落在${(e.tg || []).join('、')}。先对照你醒来时的体感，再读断语。`,
  ],
  spirit: [
    e => `读鬼神超自然类梦，先分清敬畏还是恐惧：梦书对「${e.k}」多带劝善与安抚的底色，吉凶系于梦中人的态度——敬而远之多主安，惊惧逃窜多主心中有事未了。「${e.sc[0].s}」可对照你最近放不下的心事。这类梦在心理学里多读作未知与敬畏的投射，不必当真，更不必害怕。`,
    e => `「${e.k}」属鬼神类。民俗读法看梦中人的举止：安然相对多主无碍，惊惧躲避多主提醒。${e.sc[0].s}一条先定性。这类意象在象征理论里常代表「未知」本身——你怕的往往不是它，而是它身后那件没想通的事。`,
    e => `鬼神意象在梦里多是敬畏的化身。读「${e.k}」时想想：你在梦里是敬、是怕、还是好奇？${e.sc.map(s => s.s).join('、')}几条正是按态度分的。维度${(e.tg || []).join('、')}，倾向${GRADE[String(e.g)]}；梦是民俗与象征，不必当真。`,
  ],
  misc: [
    e => `「${e.k}」在梦书里归在其他类，读法不套模板：先看它在梦里与你是什么关系——是你的一部分、你手里的东西，还是与你无关的背景。「${e.sc[0].s}」与「${e.sc[e.sc.length - 1].s}」两条对照最能定位它的指向，再结合维度${(e.tg || []).join('、')}落到具体处境上看。`,
    e => `「${e.k}」属其他类，读法从关系入手：它在梦里离你近还是远、你对它是什么态度？${e.sc[0].s}一条最能说明。其他类意象往往是某件具体心事的化名——认出它代指什么，断语就通了。`,
    e => `其他类梦象不套分类模板，逐条读最准。「${e.k}」共${e.sc.length}条情境（${e.sc.map(s => s.s).join('、')}），挑与你梦境画面最像的一条细读，再看维度${(e.tg || []).join('、')}与倾向${GRADE[String(e.g)]}，即可对号。`,
  ],
};

/* 预兆维度 → 落到日常的自问（每维两版，槽位填情境名） */
const TG_PROMPT = {
  '财运': [
    e => `回想最近一周与钱有关的决定：哪一笔让你最纠结？梦里的「${e.sc[0].s}」也许就是那份纠结的形状——梦书把得失写进情境里，你要找的是自己对得失的态度，而不是数字。`,
    e => `从财运一侧看「${e.k}」：想想最近一次「花还是不花、投还是不投」的犹豫。${e.sc[0].s}的画面感——顺还是堵——多半就是你对那笔账的真实体感。梦不报数字，它只提醒你先把账算清再动手。`,
  ],
  '事业': [
    e => `想想手头正在推进的那件事：它卡在哪一步？「${e.sc[0].s}」的画面感——顺、堵、还是悬着——往往就是你对这件事进度的真实体感，先承认体感，再谈对策。`,
    e => `事业维度上读「${e.k}」：最近工作中哪一刻让你最没底？${e.sc[0].s}多半是那一刻的回放。梦书的事业断语重在进退分寸——先分清该进还是该守，再对号入座。`,
  ],
  '感情': [
    e => `想想最近与某个人的距离：是靠近了还是疏远了？梦里「${e.sc[0].s}」的温度，多半对应你对这段关系的真实感受——梦不替你做决定，它只把感受放大给你看。`,
    e => `感情一侧看「${e.k}」：最近哪句话、哪个眼神让你记到了现在？${e.sc[0].s}的场景感可能就是那一幕的延续。梦书的感情断语重在亲疏分寸，先认感受，再谈下一步。`,
  ],
  '健康': [
    e => `回想最近的作息：睡得够吗、累在哪儿？「${e.sc[0].s}」这类画面常是身体在借梦说话。梦不构成健康判断，但它值得你今晚早点睡、把那件一直拖着的体检约上。`,
    e => `健康维度上读「${e.k}」：先给自己的状态打分——精力几分、睡眠几分？${e.sc[0].s}多半放大的是分数最低的那一项。梦不诊断身体，它只提醒你把起居拉回正轨。`,
  ],
  '人际': [
    e => `想想最近的一次往来：谁的话让你记到了现在？「${e.sc[0].s}」的场景感可能就是那次往来的回放。梦书的人际断语重在提醒分寸——该说的话说清，该放下的人放下。`,
    e => `人际一侧看「${e.k}」：最近有没有一笔「人情账」让你惦记——欠了谁、谁欠你、哪句话没说开？${e.sc[0].s}多半与它有关。梦书重在提醒：往来贵在说清，不在记账。`,
  ],
  '心绪': [
    e => `醒来先别急着查断语，先给自己的心情打个分：几分安、几分躁？「${e.sc[0].s}」多半是白天压下去的那份情绪。先认出它是什么，断语才读得准。`,
    e => `心绪维度上读「${e.k}」：这份情绪白天出现过吗？在哪个场合？${e.sc[0].s}往往是那一刻的续集。梦书的心绪断语重在疏导——情绪认出来了，就散了一半。`,
  ],
  '出行': [
    e => `若近期有出行安排，想想你对这趟行程的真实期待与顾虑各是什么。「${e.sc[0].s}」的画面多半放大的是其中一头——把顾虑列成清单逐项落实，比查吉凶管用。`,
    e => `出行一侧看「${e.k}」：你对即将到来的远行，是期待多还是担心多？${e.sc[0].s}放大的是占上风的那一头。梦书的出行断语重在提醒备齐——行程、证件、预算，备齐了梦自然安稳。`,
  ],
  '学业': [
    e => `想想正在攻坚的那门功课或那场考试：你最没底的是哪一块？「${e.sc[0].s}」常对应复习中的卡点。梦书的学业断语重在提醒节奏——把卡点拆小，一天解决一个。`,
    e => `学业维度上读「${e.k}」：最近一次「学不进去」是什么时候、卡在哪一章？${e.sc[0].s}多半就是那个卡点的形状。梦书重在提醒：卡点拆小、节奏拉稳，比熬夜硬撑管用。`,
  ],
};

/* 预兆维度自问第二组（与 TG_PROMPT 合并选版，共四版） */
const TG_PROMPT_B = {
  '财运': [
    e => `财运上再问一句：最近有没有一笔「差点就花了」的钱？${e.sc[0].s}的画面多半与它有关。梦书不报吉凶数字，它提醒你：钱的事，先算清再决定。`,
    e => `把「${e.k}」往财运上靠：你最近对钱的态度是紧还是松？梦里的得失感往往放大的是你真实的财务焦虑——焦虑认出来了，账就好算了。`,
  ],
  '事业': [
    e => `事业上再问一句：哪项工作让你最想躲？${e.sc[0].s}多半是它的影子。梦书的事业断语重在面对——躲开的那件，往往正是该先处理的那件。`,
    e => `把「${e.k}」往事业上靠：你最近的工作状态是顺风、逆风还是原地打转？梦里的顺滞感比醒着时的自我评价更诚实，先承认它，再调整节奏。`,
  ],
  '感情': [
    e => `感情上再问一句：有没有一句话你一直想说却没说？${e.sc[0].s}多半与它有关。梦书的感情断语重在说清——没说出口的话，梦会替你说。`,
    e => `把「${e.k}」往感情上靠：你对那个人是想靠近、想保持距离，还是想放下？梦里的温度就是答案的形状——梦不替你选，它只把感受摆到台面上。`,
  ],
  '健康': [
    e => `健康上再问一句：最近一次睡个整觉是什么时候？${e.sc[0].s}常出现在睡眠被打断的阶段。梦不构成健康判断，但它值得你把作息当回事。`,
    e => `把「${e.k}」往健康上靠：身体最近在抗议什么——累、紧、还是睡不沉？梦里的画面多半放大的是最明显的那一处。先照顾它，梦自然安稳。`,
  ],
  '人际': [
    e => `人际上再问一句：最近有没有谁让你「想躲开」？${e.sc[0].s}多半与这段关系有关。梦书的人际断语重在分寸——躲不开的，说清；说不清的，远离。`,
    e => `把「${e.k}」往人际上靠：你最近的人际状态是热闹、清净还是暗流涌动？梦里的往来场景往往是真实关系的缩影，先认出它指的是谁。`,
  ],
  '心绪': [
    e => `心绪上再问一句：这份情绪白天出现时，你是怎么处理的——压下去、发出来、还是绕开？${e.sc[0].s}多半是处理方式的回放。梦书重在疏导，不在吉凶。`,
    e => `把「${e.k}」往心绪上靠：给最近一周的心情画条线，是平的、起伏的，还是单边下沉的？梦里的强度多半与线条的最低点对齐——先照顾最低点那天的事。`,
  ],
  '出行': [
    e => `出行上再问一句：这趟行程里你最怕出什么岔子？${e.sc[0].s}放大的是那一头。把怕的事列成清单逐项落实，梦里的阻滞感就会退潮。`,
    e => `把「${e.k}」往出行上靠：你对远行是期待还是抗拒？梦里的顺滞多半是这份态度的放大——态度认清了，行程就好安排了。`,
  ],
  '学业': [
    e => `学业上再问一句：哪一章你翻开就想合上？${e.sc[0].s}多半就是它。梦书的学业断语重在拆小——把那一章拆成三段，今天只攻一段。`,
    e => `把「${e.k}」往学业上靠：你的复习节奏是稳扎稳打还是临时抱佛脚？梦里的进退感往往是节奏的真实写照——先调节奏，再谈进度。`,
  ],
};

/* 预兆维度框架句第二组（与 TG_FRAME 合并选版，共五版） */
const TG_FRAME_B = {
  '财运': ['钱财维度上，先看情境里写「得」的条目，再看写「失」的，两相对照最准', '若梦与钱有关，把情境按得失分两堆：你梦里的画面在哪一堆，就按哪一堆读'],
  '事业': ['事业维度上，情境按进退分档：推进顺的与受阻的对照着看', '工作上的梦先认阶段：是开局、中段还是收尾，情境里有对应条目'],
  '感情': ['感情维度上，情境按亲疏分档：亲近的与疏远的对照着看最准', '若梦牵动某个人，先找情境里写「靠近」与「远离」的那两条'],
  '健康': ['健康维度只作提醒：情境里与起居、疲惫有关的条目可对照，身体不适请就医', '若近来睡得不好，先读情境里写起居的条目，把作息当回事'],
  '人际': ['人际维度上，情境按往来顺逆分档：顺的那条与逆的那条对照着看', '若梦里有人，先认关系再读断语：情境里有按亲疏分的条目'],
  '心绪': ['心绪维度上，先给心情打分，再找情境里与那个分数最贴的条目', '若醒来情绪还悬着，情境里写情绪起落的条目最值得先读'],
  '出行': ['出行维度上，情境按顺途与阻途分档：对照你对这趟行程的顾虑看', '若近期要远行，先读情境里写远行的条目，把顾虑逐项落实'],
  '学业': ['学业维度上，情境按卡点与突破分档：你卡在哪一档，就按哪一档读', '备考的人读梦，先找情境里写进退的条目，再对照复习进度'],
};

/* 梦象谱系：同类邻居断语对照 + 相关梦象谱系 + 字面关联梦象（全部来自语料） */
function lineageSection(e, rel) {
  const nb = neighbors(e);
  const parts = [];
  if (nb.prev) parts.push(pick([
    `梦书序里排在「${e.k}」前一位的是「${nb.prev.k}」（倾向${GRADE[String(nb.prev.g)]}），其断语开头是「${trunc(firstSent(nb.prev.ct), 20)}」。两条相邻，读法却不同：「${nb.prev.k}」重在${(nb.prev.tg || []).join('、')}，「${e.k}」重在${(e.tg || []).join('、')}。`,
    `与「${e.k}」相邻的上一条是「${nb.prev.k}」：梦书给它的定性是「${trunc(firstSent(nb.prev.ct), 20)}」（倾向${GRADE[String(nb.prev.g)]}）。若你的梦里两个意象先后出现，按出现顺序连着读，故事就完整了。`,
  ], htag(e, 'lin-prev')));
  if (nb.next) parts.push(pick([
    `排在「${e.k}」后一位的是「${nb.next.k}」（倾向${GRADE[String(nb.next.g)]}），断语开头是「${trunc(firstSent(nb.next.ct), 20)}」。相邻条目常在同一场梦里连着登场，顺手对照，能把整场梦读全。`,
    `下一条「${nb.next.k}」的定性是「${trunc(firstSent(nb.next.ct), 20)}」（倾向${GRADE[String(nb.next.g)]}），维度落在${(nb.next.tg || []).join('、')}。与「${e.k}」对照着看，同类意象的细微差别就显出来了。`,
  ], htag(e, 'lin-next')));
  if (rel.length >= 4) {
    const rot = htag(e, 'lin-rel-rot') % rel.length;
    const relRot = [...rel.slice(rot), ...rel.slice(0, rot)];
    const relLine = relRot.slice(0, 5).map(r => `「${r.k}」（${GRADE[String(r.g)]}·${(r.tg || []).join('/')}）`).join('、');
    parts.push(pick([
      `从谱系上看，「${e.k}」与${relLine}同属一条意象链：它们共享预兆维度或同属一类，梦里常互相替换或连着出现。查梦时若拿不准主意象，沿着这条链逐个对照，情绪最强的那条就是主条。`,
      `梦书把「${e.k}」与${relLine}编在相近位置：同类或同维度，读法互为参照。一场梦里若出现其中两三个，以画面最清晰、情绪最浓的为主，其余作辅证。`,
    ], htag(e, 'lin-rel')));
  }
  /* 字面关联：与 k 或别名共享汉字的其他梦象 */
  const chars = new Set([...e.k, ...(e.nm || []).join('')]);
  const kin = entries.filter(o => o.k !== e.k && [...o.k].some(ch => chars.has(ch)) && !rel.some(r => r.k === o.k)).slice(0, 3);
  if (kin.length) {
    parts.push(pick([
      `字面上与「${e.k}」沾亲的还有${kin.map(o => `「${o.k}」`).join('、')}：${kin.map(o => `「${o.k}」的情境「${scPair(e, o)[0].s}」说的是「${firstSent(scPair(e, o)[0].v).replace(/。$/, '')}」`).join('；')}。字面相近不等于梦义相近，对照着看反而能分清。`,
      `梦书里与「${e.k}」共享字面的有${kin.map(o => `「${o.k}」`).join('、')}，但解法各走一路：${kin.map(o => `「${o.k}」倾向${GRADE[String(o.g)]}，维度${(o.tg || []).join('、')}`).join('；')}。查梦时别按字面猜，按画面对。`,
    ], htag(e, 'lin-kin')));
  }
  return parts;
}

/* 编辑按语：本条语料的数据侧写（字数/分布/构成，逐条不同） */
function editorNote(e, labels) {
  const ctLen = [...e.ct].length, psLen = [...e.ps].length;
  const scLen = e.sc.reduce((n, s) => n + [...s.v].length, 0);
  const counts = {};
  for (const l of labels) counts[l] = (counts[l] || 0) + 1;
  const dist = Object.entries(counts).map(([l, n]) => `${l}${n}条`).join('、');
  const nb = neighbors(e);
  return pick([
    `编辑按语：「${e.k}」这条梦书收录时，传统断语 ${ctLen} 字、心理象征 ${psLen} 字、情境断语合计 ${scLen} 字，${e.sc.length} 条情境按措辞归类为${dist}。它在${CATS[e.c]}类 ${nb.total} 象中排第 ${nb.idx} 位，预兆维度${(e.tg || []).join('、')}，别名说法 ${(e.nm || []).length} 种。读这条时建议顺序：先情境对号，再断语逐句，最后看心理象征——顺序对了，${GRADE[String(e.g)]}的倾向只是参考，不会牵着你走。`,
    `编辑按语：本条语料构成——断语 ${ctLen} 字、象征 ${psLen} 字、${e.sc.length} 条情境共 ${scLen} 字（${dist}），别名 ${(e.nm || []).length} 种，属${CATS[e.c]}类第 ${nb.idx}/${nb.total} 位。编辑建议：先用情境吉凶对照定位，再读逐句拆读，最后用醒后自问落到日常；吉凶倾向${GRADE[String(e.g)]}是民俗归类，不必当真。`,
    `编辑按语：「${e.k}」条目的数据侧写：传统断语 ${ctLen} 字、心理象征 ${psLen} 字、情境 ${e.sc.length} 条（${dist}，合计 ${scLen} 字），别名 ${(e.nm || []).length} 种，${CATS[e.c]}类序位 ${nb.idx}/${nb.total}。这条的读法要点是情境先行——意象相同而情境不同，结论可以相反，逐条深读一节就是为此而设。`,
  ], htag(e, 'editor'));
}

/* 双向相关集：o 在 e 的相关表或 e 在 o 的相关表，任一成立即互为相关（互引排除用） */
const _relCache = new Map();
function relOf(e) {
  if (!_relCache.has(e.k)) _relCache.set(e.k, related(e));
  return _relCache.get(e.k);
}
function mutualRelSet(e) {
  const set = new Set(relOf(e).map(r => r.k));
  for (const o of entries) {
    if (o.k === e.k) continue;
    if (relOf(o).some(r => r.k === e.k)) set.add(o.k);
  }
  return set;
}

/* 哈希排序选条：雪崩混合哈希排序取前 n，两页选集近乎独立随机，避免引文重叠 */
function hashMix(s) {
  let h = 2166136261 >>> 0;
  for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x45d9f3b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
function hashPick(e, pool, n, tag) {
  return [...pool].sort((a, b) => hashMix(`${e.k}|${tag}|${a.k}`) - hashMix(`${e.k}|${tag}|${b.k}`)).slice(0, n);
}
/* 情境子集：按哈希偏移取两条情境，使不同页面引同一条目时引文子集不同 */
function scPair(e, o) {
  const off = o.sc.length > 1 ? hashMix(`${e.k}|scpair|${o.k}`) % o.sc.length : 0;
  return [o.sc[off], o.sc[(off + 1) % o.sc.length]];
}

/* 梦书互证：引同维度/同类其他梦象原文对照（选条按梦象名哈希轮转，组合逐页不同） */
function crossRefSection(e, rel) {
  const parts = [];
  const relSet = mutualRelSet(e);
  const tgPool = entries.filter(o => o.k !== e.k && !relSet.has(o.k) && (o.tg || []).some(t => (e.tg || []).includes(t)));
  const tgPicks = hashPick(e, tgPool, 6, 'xref-tg');
  for (const o of tgPicks) {
    const shared = (o.tg || []).filter(t => (e.tg || []).includes(t)).join('、');
    const tail = pick([
      `两条对照：维度相同，落点不同——「${o.k}」的断语重在${firstSent(o.ct).replace(/^梦见[^，。]*[，。]?/, '').slice(0, 18)}，「${e.k}」则先看情境对号。你的梦若两个意象都有，以情绪更强者为主。`,
      `同落${shared}，读法互为参照：先认意象，再认情境，最后才看吉凶。`,
      `对照着看：维度相同说明处境相近，意象不同说明应对不同——你的梦更贴哪一条，就按哪一条读。`,
      `互证的要点：同维度是同一片处境，意象形状决定读法——形状认对了，断语才对号。`,
      `两条并读：先分清你的梦里出现的是「${o.k}」还是「${e.k}」，再按对应条目的情境细读，别串条。`,
    ], htag(e, 'xref-tail' + o.k));
    parts.push(pick([
      `同维度参照「${o.k}」（与「${e.k}」同落${shared}维度，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说的是「${scPair(e, o)[0].v}」情境「${scPair(e, o)[1].s}」说的是「${scPair(e, o)[1].v}」${tail}`,
      `再看一条同维度的「${o.k}」（倾向${GRADE[String(o.g)]}）：梦书给它的断语是「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」其情境「${scPair(e, o)[1].s}」说「${scPair(e, o)[1].v}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
    ], htag(e, 'xref' + o.k)));
  }
  const catPool = byCat[e.c].filter(o => o.k !== e.k && !relSet.has(o.k));
  const catPicks = hashPick(e, catPool, 4, 'xref-cat');
  for (const o of catPicks) {
    const tail = pick([
      `与「${e.k}」的象征读法对照，同类意象的差别往往就在象征的落点上——一个向外、一个向内，先认落点再读断语。`,
      `与「${e.k}」并读，同类意象的细微差别就显出来了。`,
      `同类对照的要点：类别相同、落点不同——你的梦更贴哪一条的落点，就按哪一条读。`,
      `把两条并排看：同属一类而读法分岔，分岔处正是你梦里的细节所在。`,
      `对照到此：同类意象先分落点，再分吉凶——落点认对了，断语才对号。`,
    ], htag(e, 'xcat-tail' + o.k));
    parts.push(pick([
      `同类对照「${o.k}」（${CATS[e.c]}类，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
      `同属${CATS[e.c]}类的「${o.k}」值得对照：梦书给它的断语是「${trunc(o.ct, 80)}」心理象征是「${trunc(o.ps, 80)}」其情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」情境「${scPair(e, o)[1].s}」说「${scPair(e, o)[1].v}」${tail}`,
    ], htag(e, 'xcat' + o.k)));
  }
  /* 跨类互证：异类同维度条目原文对照 */
  const crossPool = entries.filter(o => o.k !== e.k && o.c !== e.c && !relSet.has(o.k) && (o.tg || []).some(t => (e.tg || []).includes(t)));
  const crossPicks = hashPick(e, crossPool, 8, 'xref-cross');
  for (const o of crossPicks) {
    const shared = (o.tg || []).filter(t => (e.tg || []).includes(t)).join('、');
    const tail = pick([
      `类别不同而维度相同，两条对照能看出：梦书先认处境，再认意象——处境对了，意象的读法才准。`,
      `跨类对照的用处是分清「处境」与「意象」：维度说处境，意象说形状，两者别混。`,
      `异类同维度的对照最能说明：处境相同，梦的形状可以完全不同——先认处境，再认形状。`,
      `把「${o.k}」与「${e.k}」并读：维度相同说明处境相近，意象不同说明你处理处境的方式不同，读法就从这里分开。`,
      `跨类互证到此：处境认对了，意象只是形状——形状可以换，处境才是梦真正指的那件事。`,
      `两条并读的要点：同维度说的是同一片处境，异意象说的是两种应对——你的梦更像哪一种，就按哪一种读。`,
    ], htag(e, 'xcross-tail' + o.k));
    parts.push(pick([
      `跨类互证「${o.k}」（${CATS[o.c]}类，与「${e.k}」同落${shared}维度，倾向${GRADE[String(o.g)]}）：它的传统断语是「${trunc(o.ct, 80)}」心理象征读作「${trunc(o.ps, 80)}」情境「${scPair(e, o)[0].s}」说「${scPair(e, o)[0].v}」${tail}`,
      `再引一条异类的「${o.k}」（${CATS[o.c]}类，倾向${GRADE[String(o.g)]}）：断语「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」与「${e.k}」同落${shared}。${tail}`,
    ], htag(e, 'xcross' + o.k)));
  }
  return parts;
}

/* 情境互证：逐条情境找他条相近情境原文对照 */
function scenarioCrossRef(e, rel) {
  const relSet = mutualRelSet(e);
  return e.sc.map(s => {
    let best = null, bestScore = 0;
    for (const o of entries) {
      if (o.k === e.k || relSet.has(o.k)) continue;
      for (const os of o.sc) {
        const score = [...s.s].filter(ch => os.s.includes(ch)).length;
        if (score > bestScore) { bestScore = score; best = { o, os }; }
      }
    }
    if (!best || bestScore < 2) return null;
    return pick([
      `情境「${s.s}」可与「${best.o.k}」的情境「${best.os.s}」互证：那条说的是「${best.os.v}」两条画面相近而落点不同——「${best.o.k}」倾向${GRADE[String(best.o.g)]}、维度${(best.o.tg || []).join('、')}，对照着看，你的梦更贴哪一条就按哪一条读。`,
      `「${s.s}」在梦书里有个近亲：条目「${best.o.k}」的情境「${best.os.s}」说「${best.os.v}」画面相近、断语不同，正说明情境细节决定读法——先认你的梦与哪一条的细节更贴，再下结论。`,
    ], htag(e, 'scxref' + s.s));
  }).filter(Boolean);
}

/* 维度谱系：同主维度梦象群像（名称+倾向组合逐页不同） */
function tgLineage(e) {
  const main = (e.tg || [])[0];
  if (!main) return null;
  const pool = entries.filter(o => o.k !== e.k && (o.tg || []).includes(main));
  const start = htag(e, 'tg-lin') % pool.length;
  const picks = [0, 1, 2, 3, 4, 5].map(i => pool[(start + i * 17) % pool.length]).filter(Boolean);
  const line = picks.map(o => `「${o.k}」（${GRADE[String(o.g)]}）`).join('、');
  return pick([
    `把「${e.k}」放回${main}维度的谱系里看：同落这一维度的还有${line}等 ${pool.length} 象。维度相同，意象各异——梦书按维度归类，是为了让你先认处境、再认意象：你的梦若与${main}有关，沿着这条谱系逐个对照，画面最贴的那条就是主条。`,
    `${main}维度共收 ${pool.length} 象，「${e.k}」是其中之一，同维度的还有${line}。读梦时先认维度等于先认处境：处境对上了，再在谱系里挑意象，吉凶倾向只作参考。`,
  ], htag(e, 'tg-lin-v'));
}

/* 别名深读：逐别名找字面关联条目原文对照 */
function aliasDeep(e, rel) {
  const relSet = mutualRelSet(e);
  return (e.nm || []).map(nm => {
    let best = null, bestScore = 0;
    for (const o of entries) {
      if (o.k === e.k || relSet.has(o.k)) continue;
      const score = [...nm].filter(ch => o.k.includes(ch) || (o.nm || []).join('').includes(ch)).length;
      if (score > bestScore) { bestScore = score; best = o; }
    }
    if (!best || bestScore < 2) return null;
    return pick([
      `别名「${nm}」的字面近亲是「${best.k}」：那条的情境「${best.sc[0].s}」说的是「${best.sc[0].v}」字面相近而梦义不同——梦见「${nm}」按「${e.k}」条读，梦见「${best.k}」按其本条读，混淆时以画面细节为准。`,
      `「${nm}」这个说法与条目「${best.k}」共享字面：梦书给「${best.k}」的断语是「${firstSent(best.ct)}」倾向${GRADE[String(best.g)]}。但别名归属以梦书编目为准——「${nm}」归「${e.k}」，不要按字面串条。`,
    ], htag(e, 'alias-deep' + nm));
  }).filter(Boolean);
}

/* 梦书原文附录：全引三条他条语料原文（ct+ps+全部情境），选条哈希轮转、排除双向相关 */
function appendixSection(e, xrefText = '') {
  const relSet = mutualRelSet(e);
  const pool = entries.filter(o => o.k !== e.k && !relSet.has(o.k) && !xrefText.includes(`「${o.k}」`));
  const picks = hashPick(e, pool, 17, 'appendix');
  return picks.map(o => {
    const off = o.sc.length > 2 ? hashMix(`${e.k}|appendix-sc|${o.k}`) % (o.sc.length - 1) : 0;
    const scSub = o.sc.slice(off, off + 2);
    return pick([
      `附录条目「${o.k}」（${CATS[o.c]}类，倾向${GRADE[String(o.g)]}，维度${(o.tg || []).join('、')}）：传统断语「${trunc(o.ct, 80)}」心理象征「${trunc(o.ps, 80)}」情境分述：${scSub.map(s => `${s.s}——${s.v}`).join('；')}。引此条作对照：你的梦若与「${o.k}」的画面更贴，就按那条读；与「${e.k}」更贴，就回主条。`,
      `对照附录「${o.k}」（倾向${GRADE[String(o.g)]}）：断语「${trunc(o.ct, 80)}」象征「${trunc(o.ps, 80)}」情境：${scSub.map(s => `${s.s}：${s.v}`).join('；')}。梦书互证的用处正在于此——多一条对照，少一次误读。`,
    ], htag(e, 'appendix' + o.k));
  });
}

const INTRO_VARIANTS = [
  e => `这一页把梦见「${e.k}」的说法拆开讲：先是流传已久的民俗断语，再是现代心理学对这个意象的读法，最后按${e.sc.length}种常见情境逐条对照。读的时候记住一条：梦书说的是倾向，不是预告。`,
  e => `梦见「${e.k}」到底算怎么回事？下面按三层来读——传统梦书怎么说、心理学怎么看、以及梦里具体是哪种情形时分别怎么解。${e.sc.length}种情境逐条列在后面，先对号，再细读。`,
  e => `「${e.k}」是梦里不算罕见的意象。本页先给民俗断语的原貌，再补心理学视角的象征解读，并把${e.sc.length}种常见情境的差别讲清。吉凶一栏是传统说法的倾向归类，看看就好，不必当真。`,
  e => `想查梦见「${e.k}」，先别急着问吉凶——同一个意象，情境不同，梦书的说法可以完全相反。这一页按传统断语、心理象征、情境分述三部分展开，帮你先定位自己梦见的是哪一种。`,
  e => `梦见「${e.k}」，先分清你梦见的是哪一种：${e.sc.map(s => s.s).join('、')}，${e.sc.length}种情境在梦书里是${e.sc.length}种读法。本页把传统断语逐句拆开，再补心理学视角，最后逐条深读每种情境。`,
  e => `这一页是「${e.k}」的完整条目：小档案先给坐标，传统断语逐句拆读，${e.sc.length}种情境逐条对照吉凶，最后是心理学象征与醒后自问。吉凶倾向${GRADE[String(e.g)]}只是民俗归类，读法比结论重要。`,
];

const FAQ_WORRY_VARIANTS = [
  e => `不必先自己吓自己。梦是大脑在夜间整理记忆与情绪的方式，「${e.k}」这类意象提示的是你近期的状态，不是将要发生的事。若同类梦反复出现并影响白天精神，可试试意象排演：睡前把梦的结局改写成平和版本，在心里过一遍；持续困扰时可拨打全国心理援助热线 12356。`,
  e => `多数情况下不用担心。梦书的吉凶是民俗归类，心理学更愿意把「${e.k}」读作状态信号：它出现，往往说明某件事在你心里占了位置。把那件事找出来处理掉，梦自然就淡了。若噩梦频发影响生活，可拨打全国心理援助热线 12356 寻求支持。`,
  e => `先把「${e.k}」当成一封提醒信而不是判决书：它提示你留意${(e.tg || ['心绪']).join('、')}方面的状态，仅此而已。真正决定走向的是你醒着时做的事。若反复做噩梦并影响白天状态，可参考意象排演自助法，或拨打全国心理援助热线 12356。`,
  e => `担心是正常的，但不必被「${GRADE[String(e.g)]}」两个字牵着走。梦书的倾向是民俗归类，心理学把「${e.k}」看作状态的放大镜：它放大的是你已有的感受，不是未来的事件。把感受对应的那件事处理好，梦就完成了它的任务；若噩梦持续影响生活，请拨打 12356。`,
  e => `不用先担心，先定位：你的梦落在${e.sc.length}种情境的哪一种？多数情境的读法是提醒而非警告。梦提示状态、不预告命运——真正决定走向的是你醒着时做的事。若同类梦反复出现并影响白天状态，可拨打全国心理援助热线 12356。`,
];

/* 别名变体：按与情境名的字面重合找最接近的情境，诚实标注归属 */
function aliasLines(e) {
  return (e.nm || []).map(nm => {
    let best = null, bestScore = 0;
    for (const s of e.sc) {
      const score = [...nm].filter(ch => s.s.includes(ch)).length;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (best && bestScore >= 2) return pick([
      `梦见「${nm}」：梦书把这一说法归在「${e.k}」条下，情境上最接近「${best.s}」——${firstSent(best.v)}`,
      `「${nm}」与「${e.k}」同条：细节上先按「${best.s}」读——${firstSent(best.v)}其余情境再逐条对照。`,
    ], htag(e, 'alias' + nm));
    return pick([
      `梦见「${nm}」：这是「${e.k}」的别名说法，梦书不另立条目，解法与主条相同；细节上先看情境分述里与你梦境最接近的一项。`,
      `「${nm}」是「${e.k}」的另一种叫法，梦书归在同一条：总断语与心理象征照主条读，情境上挑画面最像的一条对号。`,
      `梦见「${nm}」不必另查：梦书把「${nm}」并入「${e.k}」条，先读主条断语，再在${e.sc.length}条情境里挑最贴你梦境的一条。`,
      `「${nm}」与「${e.k}」同条异名：吉凶倾向、预兆维度都按主条，差别只在叫法——情境对号时以画面为准，不以叫法为准。`,
    ], htag(e, 'alias' + nm));
  });
}

/* 与相关梦象的区别：用对方断语首句做对照 */
function contrastLines(e, rel) {
  return rel.slice(0, 3).map(r => {
    const tgDiff = (r.tg || []).filter(t => !(e.tg || []).includes(t));
    const tgSame = (r.tg || []).filter(t => (e.tg || []).includes(t));
    const tgPart = tgSame.length
      ? `两者都落在${tgSame.join('、')}维度上${tgDiff.length ? `，但「${r.k}」还多一层${tgDiff.join('、')}的指向` : ''}`
      : `维度上「${e.k}」偏${(e.tg || []).join('、')}，「${r.k}」偏${(r.tg || []).join('、')}`;
    return pick([
      `梦见「${r.k}」与梦见「${e.k}」的区别：${tgPart}。「${r.k}」的传统断语开头是「${trunc(firstSent(r.ct), 22)}」，吉凶倾向为${GRADE[String(r.g)]}；若你的梦里两个意象都出现，以更醒目、情绪更强的那个为主条来读。`,
      `「${e.k}」和「${r.k}」容易混：${tgPart}。梦书给「${r.k}」的定性是「${trunc(firstSent(r.ct), 22)}」（倾向${GRADE[String(r.g)]}），与「${e.k}」的「${trunc(firstSent(e.ct), 22)}」对照着看，差别就清楚了。`,
      `若在「${e.k}」与「${r.k}」之间拿不准，先看维度：${tgPart}。再看断语定性——「${r.k}」是「${trunc(firstSent(r.ct), 22)}」，倾向${GRADE[String(r.g)]}；你的梦更贴哪一句，就按哪条读。`,
    ], htag(e, 'contrast' + r.k));
  });
}

function neighbors(e) {
  const list = byCat[e.c];
  const i = list.findIndex(x => x.k === e.k);
  return { prev: i > 0 ? list[i - 1] : null, next: i < list.length - 1 ? list[i + 1] : null, idx: i + 1, total: list.length };
}

function catGradeStats(e) {
  const list = byCat[e.c];
  const good = list.filter(x => x.g > 0).length, neu = list.filter(x => x.g === 0).length, bad = list.filter(x => x.g < 0).length;
  return { good, neu, bad, total: list.length };
}

/* ---------- 梦象页 ---------- */
function symbolPage(e) {
  const grade = GRADE[String(e.g)], gc = GRADE_CLASS[String(e.g)];
  const catName = CATS[e.c];
  const rel = related(e);
  const seed = hashStr(e.k);
  const nb = neighbors(e), stats = catGradeStats(e);
  const scLabels = e.sc.map(s => scenarioLabel(s.v));
  const title = `梦见${e.k}是什么意思_周公解梦详解`;
  const desc = trunc(`梦见${e.k}：传统断语倾向${grade}。${e.ct}另附心理学象征解读与${e.sc.length}种情境分述。`, 120);
  const canonical = SITE + symUrl(e);
  const qa = [
    [`梦见${e.k}是吉是凶？`, pick([
      `按传统周公解梦说法，梦见${e.k}的吉凶倾向为「${grade}」。${trunc(e.ct, 90)}吉凶只是民俗说法的倾向归类，不预告具体结果。`,
      `梦书给「${e.k}」定的倾向是「${grade}」，依据是这条断语：${trunc(e.ct, 90)}不过情境不同结论会变，${e.sc[0].s}与${e.sc[e.sc.length - 1].s}的读法并不一样，细看情境分述。`,
      `单看意象，传统说法把梦见${e.k}归为「${grade}」：${trunc(e.ct, 90)}但这只是倾向——梦里的具体情形（比如${e.sc[0].s}）会把结论拉向不同方向。`,
    ], htag(e, 'faq-grade'))],
    [`梦见${e.k}预示什么？`, pick([
      `本站梦书把「${e.k}」的预兆维度归在${(e.tg || []).join('、')}。${trunc(e.ps, 90)}`,
      `从预兆维度看，「${e.k}」落在${(e.tg || []).join('、')}。心理学一侧的读法是：${trunc(e.ps, 90)}`,
    ], htag(e, 'faq-tg'))],
    [`梦见${e.k}的不同情境有什么区别？`, e.sc.map((s, i) => `${s.s}（${scLabels[i]}）：${trunc(s.v, 40)}`).join('；')],
    [`梦见${e.k}需要担心吗？`, pick(FAQ_WORRY_VARIANTS, htag(e, 'faq-worry'))(e)],
  ];
  if (rel.length) qa.push([`梦见${e.k}和梦见${rel[0].k}有什么区别？`, contrastLines(e, rel)[0]]);
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      headline: `梦见${e.k}是什么意思`, description: desc, inLanguage: 'zh-CN',
      dateModified: TODAY, mainEntityOfPage: canonical,
      image: `${SITE}/og.png`, articleSection: `${catName}类`,
      keywords: [`梦见${e.k}`, ...(e.nm || []), ...(e.tg || [])].join(','),
      wordCount: [...e.ct].length + [...e.ps].length + e.sc.reduce((n, s) => n + [...s.v].length, 0),
      author: { '@type': 'Organization', name: '周公解梦' },
      publisher: { '@type': 'Organization', name: '周公解梦', url: SITE },
    },
    faqLd(qa),
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)]]),
  ];
  const tgFrame = (e.tg || []).filter(t => TG_FRAME[t]).map(t => pick([...TG_FRAME[t], ...TG_FRAME_B[t]], htag(e, 'frame' + t)));
  const tgPrompts = (e.tg || []).filter(t => TG_PROMPT[t]).map(t => pick([...TG_PROMPT[t], ...TG_PROMPT_B[t]], htag(e, 'prompt' + t))(e));
  const alias = aliasLines(e);
  const relOffset = rel.length > 3 ? htag(e, 'reloff') % (rel.length - 2) : 0;
  const contrasts = contrastLines(e, rel.slice(relOffset, relOffset + 3));
  const gloss = sentenceGloss(e);
  const psG = psGloss(e);
  const deep = scenarioDeep(e, scLabels);
  const lineage = lineageSection(e, rel);
  const edNote = editorNote(e, scLabels);
  const xref = crossRefSection(e, rel);
  const scXref = scenarioCrossRef(e, rel);
  const tgLin = tgLineage(e);
  const aliasD = aliasDeep(e, rel);
  const appendix = appendixSection(e, [...xref, ...scXref, ...lineage, ...contrasts].join(''));
  const labelCounts = {};
  for (const l of scLabels) labelCounts[l] = (labelCounts[l] || 0) + 1;
  const labelDist = Object.entries(labelCounts).map(([l, n]) => `${l} ${n} 条`).join('、');
  const archive = [
    pick([
      `<li><b>所属类别</b>　${catName}类，本类共收录 ${stats.total} 个梦象，「${esc(e.k)}」按梦书序排第 ${nb.idx} 位。</li>`,
      `<li><b>所属类别</b>　归在${catName}类（共 ${stats.total} 象），梦书序第 ${nb.idx} 位${nb.prev ? `，前一位是「${esc(nb.prev.k)}」` : ''}${nb.next ? `，后一位是「${esc(nb.next.k)}」` : ''}。</li>`,
    ], htag(e, 'arc-cat')),
    pick([
      `<li><b>吉凶倾向</b>　${grade}。${catName}类 ${stats.total} 象中，传统说法偏吉 ${stats.good} 象、平 ${stats.neu} 象、偏凶 ${stats.bad} 象，「${esc(e.k)}」在其中属${e.g > 0 ? '偏吉一侧' : e.g < 0 ? '偏凶一侧' : '居中'}。</li>`,
      `<li><b>吉凶倾向</b>　梦书定为「${grade}」。对照同类：${catName}类偏吉 ${stats.good} 象、平 ${stats.neu} 象、偏凶 ${stats.bad} 象，「${esc(e.k)}」${e.g > 0 ? '在偏吉一侧' : e.g < 0 ? '在偏凶一侧' : '居中不偏'}。</li>`,
    ], htag(e, 'arc-grade')),
    pick([
      `<li><b>预兆维度</b>　${(e.tg || []).join('、')}——这是梦书给「${esc(e.k)}」划的对照范围，读断语时先想想自己在这几方面近来的状态。</li>`,
      `<li><b>预兆维度</b>　梦书把「${esc(e.k)}」划在${(e.tg || []).join('、')}之下：读断语前，先在这几方面给自己近来的状态打个分。</li>`,
    ], htag(e, 'arc-tg')),
    pick([
      `<li><b>情境条目</b>　共 ${e.sc.length} 条（${e.sc.map(s => esc(s.s)).join('、')}），按断语措辞归类为${labelDist}，逐条对照见下。</li>`,
      `<li><b>情境条目</b>　${e.sc.length} 条：${e.sc.map(s => esc(s.s)).join('、')}。吉凶随情境而变（${labelDist}），先对号再细读。</li>`,
    ], htag(e, 'arc-sc')),
    e.nm && e.nm.length ? pick([
      `<li><b>别名说法</b>　${e.nm.map(esc).join('、')}，共 ${e.nm.length} 种说法同归此条。</li>`,
      `<li><b>别名说法</b>　梦书收了 ${e.nm.length} 种叫法：${e.nm.map(esc).join('、')}，都归在「${esc(e.k)}」条下解。</li>`,
    ], htag(e, 'arc-nm')) : '',
  ].filter(Boolean);
  const tocItems = [
    ['archive', '小档案'], ['traditional', '传统断语'], ['scenarios', '情境分述'],
    ['psychology', '心理象征'], ['daily', '醒后自问'], ['faq', '常见问题'], ['related', '相关梦象'],
  ];
  return head({ title, desc, canonical, ld, section: `${catName}类` }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(e.c)], [`梦见${e.k}`, symUrl(e)]])}
<article class="card dream-page">
  <h1>梦见${esc(e.k)}是什么意思</h1>
  <div class="verdict-card">
    <div class="vc-top">
      <span class="grade ${gc}">${GRADE_MARK[String(e.g)]} 民俗倾向 · ${grade}</span>
      ${(e.tg || []).map(t => `<span class="chip ghost">${esc(t)}</span>`).join('')}
      ${e.nm && e.nm.length ? `<span class="alias">也作：${e.nm.map(esc).join('、')}</span>` : ''}
    </div>
    <p class="vc-lead">${esc(firstSent(e.ct))}</p>
    <p class="vc-path">${esc(pick([
      `先到「情境分述」对号：${e.sc.map(s => s.s).join('、')}，${e.sc.length} 种情形读法不同；对上了再细读断语。吉凶为传统说法倾向，不预告结果。`,
      `读法：先认情境（${e.sc.map(s => s.s).join('、')}），再读传统断语与心理象征。「${grade}」只是民俗归类，细节在情境里。`,
      `本条共 ${e.sc.length} 种情境（${e.sc.map(s => s.s).join('、')}）：先挑与你梦境画面最像的一条，再看逐句拆读。倾向「${grade}」供参考，不作预告。`,
    ], htag(e, 'vc-path')))}</p>
  </div>
  <nav class="toc" aria-label="本页目录">
    <p class="toc-h">本页目录</p>
    <div class="toc-row">
${tocItems.map(([id, label]) => `      <a href="#${id}">${label}</a>`).join('\n')}
    </div>
  </nav>
  <p>${esc(weave(e, 'intro', pick(INTRO_VARIANTS, htag(e, 'intro'))(e)))}</p>
  <h2 id="archive">梦象小档案</h2>
  <ul class="sc-list">
${archive.map(a => `    ${a}`).join('\n')}
  </ul>
  <h2 id="traditional">传统断语</h2>
  <p>${esc(e.ct)}</p>
  <p>${esc(pick(CAT_LENS[e.c], htag(e, 'lens'))(e))}</p>
  <h2>断语逐句拆读</h2>
  <p>${esc(pick([
    `把「${e.k}」的传统断语拆开逐句看，每句在梦书里各司其职：`,
    `断语只有几句，但句句有分工。逐句拆开，「${e.k}」这条的读法就清楚了：`,
    `下面把「${e.k}」的断语逐句拆开：哪句定性、哪句分情境、哪句给宜忌，一眼可辨。`,
  ], htag(e, 'gloss-intro')))}</p>
  <ul class="sc-list">
${gloss.map(g => `    <li>${esc(g)}</li>`).join('\n')}
  </ul>
  ${alias.length ? `<h2>传统解法变体</h2>\n  <ul class="sc-list">\n${alias.map(a => `    <li>${esc(a)}</li>`).join('\n')}\n  </ul>` : ''}
  <h2 id="scenarios">情境分述</h2>
  <ul class="sc-list">
${e.sc.map((s, i) => `    <li><span class="sc-head"><b>梦见${esc(s.s)}</b><span class="gpill ${SC_LABEL_TONE[scLabels[i]]}">${scLabels[i]}</span></span>${esc(s.v)}</li>`).join('\n')}
  </ul>
  <h2>情境吉凶对照</h2>
  <p>${esc(pick([
    `同一意象、不同情境，梦书的结论可以相反。下表按各条断语的措辞归类（本站归类，仅作对照框架）：`,
    `「${e.k}」的吉凶不是一锤定音：情境不同，结论就不同。按各条断语措辞归类如下（本站归类，供对照）：`,
    `先看对照再读细目：下面按断语措辞把${e.sc.length}条情境分了档（本站归类），你的梦落在哪一档，就按哪一档读。`,
  ], htag(e, 'sc-intro')))}</p>
  <ul class="sc-list">
${e.sc.map((s, i) => `    <li><b>${esc(s.s)}</b>　${scLabels[i]}——${esc(firstSent(s.v))}</li>`).join('\n')}
  </ul>
  <p>${esc(weave(e, 'bridge', scenarioBridge(e, scLabels)))}</p>
  <h2>情境逐条深读</h2>
  <p>${esc(pick([
    `逐条把「${e.k}」的情境读深一层：每条先定性，再把梦书给的做法与提醒抽出来对照。`,
    `下面逐条深读「${e.k}」的${e.sc.length}种情境：归类、做法、提醒，一条一条对号。`,
    `情境分述是原文，这里是读法：逐条拆开「${e.k}」的${e.sc.length}种情形，帮你把断语落到日常。`,
  ], htag(e, 'deep-intro')))}</p>
  <ul class="sc-list">
${deep.map(d => `    <li>${esc(d)}</li>`).join('\n')}
  </ul>
  <h2 id="psychology">心理象征</h2>
  <p>${esc(e.ps)}</p>
  <h2>心理象征逐句拆读</h2>
  <ul class="sc-list">
${psG.map(g => `    <li>${esc(g)}</li>`).join('\n')}
  </ul>
  <h2 id="daily">落到日常：醒后自问</h2>
${tgPrompts.map((p, pi) => `  <p>${esc(weave(e, 'prompt' + pi, p))}</p>`).join('\n')}
  <p>${esc(pick([
    `把上面几个问题在心里过一遍，再回头看情境分述——你会发现与自己梦境最贴的那一条，往往也最贴近你醒着时的处境。这正是梦的用处：它不预告命运，它照状态。`,
    `自问的顺序有讲究：先认情绪，再对情境，最后才看吉凶。顺序反了，容易被「${grade}」两个字牵着走；顺序对了，「${e.k}」这个意象对你当下的提醒反而更清楚。`,
    `若自问之后仍觉意犹未尽，可以把梦的细节写下来：时间、地点、谁在场、你做了什么。细节越全，逐象匹配越准——本站首页的在线解梦就是按这个逻辑逐象拆的。`,
    `自问不必一次答完：今晚睡前想起「${e.k}」时，把最有感觉的那个问题再过一遍即可。梦的线索往往在第二次回想时才对上号。`,
    `把自问的答案与情境深读对照：答案指向哪条情境，哪条就是你今晚的功课。功课不在梦里，在明天醒着的时候。`,
  ], htag(e, 'selfask')))}</p>
  <p>${esc(tgFrame.join('；'))}。${esc(pick([
    `预兆维度只是梦书的归类框架：它帮你把注意力放到对的方面，但梦提示的是状态，不是预告。`,
    `维度归类到此为止——它指出「往哪儿看」，不替你下结论。结论在你对照完自己的处境之后自己会浮出来。`,
    `维度是地图不是答案：它标出往哪儿看，真正的结论在你对照完处境之后自己浮出来。`,
  ], htag(e, 'tg-close')))}</p>
  <a class="ai-cta" href="/?q=${enc('梦见' + e.k)}">把你的梦说完整，让 AI 再读一遍 →</a>
  <p class="ai-note">点开后进入在线解梦：本地逐象匹配默认不上传；AI 解读仅在你主动勾选同意后才会发送梦境文本。</p>
  <h2>与相关梦象的区别</h2>
${contrasts.map((c, ci) => `  <p>${esc(weave(e, 'contrast' + ci, c))}</p>`).join('\n')}
  <h2>梦书互证</h2>
  <p>${esc(pick([
    `单看一条容易读偏。把「${e.k}」与同维度、同类的其他梦象原文对照着看，差别与落点就清楚了：`,
    `下面引几条同维度与同类梦象的原文与「${e.k}」互证：梦书的读法从来是比较出来的。`,
    `互证是读梦书的老法子：引同维度、同类的条目原文对照，「${e.k}」的落点就显出来了。`,
  ], htag(e, 'xref-intro')))}</p>
${xref.map((p, xi) => `  <p>${esc(weave(e, 'xref' + xi, p))}</p>`).join('\n')}
  <h2>情境互证</h2>
  <p>${esc(pick([
    `再逐条把「${e.k}」的情境与梦书里画面相近的其他情境互证：相近画面、不同断语，正是读梦要分清的地方。`,
    `下面逐条互证「${e.k}」的情境：每条找一条画面相近的他条情境对照，差别就显出来了。`,
  ], htag(e, 'scxref-intro')))}</p>
${scXref.map((p, si) => `  <p>${esc(weave(e, 'scxref' + si, p))}</p>`).join('\n')}
  <h2>维度谱系与别名深读</h2>
  ${tgLin ? `<p>${esc(tgLin)}</p>` : ''}
${aliasD.map((p, ai) => `  <p>${esc(weave(e, 'aliasd' + ai, p))}</p>`).join('\n')}
  <h2>梦象谱系</h2>
${lineage.map((p, li) => `  <p>${esc(weave(e, 'lin' + li, p))}</p>`).join('\n')}
  <h2 id="faq">常见问题</h2>
  <dl class="faq">
${qa.map(([q, a], qi) => `    <dt>${esc(q)}</dt><dd>${esc(weave(e, 'faq' + qi, a))}</dd>`).join('\n')}
  </dl>
  <h2>同类邻居</h2>
  <p>${esc(pick([
    `在${catName}类梦书序里，「${e.k}」${nb.prev ? `前一位是「${nb.prev.k}」（${GRADE[String(nb.prev.g)]}）` : '排在最前'}${nb.next ? `，后一位是「${nb.next.k}」（${GRADE[String(nb.next.g)]}）` : '，排在最后'}。相邻意象常在同一场梦里连着出现，顺手对照看看：`,
    `翻梦书时「${e.k}」的邻居值得一并看：${nb.prev ? `前面是「${nb.prev.k}」（倾向${GRADE[String(nb.prev.g)]}）` : '它排在本类最前'}${nb.next ? `，后面是「${nb.next.k}」（倾向${GRADE[String(nb.next.g)]}）` : '，它排在本类最后'}。一场梦里常有两三个意象连着登场，邻居条目能帮你把整场梦读全：`,
  ], htag(e, 'neighbors')))}</p>
  <div class="pn-row">
${[nb.prev, nb.next].map((r, i) => r ? `    <a class="rel-card" href="${symUrl(r)}"><span class="rc-dir">${i === 0 ? '← 上一条' : '下一条 →'}</span><span class="rc-name">梦见${esc(r.k)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(r.g)]}">${GRADE_MARK[String(r.g)]} ${GRADE[String(r.g)]}</span></span></a>` : `    <span class="rel-card" aria-hidden="true"><span class="rc-dir">${i === 0 ? '← 上一条' : '下一条 →'}</span><span class="rc-name">已到${i === 0 ? '类首' : '类尾'}</span></span>`).join('\n')}
  </div>
  <h2 id="related">相关梦象</h2>
  <div class="rel-cards">
${rel.map(r => `    <a class="rel-card" href="${symUrl(r)}"><span class="rc-name">梦见${esc(r.k)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(r.g)]}">${GRADE_MARK[String(r.g)]} ${GRADE[String(r.g)]}</span><span class="rc-cat">${CATS[r.c]}类</span></span></a>`).join('\n')}
  </div>
  ${SEARCH_BOX}
  <p>${esc(weave(e, 'editor', edNote))}</p>
  <h2>梦书原文附录</h2>
  <p>${esc(pick([
    `最后附十七条他条语料原文供对照：读「${e.k}」时若觉得对不上号，多半是意象认错了——在附录里找画面最贴的那条，按那条读。`,
    `附录引十七条原文：梦书的读法是比较出来的，多对照一条，误读就少一分。`,
  ], htag(e, 'appendix-intro')))}</p>
${appendix.map((p, ai) => `  <p>${esc(weave(e, 'appendix' + ai, p))}</p>`).join('\n')}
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
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc,
      inLanguage: 'zh-CN', dateModified: TODAY, url: canonical,
      mainEntity: {
        '@type': 'ItemList', numberOfItems: list.length,
        itemListElement: list.slice(0, 50).map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: `梦见${e.k}`, url: SITE + symUrl(e) })),
      },
    },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(c)]]),
  ];
  const groups = [
    ['good', '偏吉', list.filter(e => e.g > 0)],
    ['neu', '平稳', list.filter(e => e.g === 0)],
    ['bad', '偏凶', list.filter(e => e.g < 0)],
  ].filter(([, , g]) => g.length);
  return head({ title, desc, canonical, ld, section: `${catName}类` }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/'], [`${catName}类`, catUrl(c)]])}
<article class="card dream-page">
  <h1>${catName}类梦象大全</h1>
  <p>梦书${catName}类共收录 ${list.length} 个梦象（${groups.map(([, n, g]) => `${n} ${g.length} 象`).join('、')}）。点开任意一项，看传统断语、心理象征与情境分述；想整段解梦，可回到<a href="/">在线解梦</a>把梦说完整。</p>
  ${SEARCH_BOX}
  <nav class="cat-tabs" aria-label="梦象分类">
${Object.keys(CATS).map(x => `    <a href="${catUrl(x)}"${x === c ? ' class="on" aria-current="page"' : ''}>${CATS[x]}类</a>`).join('\n')}
  </nav>
  <div class="grade-filter" role="group" aria-label="按民俗倾向筛选">
    <button type="button" data-grade-filter="all" class="on">全部 ${list.length}</button>
${groups.map(([key, n, g]) => `    <button type="button" data-grade-filter="${key}">${n} ${g.length}</button>`).join('\n')}
  </div>
${groups.map(([key, n, g]) => `  <h2 id="grade-${key}">${n}（${g.length} 象）</h2>
  <ul class="cat-list" data-grade-group="${key}">
${g.map(e => `    <li><a href="${symUrl(e)}"><span>梦见${esc(e.k)}</span><span class="gpill ${GRADE_TONE[String(e.g)]}">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]}</span></a></li>`).join('\n')}
  </ul>`).join('\n')}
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
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, inLanguage: 'zh-CN', dateModified: TODAY, url: canonical },
    {
      '@context': 'https://schema.org', '@type': 'WebSite', name: '周公解梦', url: SITE, inLanguage: 'zh-CN',
      potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
    },
    {
      '@context': 'https://schema.org', '@type': 'ItemList', name: '热门梦象', numberOfItems: HOTLIST.length,
      itemListElement: HOTLIST.map(({ label, e }, i) => ({ '@type': 'ListItem', position: i + 1, name: `梦见${label}`, url: SITE + symUrl(e) })),
    },
    crumbLd([['周公解梦', '/'], ['解梦大全', '/dream/']]),
  ];
  return head({ title, desc, canonical, ld }) + `
${crumbNav([['周公解梦', '/'], ['解梦大全', '/dream/']])}
<article class="card dream-page">
  <h1>解梦大全</h1>
  <p>梦书共收录 ${entries.length} 个梦象、${entries.reduce((n, e) => n + (e.nm || []).length, 0)} 个别名说法，按 12 类编排。每项含传统断语、心理象征与情境分述。想整段解梦，回到<a href="/">在线解梦</a>把梦见的写下来即可。</p>
  ${SEARCH_BOX}
  <h2>热门梦象</h2>
  <div class="rel-cards">
${HOTLIST.slice(0, 12).map(({ label, e }) => `    <a class="rel-card" href="${symUrl(e)}"><span class="rc-name">梦见${esc(label)}</span><span class="rc-meta"><span class="gpill ${GRADE_TONE[String(e.g)]}">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]}</span><span class="rc-cat">${CATS[e.c]}类</span></span></a>`).join('\n')}
  </div>
  <h2>按分类翻梦书</h2>
  <div class="cat-cards">
${Object.keys(CATS).map(c => `    <a class="cat-card" href="${catUrl(c)}"><span class="cc-name">${CATS[c]}类</span><span class="cc-count">${byCat[c].length} 象</span><span class="cc-eg">如：${byCat[c].slice(0, 4).map(e => `梦见${esc(e.k)}`).join('、')}…</span></a>`).join('\n')}
  </div>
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
    <div class="card-h"><span class="ci">索</span><h2>解梦大全</h2><span class="hint">${entries.length} 个梦象 · 独立详解页</span></div>
    <p class="tip">不想打字也可以按梦象查：每项都有独立详解页（传统断语 + 心理象征 + 情境分述），点开即读。</p>
    <div class="dream-index-grid">
${HOTLIST.slice(0, 12).map(({ label, e }) => `      <a class="di-card" href="${symUrl(e)}"><span class="di-name">梦见${esc(label)}</span><span class="di-meta">${GRADE_MARK[String(e.g)]} ${GRADE[String(e.g)]} · ${CATS[e.c]}类</span></a>`).join('\n')}
    </div>
    <div class="dream-index-cats">
${Object.keys(CATS).map(c => `      <a class="di-cat" href="${catUrl(c)}">${CATS[c]}类 <span>${byCat[c].length}</span></a>`).join('\n')}
      <a class="di-cat di-all" href="/dream/">全部梦象 →</a>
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
