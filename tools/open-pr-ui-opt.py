#!/usr/bin/env python3
"""开 PR：ui-opt-20261209 → main（经 GitHub MCP CLI）。"""
import json, subprocess

body = """## 改动（生成器模板层一次改全站，1062 页同步生效）

### 产品经理诊断（改前问题）
- 梦象页约 1.7 万字长文无目录、无锚点，移动端只能一路滑；正文 15px 偏小，段距不统一。
- 首屏只有标题+吉凶 pill，无结论摘要；吉凶仅靠颜色区分（色弱不友好），情境吉凶标签无视觉编码。
- 相关梦象是裸链接 pill，无吉凶/分类信息；同类邻居只有 2 条裸链。
- 分类页 100+ 条平铺无分组无筛选；枢纽页无搜索入口；面包屑非语义结构。
- 结构化数据已有 Article+FAQ+Breadcrumb，但 Article 缺 publisher/image/keywords/wordCount，分类页无 CollectionPage，站点无 SearchAction；OG 缺 image:alt 与 twitter title/description。
- 首页「解梦大全」区是内联样式 chip，信息密度低。

### 落地
- **阅读层**：梦象页正文 16.5px/行高 1.78、段距 14px、H1 clamp 大字、H2 20px 分隔线 + scroll-margin；吸顶目录（横滑 chips，滚动高亮当前节）；首屏结论卡（民俗倾向 + 断语首句 + 阅读路径，全部由语料字段派生）；回到顶部按钮。
- **吉凶三编码**：颜色 + 形状符号（✦●○▲✖）+ 文字；情境标签（倾向吉/吉中带慎/需留意/平稳）同编码 pill。
- **互链**：相关梦象升级卡片（名称+吉凶+分类，移动 2 列/桌面 4 列）；同类邻居上/下一条卡片；梦象页/分类页/枢纽页统一搜索入口（跳首页 ?q= 在线解梦）。
- **分类页**：按偏吉/平稳/偏凶分组 + 吉凶筛选按钮（渐进增强，无 JS 全量可读）；12 分类横滑 tabs。
- **枢纽页**：热门梦象卡片 + 分类卡片（象数 + 示例梦象）。
- **SEO/结构化**：Article 补 publisher/image/articleSection/keywords/wordCount；分类页 CollectionPage+ItemList；枢纽与首页 WebSite+SearchAction；面包屑改 ol/li 语义 + aria-current；OG 补 image:alt、article:section/modified_time、twitter title/description/image、robots max-image-preview；sitemap lastmod 保持构建日全量。
- **首页**：正文 16px、心理/依据区 14.5px、H1 大字；解梦大全区改卡片网格（吉凶+分类信息）。
- **守卫**：check-longtail 新增 8 项新要素检查并修正 sitemap 期望口径（含 3 张合规静态页）；csp.py/build-worker.py 跳过 ld+json 数据块哈希（CSP 未放松，_headers 无变化）。
- 新增 web/js/dream-nav.js（搜索/筛选/目录高亮/回顶，CSP script-src 'self' 已覆盖）。

## 验证
- npm run build ✓（1045 梦象 + 12 分类 + 枢纽，sitemap 1062 条，CSP 回读一致）
- npm test ✓ / npm run verify ✓（硬错误 0）/ npm run e2e ✓（补装 jsdom 后全过）/ check-longtail ✓（内链 23423 条无断链）/ audit ✓
- similarity_sweep.py（step 5，209 页 21736 对）：median=0.084（改前 0.083，未恶化；线 ≤0.10），max=0.164 一对（焦虑↔盼望，存量短条目对）

## 部署
Pages git 集成：合并到 main 即自动上线 useai.us.ci。合规页与 AdSense 加载器未动；单 PR 可整体回滚（revert 本 PR）。
"""

args = {
    "owner": "ijmu", "repo": "zhougongjiemeng",
    "title": "feat: UI 与内容整体优化（移动端阅读层+目录锚点+卡片互链+结构化数据补齐）",
    "body": body, "head": "ui-opt-20261209", "base": "main",
}
out = subprocess.run(["/opt/hatch/bin/github", "call-tool", "--name", "create_pull_request",
                      "--arguments-json", json.dumps(args)],
                     capture_output=True, text=True, timeout=300)
print(out.stdout[-2000:])
print(out.stderr[-500:])
