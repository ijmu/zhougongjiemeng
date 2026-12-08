#!/usr/bin/env python3
"""开 PR：adsense-ready-20261208 → main（经 GitHub MCP CLI）。"""
import json, subprocess

body = """## 改动

- **ads.txt**：新增 `web/ads.txt`，一行 `google.com, pub-5633189368787002, DIRECT, f08c47fec0942fa0`（与 pngtoolbox/fitmypic 同一 AdSense 账号）。
- **AdSense 加载器**：全站页面 head 加入 adsbygoogle.js（client=ca-pub-5633189368787002）。长尾页由 `tools/gen-longtail.mjs` 的 head() 模板注入，首页直接写入；404 页不加。
- **合规页三张**：新增 `privacy.html`（含 AdSense/Google 广告 cookie 披露、第三方供应商 cookie、Ads Settings 退出链接、policies.google.com/technologies/ads 链接、梦境文本本地处理说明）、`about.html`（周公解梦编辑部运营说明）、`contact.html`（support@useai.us.ci，mailto 链接）。三页已加入全站页脚导航与 sitemap。
- **CSP 放行**：`tools/csp.py`、`tools/build-worker.py`、`web/_headers` 三处同步放行 AdSense 域名（script-src pagead2/*.googlesyndication.com/*.doubleclick.net，img/connect/frame-src 相应放行），否则加载器会被浏览器拦截。
- **审计脚本**：新增 `tools/audit-thin-pages.py`（长尾页正文厚度抽查）、`tools/make-push-paths.py`、`tools/push-batches.py`（分批推送工具）。

## 验证结果

- `npm run build` 通过：梦象页 1045 + 分类页 12 + 枢纽页 1，sitemap 1062 条（原 1059 + 新增 3 页），CSP 回读一致，dist/worker.mjs 构建成功。
- `npm test` 全部通过；`npm run verify` 硬错误 0。
- 加载器覆盖：web/dream 1058/1058 页 + 首页 + 新增 3 页 = 1062 页含加载器；404 页 0（按要求不加）。
- 构建产物核对：dist/worker.mjs 含 /ads.txt（text/plain）、/privacy.html、/about.html、/contact.html 资产条目。
- 长尾页厚度抽查（main 区去标签字数）：1058 页中薄页（<300 字）仅 1 页——枢纽页 dream/index.html（239 字，导航索引页）；梦象页与分类页最低 384 字，中位 1274 字。未发现纯模板套话薄页群，未改生成管线。

## 待办（不在本 PR 内）

- support@useai.us.ci 邮箱转发需在域名侧开通后实测收信。
- 满月（约 2027-01-08）再向 AdSense 提交本站申请；EEA 同意消息走 AdSense 后台 Privacy & messaging 零代码开启。
"""

args = {
    "owner": "ijmu", "repo": "zhougongjiemeng",
    "title": "feat: AdSense 就绪（ads.txt + 全站加载器 + 隐私/关于/联系页）",
    "body": body, "head": "adsense-ready-20261208", "base": "main",
}
out = subprocess.run(["/opt/hatch/bin/github", "call-tool", "--name", "create_pull_request",
                      "--arguments-json", json.dumps(args)],
                     capture_output=True, text=True, timeout=300)
print(out.stdout[-1500:])
print(out.stderr[-500:])
