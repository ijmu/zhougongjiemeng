#!/usr/bin/env python3
"""长尾页正文厚度抽查：统计 web/dream/*.html 的 main 区中文字符数。

薄页口径：正文（去标签、去头尾样板）< 300 字。只报告，不改文件。
"""
import os, re, glob

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'dream')

def body_text(html):
    m = re.search(r'<main>(.*?)</main>', html, re.S)
    t = m.group(1) if m else html
    t = re.sub(r'<script.*?</script>', '', t, flags=re.S)
    t = re.sub(r'<style.*?</style>', '', t, flags=re.S)
    t = re.sub(r'<[^>]+>', '', t)
    return re.sub(r'\s+', '', t)

rows = []
for p in sorted(glob.glob(os.path.join(ROOT, '*.html'))):
    html = open(p, encoding='utf-8').read()
    rows.append((os.path.basename(p), len(body_text(html))))

thin = [r for r in rows if r[1] < 300]
rows_sorted = sorted(rows, key=lambda r: r[1])
print('总页数 %d，薄页(<300字) %d' % (len(rows), len(thin)))
print('最薄 10 页：')
for name, n in rows_sorted[:10]:
    print('  %s %d' % (name, n))
lens = [n for _, n in rows]
print('正文字数：min %d / 中位 %d / max %d' % (min(lens), sorted(lens)[len(lens)//2], max(lens)))
