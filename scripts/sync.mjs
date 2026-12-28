// scripts/sync.mjs
//
// 用法：node scripts/sync.mjs
// 按 sync-config.json 从上游拉取最新音源文件到 sources/，并更新 sources.json
// 里对应条目的 synced / sha256 / size。只在文件内容变化时改写。
// 无额外依赖。网络失败时报错并以非零退出，不写半截文件。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const today = new Date().toISOString().slice(0, 10);

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'sync-config.json'), 'utf8'));
const manifestPath = path.join(ROOT, 'sources.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const byFile = new Map(manifest.sources.map((s) => [s.file, s]));

let changed = false;
for (const entry of config.sources) {
  const target = path.join(ROOT, 'sources', entry.file);
  console.log(`sync ${entry.file} <- ${entry.rawUrl}`);
  const res = await fetch(entry.rawUrl, { redirect: 'follow' });
  if (!res.ok) throw new Error(`download failed: ${entry.rawUrl} -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const old = fs.existsSync(target) ? fs.readFileSync(target) : null;
  if (old && old.equals(buf)) {
    console.log(`  unchanged (${buf.length} bytes)`);
    continue;
  }
  fs.writeFileSync(target, buf);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const m = byFile.get(entry.file);
  if (m) {
    m.sha256 = sha256;
    m.size = buf.length;
    m.synced = today;
  }
  console.log(`  updated (${buf.length} bytes, sha256 ${sha256.slice(0, 12)}…)`);
  changed = true;
}
if (changed) {
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log('sources.json updated.');
} else {
  console.log('no changes.');
}
console.log(changed ? 'CHANGED' : 'UNCHANGED');
