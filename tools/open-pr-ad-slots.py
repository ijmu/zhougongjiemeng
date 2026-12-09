#!/usr/bin/env python3
"""开 PR：adsense-slots-20261210 → adsense-review-fix-20261209（堆叠，过审后合并）。"""
import json, subprocess

body = """## ⚠️ 过审后合并（本 PR 请勿在 AdSense 过审前合并）

本 PR 为广告位预备，堆叠在修复 PR（adsense-review-fix-20261209）之上。合并前置条件：
1. AdSense 本站审核通过；
2. 在 AdSense 后台创建广告单元，把全站 `data-ad-slot="0000000000"` 替换为真实广告单元 ID（占位符注释已标注）；
3. 在 AdSense 后台 Privacy & messaging 发布 GDPR 消息，把 Google CMP 标签粘贴到各页 `Google Funding Choices CMP` 注释处；
4. 修复 PR 先合并上线后，将本 PR base 改为 main 再合并。

## 改动
- **手动广告位**：梦象页 2 位（结论卡后、相关梦象前）、分类页/枢纽页/首页各 1 位；`ins.adsbygoogle` 自适应格式，`data-ad-slot` 占位符 + 替换说明注释；`.ad-slot` 预留 min-height 280px 防 CLS。合规页（about/privacy/contact/terms）不挂广告位。
- **Consent Mode v2**：全站页头在 adsbygoogle 加载器前注入 consent default（ad_storage/analytics_storage/ad_user_data/ad_personalization 默认 denied，wait_for_update 2000，ads_data_redaction 开），与姊妹站 laicai 同口径；EEA 同意由 Google CMP 在用户同意后更新。静态页注入走 `tools/add-consent-slots.mjs`（幂等+断言），梦象页走生成器模板。
- **CSP**：`csp.py`/`build-worker.py` 内联哈希改为并集口径（index+枢纽+about，覆盖 Consent 与 push 脚本）；script/connect/frame 三域放行 fundingchoicesmessages.google.com（CMP）。
- **机检**：新增 `tools/check-ad-slots.mjs`（Consent 顺序、广告位数量、占位符、CSP 哈希与 CMP 域全量校验）。

## 验证
- `npm run build` ✓ / `check-ad-slots` ✓ / `check-longtail` ✓ / `check-thin-pages` ✓ / `npm test` ✓ / `audit` ✓ / tdh local 0 错误
- 未合并状态下线上无变化；合并后需线上复验广告位渲染与 CMP 弹窗（EEA 地区）。
"""

args = {
"owner": "ijmu", "repo": "zhougongjiemeng",
"title": "广告位预备：手动广告位占位 + Consent Mode v2 + CSP/CMP 放行",
"body": body, "head": "adsense-slots-20261210", "base": "adsense-review-fix-20261209",
}
out = subprocess.run(["/opt/hatch/bin/github", "call-tool", "--name", "create_pull_request",
"--arguments-json", json.dumps(args)],
capture_output=True, text=True, timeout=300)
print(out.stdout[-2000:])
print(out.stderr[-500:])
