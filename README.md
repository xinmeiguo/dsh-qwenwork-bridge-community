# dsh-qwenwork-bridge-community

[![npm version](https://img.shields.io/npm/v/dsh-qwenwork-bridge-community)](https://www.npmjs.com/package/dsh-qwenwork-bridge-community)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**社区维护版**：把 **[千问办公](https://qwenwork.cn)（QwenWork）桌面端自带的模型**接进 [DeepSeek Harness](https://github.com/deepseek-ai) 的模型选择器。fork 自 [@clown-lee/dsh-qwenwork-bridge](https://github.com/clown-lee/dsh-qwenwork-bridge)，原仓库停止维护后由 [@xinmeiguo](https://github.com/xinmeiguo) 继续适配新版 DSH 并发布。

装完重启，选择器里就会出现一个「千问办公」分组，**选中它的模型时模型选择器左侧会显示剩余积分**。复用千问办公自己的登录态 —— 不需要 API Key，不需要额外登录，也不复制 token 到别处。

<p align="center">
  <img src="assets/icon-180.png" width="88" alt="千仔鱼 — dsh-qwenwork-bridge-community">
</p>

| | |
|---|---|
| 包名 | `dsh-qwenwork-bridge-community` |
| 平台 | Windows（主密钥走 Windows DPAPI） |
| 宿主 | DSH `^0.2.2-rc.3`、`^0.3.0-rc.2`、`^0.4.0-rc.1` 或 `^0.4.0-rc.2` |
| 依赖 | 无第三方运行时依赖 |
| 维护 | 社区维护版，独立于原作者仓库 |
| 许可 | MIT |

## 快速开始

**方式一：DSH 插件页（推荐）**

打开 DSH → **插件** → **添加插件**，粘贴以下任一 spec：

```text
dsh-qwenwork-bridge-community
```

或固定 GitHub 提交：

```text
github:xinmeiguo/dsh-qwenwork-bridge-community#<commit>
```

装完在插件页启用 **DSH 千问办公 Bridge**，然后**重启 DSH**；模型选择器里就会出现「千问办公」分组。

**方式二：命令行（非桌面 profile）**

```sh
dsh plugin --profile <profile> add dsh-qwenwork-bridge-community
```

> 桌面版 `desktop` profile 由 Electron 应用独占管理，请用插件页安装；命令行 `dsh plugin --profile desktop` 会被拒绝。

**方式三：自定义插件市场索引**

启用实验性 **Custom plugin indexes**，在「发现」标签页 →「添加索引源」粘贴：

```text
https://xinmeiguo.github.io/dsh-qwenwork-bridge-community/index.json
```

然后即可搜索 `qwenwork` 或 `dsh-qwenwork-bridge-community`。也可以添加社区聚合索引（如 `https://dshopen.org/index.json`）来发现本插件。索引格式见 [plugin-market.md](https://github.com/deepseek-ai/deepseek-harness/blob/main/docs/user/guide/plugin-market.md)。

前置：本机已安装并**已登录**千问办公桌面端（`%APPDATA%\QwenWorkCN`）。没登录时分组不显示，登录后最多等 30 秒。

## 接入的模型

| 模型 | 上游 id | 倍率 |
| --- | --- | --- |
| Flash | `flash` | 0.1 |
| Pro | `pro` | 1.0 |
| Qwen4-Max | `qwen4-max` | 1.6 |
| Qwen3.8-Max | `qwen3.8-max-preview` | 1.8 |
| Qwen3.8-Flash | `qwen3.8-flash` | 0.1 |
| GLM-5.4 | `glm-5.4` | 1.2 |
| Ling-3.1-Flash | `ling-3.1-flash` | 0.1 |
| DeepSeek-V4.1-Flash | `deepseek-flash` | 0.1 |
| DeepSeek-V4-Pro | `deepseek-v4-pro` | 0.2 |
| GLM-5.3 | `glm-5.3` | 1.2 |
| GLM-5.3-Flash | `glm-5.3-flash` | 0.2 |
| Kimi-K3.1-Pro | `kimi-k3.1-pro` | 2.4 |
| MiniMax-M3.1-Flash | `minimax-m3.1-flash` | 0.2 |
| Step-5-Preview | `step-5-preview` | 0.7 |

全部模型上下文窗口 100 万 token，上游原生支持流式输出与工具调用，思考过程以 `reasoning_content` 原样透传。上游也支持图片输入，但当前插件为纯文本模型声明，暂未接入 DSH 附件服务，因此暂时不能在 DSH 中发送图片。

## 积分读数

**紧贴模型选择器左侧**显示当前账号还剩多少积分，样式与 WorkBuddy 插件一致：

```text
（硬币）2073.75
```

- **只在会话选中千问办公的模型时出现** —— 积分属于千问办公账号，摆在别的 provider 旁边会描述一份它没花过的账
- 它是读数不是按钮：没有 hover 底色，也不响应点击；悬停出完整句子（套餐名 + 可用积分）
- 120 秒自动轮询，窗口重新获得焦点时补一次（宿主侧另有 30 秒缓存，不会频繁打上游）
- 积分耗尽时数字变红
- 读不到就不画 —— 不拿 `0` 或 `—` 冒充余额

数据来自千问办公客户端自己用的账号上下文接口（`account-context` 的 `quota.remaining`），和 App 里看到的数字是同一个来源。

## 插件设置与运行状态

在 DSH 插件页打开本插件，即可图形化配置并查看运行状态，不必手改配置文件：

- **千问办公数据目录**：包含 `auth-v2.dat` 的 userData 目录；留空用 `%APPDATA%\QwenWorkCN`，安装在别的盘或绿色版才需要填。
- **启动时验证登录态**：DSH 启动时读取一次登录态并预签引擎密钥。
- **每日自动签到**：账号有签到活动时自动领取。
- **运行状态卡片**：显示当前账号（用户名 · 套餐）、可用积分、引擎密钥状态与到期时间、最近错误；右下角**「重新验证」**按钮强制重签一次引擎密钥并刷新全部状态——修改千问办公数据目录或重新登录后，点它即可确认恢复。

所有改动保存后立即生效；手改 profile 配置文件等效。

## 每日签到

千问办公的签到现在是**运营活动**：只有远端下发了 `announcement:credits-growth-card` 且 `checkinEnabled: true` 的账号才有入口，接口对其他人直接 404。所以插件这样处理：

- 启动 8 秒后查一次状态，命中活动且今天没签就自动领；每个北京日 0 点后重跑
- 没有活动（`supported: false`）就静默跳过 —— 这不是故障
- 领到积分后积分角标会立刻去查新数字
- 手动触发：`POST /plugins/dsh-qwenwork-bridge-community/checkin`（`?force=1` 跳过本地记忆）
- 关掉：配置项 `autoCheckin: false`（设置卡片里关掉后运行中的定时器立即停手，实时生效）

如果你在千问办公里从来没看到过「签到」，那就是这个账号没有活动，插件也不会空转。

## 它是怎么工作的

```text
  DSH 模型选择器
       │  pi-ai / openai-completions
       ▼
  本地回环 shim（127.0.0.1，随机 Bearer）      ← 每个请求现取一枚短期密钥
       │  POST {engine}/v1/chat/completions
       ▼
  千问办公上游
```

1. **读登录态**：从 `%APPDATA%\QwenWorkCN\auth-v2.dat` 解出账号 JWT。那个文件是 Electron `safeStorage` 的输出，格式是 Chromium OSCrypt：`v10` 前缀 + AES-256-GCM；主密钥被 DPAPI 保护在 `Local State` 的 `os_crypt.encrypted_key` 里。插件借用一次 `powershell.exe` 的 `ProtectedData` 把主密钥解出来，之后缓存在 `~/.dsh/qwenwork-bridge/storage-key.txt`，不再起子进程。
2. **换引擎密钥**：桌面端的推理不是拿账号 JWT 直接调的，而是先用 JWT 向 `https://gateway.qwenwork.cn/api/desktop-sessions` 换一枚 2 小时 TTL 的 MaaS 密钥（`sk-mm-v1.…`）。插件照做，并在到期前 10 分钟自动续期，失败有 30 秒退避，单次签发有 15 秒超时。
3. **转发**：上游本身就是 OpenAI 兼容接口，所以 shim 不翻译协议，只注入 `Authorization` 并把上游的 401/402/429 映射成 pi-ai 认得的形状。

登录态每次要发请求才现读，所以你在千问办公里退出或重新登录之后，下一次对话立刻生效，不用重启 DSH。

## 配置

| 项 | 默认 | 说明 |
| --- | --- | --- |
| `userDataDir` | 空 | 千问办公的 userData 目录；留空用 `%APPDATA%\QwenWorkCN`。装在别的盘或用了绿色版才需要填。 |
| `refreshCatalogOnStart` | `true` | 启动时验证一次登录态并预签引擎密钥。 |
| `autoCheckin` | `true` | 每日自动领取签到积分（账号有活动时才生效）。 |

以上配置在 DSH 插件页打开本插件即可图形化修改（数据目录、启动验证、每日签到），保存后立即生效；手改 profile 配置文件也是等效的。

## 状态与排错

本地路由（仅回环、同源且需 DSH 登录态可访问；会改变状态的路由使用 POST）：

- `GET /plugins/dsh-qwenwork-bridge-community/status` — 登录态、引擎密钥、模型清单
- `POST /plugins/dsh-qwenwork-bridge-community/refresh` — 强制重签一次引擎密钥并刷新状态
- `GET /plugins/dsh-qwenwork-bridge-community/balance` — 积分余额（`?force=1` 穿透 30 秒缓存）
- `POST /plugins/dsh-qwenwork-bridge-community/checkin` — 签到状态与手动触发

常见错误：

| 现象 | 原因 |
| --- | --- |
| 选择器里没有「千问办公」分组 | 插件没启用，或 DSH 没重启 |
| 状态里 `signedIn: false` | 千问办公没登录；登录后最多等 30 秒 |
| 对话报 401 `engine_key_unavailable` | 千问办公未登录，或登录态已过期 |
| 对话报 502 `engine_key_unavailable` | 密钥签发接口网络失败、超时或返回 5xx，可重试 |
| 对话报 504 `upstream_timeout` | 上游响应头或流空闲超时，可重试 |
| 对话报 402 `insufficient_quota` | 额度用完了 |
| 积分角标一直不显示 | 千问办公没登录，或 `userDataDir` 指错了 |

## 已知限制

- **只支持 Windows**：主密钥那一步依赖 DPAPI；macOS 的 Keychain 分支没有实现。
- **免费版可能拿不到通道**：实测本机账号能签发密钥并正常对话，但如果你的套餐把「API 端点」权限关掉了，签发会被拒。
- **模型清单是内置快照**：上游没有 `GET /v1/models`（实测 404），清单来自桌面端的 `chat-modes-v2` 目录响应。千问办公更新模型之后，需要跟着改 `lib/catalog.js` 里的 `BUILTIN_MODELS`。
- **没有独立计费信息**：这些模型走订阅额度，`cost` 一律报 0。

## 隐私

| 读什么 | 为什么 |
|---|---|
| `%APPDATA%\QwenWorkCN\auth-v2.dat` | 账号 JWT |
| `%APPDATA%\QwenWorkCN\Local State` | DPAPI 保护的 OSCrypt 主密钥 |
| `~/.dsh/qwenwork-bridge/storage-key.txt` | 缓存解出来的主密钥（仅本机，明文） |

只请求 `gateway.qwenwork.cn` 与签发结果里的引擎地址（如 `api9.qwenwork.cn`）。不联网上报、不修改 App 自己的文件。

## 从原版迁移

本项目 fork 自 [clown-lee/dsh-qwenwork-bridge](https://github.com/clown-lee/dsh-qwenwork-bridge)，保留原作者 `clown-lee` 的 MIT 版权声明；社区维护版对图标、名称及兼容性做了调整。

如果你之前安装过 `dsh-qwenwork-bridge`（原作者仓库或旧 fork），请先在插件页移除旧包，再安装本社区版。两者包名不同，但共用同一个本地缓存目录 `~/.dsh/qwenwork-bridge/storage-key.txt`，因此不需要重新登录千问办公。

## 免责声明

本项目只是把本机已登录的桌面应用接到自己的 agent 上，不对任何服务条款的适用性负责。请自行确认这样使用符合千问办公的用户协议。

本项目与阿里云、通义千问、千问办公、DeepSeek 及原作者均无关联，未获其授权或认可；文中出现的名称仅用于描述兼容关系，商标权利归各自所有。

## 许可

MIT
