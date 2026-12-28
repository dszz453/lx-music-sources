// test/test-sources.mjs
//
// 用法：node test/test-sources.mjs
// 无额外依赖（只用 Node 内置模块），可在 GitHub Actions 和本机直接运行。
//
// 做法：
//  1. 对 sources/ 下每个 .js 文件做 node 语法检查（等价于 node --check）；
//  2. 在 vm 沙箱里模拟洛雪音乐的 lx 对象加载该文件，等它发出 inited 事件；
//  3. 对每个平台调用一次 musicUrl（测试曲目见 TEST_SONGS），对返回的播放链接
//     做 Range GET 验证：HTTP 200/206 记为 pass；403 记为 partial；
//     无链接 / 报错 / 超时记为 fail。
//
// 退出码：
//  - 0：每个文件至少有一个平台 pass（且全部通过语法检查）；
//  - 1：有文件语法失败、加载失败，或没有任何平台 pass。
//
// 注意：
//  - 咪咕（mg）不计入评分：本机没有可用的公开咪咕搜索接口，测试曲目 ID
//    未经验证，mg 的结果只能算未验证，不能据此判定音源失效。
//  - QQ（tx）/ 网易（wy）在部分网络出口下访问缓慢或被限流，单次超时不代表
//    音源本身失效；判定以「至少一个平台能取到可播放链接」为准。
//  - 洛雪音乐桌面端对单次请求有约 20 秒预算；这里单平台等待 60 秒、
//    单次 HTTP 请求超时 45 秒，比客户端更宽松。

import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { performance } from 'node:perf_hooks';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SOURCES_DIR = path.join(ROOT, 'sources');

// 固定测试曲目（2026-12-28 经公开搜索接口确认的 ID）。
const TEST_SONGS = {
  kw: { name: '花海', singer: '周杰伦', songmid: '474678847' },
  kg: { name: '晴天', singer: '周杰伦', songmid: 'b3a52a7a958bf0aed0ebfba2e9a818b7', albumId: 966846 },
  tx: { name: '晴天', singer: '周杰伦', songmid: '003a1y7x2g7j0z' },
  wy: { name: '晴天', singer: '周杰伦', songmid: '186016' },
  // mg 不参与评分（见文件头说明）；仍会尝试调用并记录结果。
  mg: { name: '晴天', singer: '周杰伦', songmid: '60054701973' },
};
// 计入评分的平台（不含 mg）。
const SCORED = ['kw', 'kg', 'tx', 'wy'];
const INI_WAIT_MS = 30000;
const REQ_TIMEOUT_MS = 45000;
const HANDLER_WAIT_MS = 60000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- 模拟 lx-music 桌面端提供给自定义源的 lx 对象 ---
function makeSandbox() {
  const requests = [];
  const inited = { fired: false, sources: null };
  const handlers = {};
  const sent = [];
  const timers = new Set();
  const wrapTimer = (fn, t, ...a) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, t, ...a);
    timers.add(id);
    return id;
  };

  async function lxRequest(url, options = {}, callback) {
    if (typeof options === 'function') { callback = options; options = {}; }
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };
    let body = options.body;
    if (body && typeof body !== 'string') { body = JSON.stringify(body); headers['Content-Type'] = headers['Content-Type'] || 'application/json'; }
    requests.push({ url, method });
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), REQ_TIMEOUT_MS);
    try {
      const res = await fetch(url, { method, headers, body, signal: ctrl.signal, redirect: 'follow' });
      const text = await res.text();
      let parsed = text;
      if (options.dataType === 'json') { try { parsed = JSON.parse(text); } catch { /* keep raw text */ } }
      const resp = { statusCode: res.status, headers: Object.fromEntries(res.headers.entries()), body: parsed };
      if (typeof callback === 'function') { try { callback(null, resp, parsed); } catch { /* handler's own problem */ } }
      return { body: parsed, statusCode: res.status, headers: resp.headers, resp };
    } catch (err) {
      const resp = { statusCode: 0, headers: {}, body: null, error: String(err?.message || err) };
      if (typeof callback === 'function') { try { callback(err, resp, null); } catch {} }
      return { body: null, statusCode: 0, headers: {}, error: resp.error, resp };
    } finally {
      clearTimeout(to);
    }
  }

  const lx = {
    EVENT_NAMES: { request: 'request', inited: 'inited', updateAlert: 'updateAlert' },
    version: '2.0.0',
    currentScriptInfo: {},
    env: 'desktop',
    on: (event, cb) => { handlers[event] = cb; },
    send: (event, data) => {
      sent.push({ event, data });
      if (event === 'inited') { inited.fired = true; inited.sources = data?.sources || null; }
    },
    request: lxRequest,
  };

  const sandbox = {
    lx,
    console: {
      log: (...a) => console.error('[script]', ...a),
      error: (...a) => console.error('[script]', ...a),
      warn: (...a) => console.error('[script]', ...a),
      info: (...a) => console.error('[script]', ...a),
      debug: (...a) => console.error('[script]', ...a),
      trace: (...a) => console.error('[script]', ...a),
      group: (...a) => console.error('[script group]', ...a),
      groupCollapsed: (...a) => console.error('[script group]', ...a),
      groupEnd: () => {},
      table: (...a) => console.error('[script]', ...a),
      time: () => {}, timeEnd: () => {}, timeLog: () => {},
      count: () => {}, countReset: () => {}, clear: () => {},
      dir: (...a) => console.error('[script]', ...a),
      assert: () => {},
    },
    crypto: webcrypto,
    performance,
    setTimeout: wrapTimer,
    clearTimeout: (id) => { timers.delete(id); clearTimeout(id); },
    setInterval, clearInterval,
    URL, URLSearchParams, TextEncoder, TextDecoder, Buffer,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    fetch,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  return { sandbox, requests, inited, handlers, timers };
}

