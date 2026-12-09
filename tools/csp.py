#!/usr/bin/env python3
"""把 web/index.html 里内联 <script> 的 sha256 写进 web/_headers 的 CSP。

CSP 里用哈希而不是 'unsafe-inline'：既允许那一段看门狗脚本，又保持"除白名单外一律禁止内联脚本"。
每次改动 index.html 的内联脚本后必须重跑本脚本，否则线上脚本会被浏览器拦掉。

用法: python3 tools/csp.py           # 计算并写入
      python3 tools/csp.py --check   # 只校验，不写
"""
import base64
import hashlib
import re
import sys
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
HTML = os.path.join(ROOT, 'index.html')
HEAD = os.path.join(ROOT, '_headers')


def inline_scripts(html):
    """取所有可执行内联 <script>（无 src、非数据块）的内容，按 CSP 规则计算哈希。
    CSP 的哈希是对元素内容逐字节计算，不含 <script> 标签本身。
    application/ld+json 是数据块、浏览器不执行，不进 script-src 哈希清单。"""
    out = []
    for m in re.finditer(r'<script(?![^>]*\bsrc=)(?![^>]*type="application/ld\+json")[^>]*>(.*?)</script>', html, re.S | re.I):
        out.append(m.group(1))
    return out


def digest(s):
    return 'sha256-' + base64.b64encode(hashlib.sha256(s.encode('utf-8')).digest()).decode()


def main():
    check = '--check' in sys.argv
    # 哈希并集：index（看门狗）+ 枢纽页（Consent/push）+ about（Consent），覆盖全站内联脚本形态
    hashes = []
    scripts = []
    for rel in ('index.html', os.path.join('dream', 'index.html'), 'about.html'):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            continue
        for s in inline_scripts(open(p, encoding='utf-8').read()):
            h = digest(s)
            if h not in hashes:
                hashes.append(h)
                scripts.append(s)
    if not hashes:
        print('未发现内联脚本；请把 CSP 的 script-src 改回 \'self\'')
        return 1
    print('内联脚本 %d 段：' % len(hashes))
    for h, s in zip(hashes, scripts):
        print('  %s  (%d bytes)' % (h, len(s.encode())))

    head = open(HEAD, encoding='utf-8').read()
    m = re.search(r"script-src([^;]*);", head)
    if not m:
        print('✗ _headers 里找不到 script-src')
        return 1
    cur = m.group(1).strip()
    # fundingchoicesmessages.google.com：Google CMP（Privacy & messaging）脚本/连接/框架域
    want = "'self' " + ' '.join("'%s'" % h for h in hashes) + ' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.doubleclick.net https://fundingchoicesmessages.google.com'
    fc_ok = ('connect-src' in head and 'https://fundingchoicesmessages.google.com' in re.search(r"connect-src([^;]*);", head).group(1)
             and 'https://fundingchoicesmessages.google.com' in re.search(r"frame-src([^;]*);", head).group(1))
    if cur == want and fc_ok:
        print('✓ CSP 已一致，无需修改')
        return 1 if check else 0
    if check:
        print('✗ CSP 不一致\n  现在: %s\n  应为: %s\n  fundingchoices connect/frame: %s' % (cur, want, fc_ok))
        return 1
    head = head[:m.start(1)] + ' ' + want + head[m.end(1):]
    for directive in ('connect-src', 'frame-src'):
        mm = re.search(directive + r"([^;]*);", head)
        if mm and 'fundingchoicesmessages.google.com' not in mm.group(1):
            head = head[:mm.end(1)] + ' https://fundingchoicesmessages.google.com' + head[mm.end(1):]
    open(HEAD, 'w', encoding='utf-8').write(head)
    print('✓ 已写入 _headers')
    # 回读校验，避免写出半截文件
    back = open(HEAD, encoding='utf-8').read()
    m2 = re.search(r"script-src([^;]*);", back)
    assert m2 and m2.group(1).strip() == want, '回读不一致'
    print('✓ 回读一致')
    return 0


if __name__ == '__main__':
    sys.exit(main())
