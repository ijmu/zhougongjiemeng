#!/usr/bin/env python3
"""分批 push：1072 文件单请求 413，按 120 文件/批切分路径清单逐批 push-files。"""
import subprocess, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
raw = open('/tmp/zgjm-paths.bin', 'rb').read()
paths = [p for p in raw.split(b'\0') if p.strip()]
B = 120
batches = [paths[i:i + B] for i in range(0, len(paths), B)]
print('共 %d 批' % len(batches))
for i, batch in enumerate(batches):
    pf = '/tmp/zgjm-batch-%02d.bin' % i
    open(pf, 'wb').write(b'\0'.join(batch) + b'\0')
    r = subprocess.run(['/opt/hatch/bin/github', 'push-files', '--owner', 'ijmu',
                        '--repo', 'zhougongjiemeng', '--branch', 'adsense-ready-20261208',
                        '--message', 'feat: AdSense 就绪（批 %d/%d）' % (i + 1, len(batches)),
                        '--source-dir', ROOT, '--paths-file', pf],
                       capture_output=True, text=True, timeout=600)
    ok = '"ok":true' in r.stdout or 'ok' in r.stdout[:50]
    print('批 %d/%d: %s' % (i + 1, len(batches), (r.stdout + r.stderr)[-200:]))
    if 'Error' in (r.stdout + r.stderr):
        sys.exit(1)
print('全部批次完成')
