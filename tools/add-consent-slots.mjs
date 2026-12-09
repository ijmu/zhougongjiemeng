#!/usr/bin/env node
/* add-consent-slots.mjs · 给静态页（index/about/privacy/contact/terms）注入 Consent Mode v2 默认脚本
 * 与 gen-longtail 的 CONSENT 同字节（CSP 哈希并集覆盖）；幂等：已含 consent default 则跳过。
 * 带断言：任一页未找到 adsbygoogle 标签即报错退出，不静默跳过。 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WEB = join(new URL('..', import.meta.url).pathname, 'web');
const ADS_TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5633189368787002" crossorigin="anonymous"></script>';
const CONSENT = `<script>window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){window.dataLayer.push(arguments)};window.gtag("consent","default",{ad_storage:"denied",analytics_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",functionality_storage:"granted",security_storage:"granted",wait_for_update:2000});window.gtag("set","ads_data_redaction",true);</script>
<!-- Google Funding Choices CMP: 在 AdSense 后台 Privacy & messaging 发布 GDPR 消息后，把 CMP 标签粘贴到此处（CSP 已放行 fundingchoicesmessages.google.com）。Consent Mode v2 默认值已在上方拒绝广告/分析存储，待同意后由 CMP 更新。 -->`;

let failures = 0;
for (const f of ['index.html', 'about.html', 'privacy.html', 'contact.html', 'terms.html']) {
  const p = join(WEB, f);
  let html = readFileSync(p, 'utf8');
  if (html.includes('"consent","default"')) { console.log(`= ${f} 已含 Consent Mode v2，跳过`); continue; }
  if (!html.includes(ADS_TAG)) { console.error(`✗ ${f} 未找到 adsbygoogle 标签`); failures++; continue; }
  html = html.replace(ADS_TAG, CONSENT + '\n' + ADS_TAG);
  writeFileSync(p, html);
  console.log(`✓ ${f} 已注入 Consent Mode v2`);
}
if (failures) { console.error(`✗ ${failures} 页注入失败`); process.exit(1); }
console.log('完成。');
