#!/usr/bin/env node
/* append-head-urls.mjs · 把头部精选页与使用条款 URL 追加进 Search Console 清单（幂等：标记区整体替换） */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const premium = JSON.parse(readFileSync(join(ROOT, 'data', '_head-premium.json'), 'utf8'));
const keys = Object.keys(premium).filter(k => !k.startsWith('_'));
const listPath = join(ROOT, 'search-console-url-list-20261209.md');
let md = readFileSync(listPath, 'utf8');
const block = `<!-- head-pages:start -->
### 头部精选页（${keys.length}，含编辑精选解读，优先请求索引）
${keys.map(k => `- https://useai.us.ci/dream/${encodeURIComponent(k)}（梦见${k}）`).join('\n')}

### 信任页补充
- https://useai.us.ci/terms（使用条款）
<!-- head-pages:end -->`;
if (md.includes('<!-- head-pages:start -->')) {
  md = md.replace(/<!-- head-pages:start -->[\s\S]*?<!-- head-pages:end -->/, block);
} else {
  md = md.replace(/\n*$/, '\n\n') + block + '\n';
}
writeFileSync(listPath, md);
console.log(`清单已追加头部精选 ${keys.length} 条 + 使用条款`);
