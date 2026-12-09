#!/usr/bin/env python3
"""开 PR：adsense-review-fix-20261209 → main（经 GitHub MCP CLI）。"""
import json, subprocess

body = """## 改动（AdSense 过审保障：机检首跑发现逐项修复）

### 机检发现 → 修复
1. **双 H1（live 9/10 页）**：页眉品牌名由 `<h1>` 改为 span（首页保留唯一 H1），梦象/分类/枢纽/合规页只剩页面主 H1；页眉新增主导航（在线解梦/解梦大全/关于/联系），品牌可点击回首页。
2. **terms 线上 404**：新增 `web/terms.html` 使用条款页（服务说明、内容性质、知识产权、责任限制、争议解决），全站页脚与 sitemap 同步收录，信任四件套（about/contact/privacy/terms）齐全。
3. **抽样页 <650 词**：分类页新增四段原创导读（12 类各 ≥650 字，民俗象征/心理角度/读法指引/高频举例，机检 `check-cat-intro.mjs` 守）；枢纽页新增双线读法/十二类怎么分/使用建议三节；about/contact/privacy/terms 四页加厚（方法说明、FAQ、自助查找、数据保留与权利等）。薄页机检 `check-thin-pages.mjs` 全站 ≥650 词。
4. **源码注释「占位」标记**：统计埋点注释改「未启用」表述，消除占位误报源。

### 头部精品化与站内结构
- **26 个头部梦象页**新增「编辑精选解读」：数据层 `data/_head-premium.json` 每条两段原创延伸解读 ≥300 字（机检 `check-head-premium.mjs`：两两 5-gram 相似度 max 0.013），含 3 条相关梦象内链，sitemap 权重 0.8。
- **canonical 规范化**：Cloudflare Pages 对 `.html` 形式 308 跳无扩展名形式，全站 canonical/og:url/sitemap/内链统一改无扩展名形式（canonical 不再指向会跳转的 URL）；广告域名 preconnect。
- **首页「最新页面」模块**：按语料文件最近提交时间排序取 12 条（生成器幂等注入）；**姊妹站互链**：全站页脚 + 首页卡片 + 枢纽页 + 鬼神分类页链向号码吉凶 laicai.us.ci（对方站已回链本站）。
- **守卫修复**：`smoke.mjs` 排除 `_` 前缀非语料数据文件（与生成器同口径）；`audit.mjs` 姊妹站域名白名单；`check-longtail` sitemap 期望口径含 terms。

## 验证（本地全量）
- `npm run build` ✓（1045 梦象 + 12 分类 + 枢纽 = 1058 dream 页，sitemap 1063 条，CSP 一致，make-function 同步）
- `check-longtail` ✓ 内链 29867 条无断链 / `check-head-premium` ✓ / `check-cat-intro` ✓ / `check-thin-pages` ✓ 全部 ≥650 词
- `adsense-audit-20261209` ✓ 薄页 0、正文 min 15716 字、重复 title/description 0、要素缺失 0
- `npm test` ✓ / `npm run verify` ✓ 硬错误 0 / `audit` ✓ 错误 0 / `e2e` ✓
- tool-sites 机检：`tdh_check.py --local` 与 `adsense_precheck.py --local` 复验（见 PR 后线上复验记录）

## 部署
Pages git 集成：合并到 main 即自动上线 useai.us.ci。合并后线上复验：首页/terms/ads.txt 200、双 H1 消除、tdh live 0 错误。单 PR 可整体回滚（revert 本 PR）。
"""

args = {
    "owner": "ijmu", "repo": "zhougongjiemeng",
    "title": "feat: AdSense 过审保障（双H1修复+terms页+薄页加厚+头部26页精品化+canonical规范化）",
    "body": body, "head": "adsense-review-fix-20261209", "base": "main",
}
out = subprocess.run(["/opt/hatch/bin/github", "call-tool", "--name", "create_pull_request",
                      "--arguments-json", json.dumps(args)],
                     capture_output=True, text=True, timeout=300)
print(out.stdout[-2000:])
print(out.stderr[-500:])
