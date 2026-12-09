#!/usr/bin/env node
/* dump-head-entries.mjs · 导出头部梦象语料原文到 /tmp，供精选解读写作对稿（只读） */
import { readFileSync, readdirSync, writeFileSync} from 'node:fs';
import { join} from 'node:path';

const DATA = join(new URL('..', import.meta.url).pathname, 'data');
const HEAD = ['蛇', '牙齿', '考试', '死人', '怀孕', '结婚', '鬼', '钱', '血', '火', '猫', '狗', '鱼', '龙', '车', '虎', '头发', '厕所', '迷路', '前任', '婴儿', '坠落', '棺材', '丢东西', '被追赶', '手机'];
const entries = [];
for (const f of readdirSync(DATA).filter(f => f.endsWith('.json') &&!f.startsWith('_')).sort()) {
for (const e of JSON.parse(readFileSync(join(DATA, f), 'utf8'))) entries.push(e);
}
const byK = new Map(entries.map(e => [e.k, e]));
const out = [];
for (const k of HEAD) {
const e = byK.get(k);
if (!e) { out.push(`## ${k}\n\n`); continue;}
out.push(`## ${k}（类 ${e.c}，g=${e.g}，维度 ${(e.tg || []).join('/')}，别名 ${(e.nm || []).join('、') || '无'}）\n断语：${e.ct}\n象征：${e.ps}\n情境：${e.sc.map(s => `${s.s}—${s.v}`).join('；')}\n`);
}
writeFileSync('/tmp/zgjm-head-entries.txt', out.join('\n'));
console.log(`已导出 ${HEAD.length} 条到 /tmp/zgjm-head-entries.txt`);