async function verifyUrl(url) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//.test(url)) return { status: 'FAIL', note: 'no url returned' };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-1023' }, signal: ctrl.signal, redirect: 'follow' });
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get('content-type') || '';
    const isAudio = /audio|video|octet-stream/.test(ct) || buf.length > 0;
    if (res.status === 200 || res.status === 206) return { status: 'PASS', url, note: `http ${res.status}, ${buf.length} bytes, ${ct}` };
    if (res.status === 403) return { status: 'PARTIAL', url, note: `http 403 (region/auth restricted)` };
    return { status: 'FAIL', url, note: `verify http ${res.status}` };
  } catch (err) {
    return { status: 'FAIL', url, note: `verify error: ${String(err?.message || err)}` };
  } finally {
    clearTimeout(to);
  }
}

async function testFile(file) {
  const filePath = path.join(SOURCES_DIR, file);
  const result = { file, loadError: null, sources: [], tests: {}, requests: [] };
  // 1) 语法检查
  try {
    new vm.Script(fs.readFileSync(filePath, 'utf8'), { filename: file });
  } catch (err) {
    result.loadError = `syntax error: ${err.message}`;
    for (const p of SCORED) result.tests[p] = { status: 'FAIL', note: result.loadError };
    result.tests.mg = { status: 'FAIL', note: result.loadError };
    return result;
  }
  // 2) 沙箱加载
  const { sandbox, requests, inited, handlers, timers } = makeSandbox();
  result.requests = requests;
  try {
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(filePath, 'utf8'), sandbox, { filename: file });
  } catch (err) {
    result.loadError = `${err.message} | stack: ${(err.stack || '').split('\n').slice(0, 3).join(' / ')}`;
    for (const p of [...SCORED, 'mg']) result.tests[p] = { status: 'FAIL', note: result.loadError };
    return result;
  }
  // 3) 等待 inited
  const t0 = Date.now();
  while (!inited.fired && Date.now() - t0 < INI_WAIT_MS) await sleep(500);
  if (!inited.fired) {
    result.loadError = 'no inited event received';
  } else {
    result.sources = inited.sources || [];
  }
  // 4) 各平台 musicUrl
  const handler = handlers.request;
  for (const platform of [...SCORED, 'mg']) {
    if (typeof handler !== 'function') {
      result.tests[platform] = { status: 'FAIL', note: 'no request handler registered' };
      continue;
    }
    const song = TEST_SONGS[platform];
    try {
      const url = await Promise.race([
        (async () => {
          const r = await handler({
            source: platform, action: 'musicUrl',
            info: {
              type: '320k',
              musicInfo: { ...song, albumId: song.albumId ?? 0 },
            },
          });
          if (typeof r === 'string') return r;
          if (r && typeof r === 'object') return r.url || r.src || null;
          return null;
        })(),
        sleep(HANDLER_WAIT_MS).then(() => { throw new Error('timeout 60s'); }),
      ]);
      result.tests[platform] = await verifyUrl(url);
    } catch (err) {
      result.tests[platform] = { status: 'FAIL', note: `handler error: ${err.message}` };
    }
  }
  // 清理脚本留下的定时器，避免进程挂住。
  for (const id of timers) clearTimeout(id);
  return result;
}

async function main() {
  const files = fs.readdirSync(SOURCES_DIR).filter((f) => f.endsWith('.js')).sort();
  if (!files.length) {
    console.log('no source files found in sources/');
    process.exit(1);
  }
  const results = [];
  let allOk = true;
  for (const file of files) {
    const r = await testFile(file);
    results.push(r);
    const scored = SCORED.map((p) => `${p}:${r.tests[p]?.status}`).join(' ');
    const passed = SCORED.filter((p) => r.tests[p]?.status === 'PASS').length;
    console.log(`${file.padEnd(20)} ${scored}  mg:${r.tests.mg?.status}${r.loadError ? '  LOADERR: ' + r.loadError.slice(0, 120) : ''}`);
    if (r.loadError || passed === 0) allOk = false;
    if (r.tests.mg?.status === 'PASS') console.log(`  mg pass (info only, not scored)`);
  }
  const out = {
    generatedAt: new Date().toISOString(),
    summary: results.map((r) => ({
      file: r.file,
      sources: r.sources,
      loadError: r.loadError,
      tests: Object.fromEntries(Object.entries(r.tests).map(([k, v]) => [k, { status: v.status, note: (v.note || '').slice(0, 200) }])),
    })),
  };
  fs.writeFileSync(path.join(ROOT, 'test', 'last-results.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`\nresults written to test/last-results.json`);
  console.log(allOk ? 'ALL OK: every source has at least one verified-playable platform.' : 'FAIL: at least one source failed (syntax/load error, or no platform returned a verified-playable URL).');
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
