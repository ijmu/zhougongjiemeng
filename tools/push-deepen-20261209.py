#!/usr/bin/env python3
"""分批 push content-deepen-20261209：HEAD~1...HEAD 变更文件，120/批。"""
import subprocess, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = subprocess.run(['git', 'diff', '--name-only', '-z', 'HEAD~1...HEAD'],
                     cwd=ROOT, capture_output=True, check=True).stdout
paths = [p for p in out.split(b'\0') if p.strip()]
print('共 %d 文件' % len(paths))
B = 20
batches = [paths[i:i + B] for i in range(0, len(paths), B)]
for i, batch in enumerate(batches):
    pf = '/tmp/zgjm-deepen-batch-%02d.bin' % i
    open(pf, 'wb').write(b'\0'.join(batch) + b'\0')
    r = subprocess.run(['/opt/hatch/bin/github', 'push-files', '--owner', 'ijmu',
                        '--repo', 'zhougongjiemeng', '--branch', 'content-deepen-20261209',
                        '--message', 'feat: 梦象页内容加深（批 %d/%d）' % (i + 1, len(batches)),
                        '--source-dir', ROOT, '--paths-file', pf],
                       capture_output=True, text=True, timeout=900)
    print('批 %d/%d: %s' % (i + 1, len(batches), (r.stdout + r.stderr)[-300:]), flush=True)
    if 'Error' in (r.stdout + r.stderr) and '"ok":true' not in r.stdout:
        sys.exit(1)
print('全部批次完成')
