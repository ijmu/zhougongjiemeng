#!/usr/bin/env python3
"""生成 Search Console 收录推进 URL 清单：首页 + 枢纽 + 12 分类 + 热门梦象抽样 + 全量 sitemap 说明。"""
import pathlib, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = 'https://useai.us.ci'
HOT = ['蛇', '掉牙', '考试', '死人', '怀孕', '结婚', '鬼', '钱', '血', '水', '火', '飞', '猫', '狗', '鱼', '龙', '车', '房子', '老虎', '牙']
CATS = ['animal', 'person', 'body', 'nature', 'plant', 'object', 'place', 'action', 'event', 'emotion', 'spirit', 'misc']

lines = []
lines.append('# Search Console 收录推进清单（useai.us.ci，2026-12-09）')
lines.append('')
lines.append('## 1. 提交 sitemap（Search Console → 站点地图）')
lines.append(f'- {SITE}/sitemap.xml（1062 URL，2026-12-09 内容加深轮已更新 lastmod）')
lines.append('')
lines.append('## 2. 请求编入索引（URL 检查 → 请求编入索引，逐条）')
lines.append('')
lines.append('### 首页与枢纽')
lines.append(f'- {SITE}/')
lines.append(f'- {SITE}/dream/')
lines.append('')
lines.append('### 分类页（12）')
for c in CATS:
    lines.append(f'- {SITE}/dream/category-{c}.html')
lines.append('')
lines.append('### 热门梦象抽样（20，覆盖高频搜索词）')
for w in HOT:
    lines.append(f'- {SITE}/dream/{urllib.parse.quote(w)}.html（梦见{w}）')
lines.append('')
lines.append('## 3. 说明')
lines.append('- 站点 2026-12-08 上线，2026-12-09 site: 查询仍无收录（新站正常爬取延迟）。')
lines.append('- sitemap 提交后 Google 会按 sitemap 全量抓取；上面 34 条手动请求只为加速首页/分类/热门页首批收录。')
lines.append('- 内容加深轮（PR content-deepen-20261209）合并上线后，再对改动页请求重抓一次。')
lines.append('- 收录判定：site:useai.us.ci 有结果 + Search Console「网页」报告出现已编入索引计数。')

out = ROOT / 'search-console-url-list-20261209.md'
out.write_text('\n'.join(lines) + '\n', encoding='utf-8')
print(out)
