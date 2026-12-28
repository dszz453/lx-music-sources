# 洛雪音乐音源

为 [洛雪音乐](https://github.com/lyswhut/lx-music-desktop)（lx-music，开源音乐播放器）同步的第三方自定义音源。音源是 `.js` 脚本，导入后洛雪音乐可以通过它从酷我、酷狗、QQ 音乐、网易云、咪咕等平台取歌播放。

> “落雪”是常见误写，正确名称是**洛雪音乐**。

## 导入方法

### 方法一：在线导入（推荐）

洛雪音乐 → 设置 → 自定义源管理 → 在线导入，粘贴以下任一地址：

**落雪云更新音源（推荐，自动更新，桌面端启动时自动拉取当日可用成员）：**

```
https://raw.githubusercontent.com/moxi5445/lx-music-cloud/main/lx-cloud.js
```

**聚合源（四源合一）：**

```
https://raw.githubusercontent.com/dszz453/lx-music-sources/main/sources/juhe.js
```

**K×H 源：**

```
https://raw.githubusercontent.com/dszz453/lx-music-sources/main/sources/kh.js
```

**Fish 源：**

```
https://raw.githubusercontent.com/dszz453/lx-music-sources/main/sources/fish-music.js
```

> GitHub 直连失败时，可把 `raw.githubusercontent.com` 换成 `cdn.jsdelivr.net/gh/<作者>/<仓库>@<分支>` 镜像地址，例如 `https://cdn.jsdelivr.net/gh/liuyunss/LX-source@master/juhe.js`。

### 方法二：本地导入

下载本仓库 `sources/` 下的 `.js` 文件，在洛雪音乐 → 设置 → 自定义源管理 → 本地导入，选择文件即可。

## 音源列表

最后测试：2026-12-28（模拟洛雪音乐环境真实取链 + 播放链接 Range 请求验证）。

| 音源 | 文件 | 平台 | 状态 |
| --- | --- | --- | --- |
| 落雪云更新音源（实测）v2026.12.28 | `sources/lx-cloud.js` | 酷我 ✅ / 酷狗 ✅ / 网易 ✅ / QQ 未验证 / 咪咕 未验证 | ✅ 可用 |
| 多源聚合音源 v2.0.0 | `sources/juhe.js` | 酷我 ✅ / 酷狗 ✅ / QQ ✅ / 网易 未验证 / 咪咕 未验证 | ✅ 可用 |
| K×H 测试 v1.7.17 | `sources/kh.js` | 酷我 ✅ / 酷狗 ✅ / 网易 未验证 / QQ 未验证 / 咪咕 未验证 | ✅ 可用 |
| fish_music v1.9.0 | `sources/fish-music.js` | 酷狗 ✅ / QQ ✅ / 酷我 未验证 / 网易 ❌ / 咪咕 未验证 | ⚠️ 部分可用 |

- ✅ = 在多轮测试中至少一次返回了可播放链接并经 Range 请求验证（HTTP 200/206）。聚合类音源后端众多，同一平台在不同轮次的结果可能波动；上表为多轮综合，最新单轮结果见 `test/last-results.json`。
- ❌ = 本次测试未返回可用链接。
- 未验证 = 本次测试未能验证，多为测试机网络环境受限（QQ / 网易相关接口从测试机出口访问缓慢或不可达；咪咕测试曲目 ID 未经公开接口确认），**不代表音源本身失效**。上游仓库的每日自检（2026-12-28）称聚合源网易、QQ 均可用，K×H 源网易可用、QQ 不可用，Fish 源 QQ 可用。

完整测试结果见 `sources.json`（每平台状态与备注）和 `test/last-results.json`。

## 同步来源

| 文件 | 上游仓库 | 上游地址 |
| --- | --- | --- |
| `lx-cloud.js` | moxi5445/lx-music-cloud（14 ⭐，每日自动构建） | https://github.com/moxi5445/lx-music-cloud |
| `juhe.js`、`kh.js`、`fish-music.js` | liuyunss/LX-source（219 ⭐，每日自动检测） | https://github.com/liuyunss/LX-source |

同步清单在 `sync-config.json`，改动该文件即可增删同步的音源。

## 每日自动测试与更新

`.github/workflows/daily-test-update.yml` 每天 **01:00 UTC（北京时间 09:00）** 自动运行，也可手动触发（Actions → 每日测试与同步音源 → Run workflow）：

1. 运行 `node test/test-sources.mjs`，对 `sources/` 下每个音源做语法检查、沙箱加载和真实取链验证；任一音源没有任何平台通过时退出非零，job 标红；
2. 运行 `node scripts/sync.mjs`，按 `sync-config.json` 从上游拉取最新文件；
3. 复测一次，更新 `sources.json` 与 `test/last-results.json`；
4. 有变化时用内置 `GITHUB_TOKEN` 自动提交并推送（`permissions: contents: write`），不需要其他 secret。

本地手动测试：

```bash
node test/test-sources.mjs
```

本地手动同步：

```bash
node scripts/sync.mjs
```

## 未收录的音源及原因

本次实测中以下候选未通过（2026-12-28，测试机环境），故未收录：

| 候选 | 原因 |
| --- | --- |
| pdone/lx-music-source 的 allinone、fish、changqing、flower、huibq | 全部平台未返回可验证的播放链接：部分后端接口 410 / 522 / 超时，部分脚本依赖远程配置加载失败 |
| liuyunss/LX-source 的 dialen、qingliang、xingchen | 接口限流、403、超时或返回无效地址 |
| liuyunss/LX-source 的 sixyin-v1.2.1 | 内置环境校验，自动化检测不适用（上游自述）；且其代码高度混淆无法审计 |
| pdone/lx-music-source 的 lx/latest.js | **未下载、未测试、未收录**：社区报告称该文件含立即关闭 Windows 的调用 |

另有 pdone/lx-music-source（约 14,000 ⭐）是最大的社区音源集合，见 https://github.com/pdone/lx-music-source ；skxingyu/lx_music-（551 ⭐）以 zip 包形式发布，不适合按文件同步。

## 注意事项

- 音源均为**第三方社区作品**，版权归各自原作者 / 上游仓库所有；上游未声明开源协议，本仓库仅作同步镜像。如上游作者要求，将立即移除相应文件。本仓库自有内容（README、测试与同步脚本、workflow）采用 MIT 协议，见 `LICENSE`。
- 第三方音源随时可能因平台接口变化而失效；失效时先等每日自动同步更新，或换用上表其他音源，或直接从上游仓库导入最新版。
- 音源脚本会在你的设备上执行网络请求，只从可信的上游导入，不要导入来历不明的脚本。本仓库收录的文件均经过语法检查与危险代码模式扫描（`require(` / `process.` / `eval(` 等），但部分文件高度混淆，无法靠阅读完整审计，导入即代表你接受该风险。
- 本仓库与洛雪音乐官方无关。
