#!/usr/bin/env python3
"""生成 push-files 的 NUL 分隔路径清单：本分支相对 origin/main 的全部变更文件。"""
import subprocess, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = subprocess.run(['git', 'diff', '--name-only', '-z', 'origin/main...HEAD'],
                     cwd=ROOT, capture_output=True, check=True).stdout
paths = [p.decode() for p in out.split(b'\0') if p.strip()]
with open('/tmp/zgjm-paths.bin', 'wb') as f:
    f.write(b'\0'.join(p.encode() for p in paths) + b'\0')
print(len(paths), 'files')
