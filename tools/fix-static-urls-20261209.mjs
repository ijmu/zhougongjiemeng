#!/usr/bin/env node
/* fix-static-urls-20261209.mjs · 静态页 URL 规范化（AdSense 过审复核缺口修复）
 * Cloudflare Pages 对 .html 形式 308 跳无扩展名形式，静态页的 canonical/og:url/内链
 * 统一改无扩展名；页眉加主导航、品牌名改 span（首页保留 h1）、广告域名 preconnect。
 * 带断言：任一替换未命中即报错退出，不静默跳过。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WEB = join(new URL('..', import.meta.url).pathname, 'web');
const OLD_HEADER = `<header class="top">
  <div class="mark">🌙</div>
  <h1>周公解梦</h1>
  <p class="tag">梦境详解 · 逐象拆解</p>
</header>`;
const NAV = `  <nav class="top-nav" aria-label="主导航"><a href="/">在线解梦</a><a href="/dream/">解梦大全</a><a href="/about">关于本站</a><a href="/contact">联系我们</a></nav>`;
const headerFor = isHome => `<header class="top">
  <a class="brand" href="/" aria-label="周公解梦首页"><span class="mark">🌙</span>${isHome ? '<h1 class="brand-name">周公解梦</h1>' : '<span class="brand-name">周公解梦</span>'}</a>
  <p class="tag">梦境详解 · 逐象拆解</p>
${NAV}
</header>`;
const ADS_TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5633189368787002" crossorigin="anonymous"></script>';

let failures = 0;
function must(cond, msg) { if (!cond) { console.error('✗ ' + msg); failures++; } }

for (const f of ['about.html', 'privacy.html', 'contact.html', 'index.html']) {
  const p = join(WEB, f);
  let html = readFileSync(p, 'utf8');
  const isHome = f === 'index.html';

  must(html.includes(OLD_HEADER), `${f} 旧页眉未命中`);
  html = html.replace(OLD_HEADER, headerFor(isHome));

  for (const name of ['about', 'privacy', 'contact']) {
    html = html.split(`https://useai.us.ci/${name}.html`).join(`https://useai.us.ci/${name}`);
    html = html.split(`href="/${name}.html"`).join(`href="/${name}"`);
  }
  must(!/useai\.us\.ci\/(about|privacy|contact)\.html/.test(html), `${f} 仍有 .html 绝对 URL`);
  must(!/href="\/(about|privacy|contact)\.html"/.test(html), `${f} 仍有 .html 内链`);

  must(html.includes(ADS_TAG), `${f} 广告加载器未命中`);
  if (!html.includes('rel="preconnect" href="https://pagead2.googlesyndication.com"')) {
    html = html.replace(ADS_TAG, `<link rel="preconnect" href="https://pagead2.googlesyndication.com" crossorigin>\n${ADS_TAG}`);
  }
  must(html.includes('top-nav'), `${f} 主导航未注入`);
  writeFileSync(p, html);
  console.log(`✓ ${f}`);
}
if (failures) { console.error(`失败 ${failures} 项`); process.exit(1); }
console.log('静态页 URL 规范化完成');
