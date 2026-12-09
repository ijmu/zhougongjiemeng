#!/usr/bin/env node
/* check-ad-slots.mjs · 广告位预备机检：Consent Mode v2 在 adsbygoogle 前、广告位数量与占位符、CSP 哈希与 CMP 域 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = new URL('..', import.meta.url).pathname;
const WEB = join(ROOT, 'web');
let fail = 0;
const bad = m => { console.error('✗ ' + m); fail++; };
const ok = m => console.log('✓ ' + m);

function checkPage(rel, { slots }) {
  const html = readFileSync(join(WEB, rel), 'utf8');
  const ci = html.indexOf('"consent","default"');
  const ai = html.indexOf('adsbygoogle.js?client=');
  if (ci < 0) bad(`${rel} 缺 Consent Mode v2 默认脚本`);
  else if (ai < 0 || ci > ai) bad(`${rel} Consent 脚本不在 adsbygoogle 之前`);
  const n = (html.match(/<ins class="adsbygoogle"/g) || []).length;
  if (n !== slots) bad(`${rel} 广告位 ${n} ≠ 期望 ${slots}`);
  if (slots > 0 && !html.includes('data-ad-slot="0000000000"')) bad(`${rel} 广告位缺占位符注释口径`);
  if (slots > 0 && !html.includes('将 data-ad-slot 替换为真实广告单元 ID')) bad(`${rel} 广告位缺替换说明注释`);
  return html;
}
checkPage('index.html', { slots: 1 });
checkPage('dream/index.html', { slots: 1 });
checkPage('about.html', { slots: 0 });
checkPage('privacy.html', { slots: 0 });
checkPage('contact.html', { slots: 0 });
checkPage('terms.html', { slots: 0 });
for (const f of readdirSync(join(WEB, 'dream')).filter(f => f.startsWith('category-'))) checkPage(`dream/${f}`, { slots: 1 });
const dreamFiles = readdirSync(join(WEB, 'dream')).filter(f => f.endsWith('.html') && !f.startsWith('category-') && f !== 'index.html');
let badDream = 0;
for (const f of dreamFiles) {
  const html = readFileSync(join(WEB, 'dream', f), 'utf8');
  const n = (html.match(/<ins class="adsbygoogle"/g) || []).length;
  if (n !== 2 || html.indexOf('"consent","default"') < 0 || html.indexOf('"consent","default"') > html.indexOf('adsbygoogle.js?client=')) badDream++;
}
if (badDream) bad(`梦象页广告位/Consent 异常 ${badDream}/${dreamFiles.length} 页`);
else ok(`梦象页 ${dreamFiles.length} 页：每页 2 广告位 + Consent 在加载器前`);

// CSP：内联脚本哈希并集 ⊆ _headers script-src；fundingchoices 三域齐全
const headers = readFileSync(join(WEB, '_headers'), 'utf8');
const scriptSrc = (headers.match(/script-src([^;]*);/) || [])[1] || '';
const hashes = new Set();
for (const rel of ['index.html', 'dream/index.html', 'about.html']) {
  const html = readFileSync(join(WEB, rel), 'utf8');
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)) {
    hashes.add('sha256-' + createHash('sha256').update(m[1], 'utf8').digest('base64'));
  }
}
for (const h of hashes) if (!scriptSrc.includes(h)) bad(`CSP script-src 缺内联哈希 ${h}`);
for (const d of ['script-src', 'connect-src', 'frame-src']) {
  const seg = (headers.match(new RegExp(d + '([^;]*);')) || [])[1] || '';
  if (!seg.includes('fundingchoicesmessages.google.com')) bad(`CSP ${d} 缺 fundingchoicesmessages.google.com`);
}
if (!fail) ok(`CSP 哈希并集 ${hashes.size} 段齐全，fundingchoices 三域齐全`);
console.log(fail ? `✗ 广告位机检失败 ${fail} 项` : '✓ 广告位机检全过');
process.exit(fail ? 1 : 0);
