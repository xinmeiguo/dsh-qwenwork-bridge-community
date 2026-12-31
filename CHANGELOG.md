# Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

## [0.4.5] — 2026-12-31

### 修复

- **兼容 DSH 0.4.0-rc.2**：`engines.dsh` 与 `dsh-llm` / `dsh-llm-pi-ai` peer 范围显式加上 `^0.4.0-rc.2`（升级指南 rc.1→rc.2 仅 POSIX 文件权限变化，与插件无关；已对 rc.2 包逐项核对 API 并跑通全部测试与真实调用）。
- **密钥签发可靠性**：`MaasKeyStore` 增加 15 秒签发超时；in-flight 按账号 JWT 隔离，旧账号迟到的结果不会覆盖新账号；新增 `invalidate()` 清理失效密钥。
- **失效代数**：`invalidate()` 递增代数计数器，保证被判定失效的在途签发即使成功返回也不会写回缓存。
- **错误分类**：密钥签发网络错误/5xx → 502，登录失效 → 401，额度/权限 → 402，不再把所有失败都报成 `insufficient_quota`。
- **请求取消与超时**：本地 shim 传入 AbortController，客户端断开时取消上游请求；上游响应头 120 秒超时、流式 300 秒空闲超时；流中断时发送 SSE 错误事件。余额与签到请求增加 15 秒超时。
- **本地路由安全**：`Origin` 端口必须与 Host 一致，`Sec-Fetch-Site` 拒绝 same-site/cross-site；`/refresh` 与 `/checkin` 改为 POST。
- **账号切换**：登录态变化时清理余额、签到、刷新缓存并通知宿主刷新模型目录；异步余额/签到结果不再写回旧账号。
- **签到健壮性**：只有明确的 `AVAILABLE` 状态才自动领取，claim 仅在显式 success/claimed 时视为成功。
- **生命周期**：adapter 构造失败时关闭 shim；登出时发布 `llm/adapters-updated`。
- **流背压**：shim 尊重 socket 背压（`drain`），长回答不再把内存堆满。
- **设置实时生效**：设置卡片里关闭「每日自动签到」后，运行中的签到定时器立即停手，无需重载插件。

### 工程

- 新增 `test/*.test.mjs` 单元测试（17 项）、`npm test`/`npm run check` 脚本和 GitHub Actions CI。
- README 修正图片输入说明与本地路由方法。

### 新增

- **插件设置卡片**：浏览器端注册 `plugins.bundle.config` 槽位（与 dsh-workbuddy-bridge 相同的机制），在插件页提供「千问办公数据目录 / 启动时验证登录态 / 每日自动签到」三个字段的图形界面，改动通过 `configForms` 写回宿主插件的 `llm-qwenwork` 配置命名空间，不再需要手改配置文件。
- **运行状态卡片**：设置页下方显示账号、可用积分、引擎密钥状态与最近错误，并提供「重新验证」按钮（POST /refresh 强制重签密钥）——修改登录文件位置后一键确认恢复。

## [0.4.4] — 2026-12-29

### 变更

- 图标统一换成「千仔鱼」形象：`icon.svg`（内嵌压缩 WebP）、`assets/icon-180.png`、`assets/icon.webp` 与 GitHub 仓库/市场索引图标一致，后续版本沿用此图标。

## [0.4.3] — 2026-12-28

### 变更

- 插件页标题恢复为「DSH 千问办公 Bridge」（英文 `DSH QwenWork Bridge`），去掉「社区维护版」字样；包名仍为 `dsh-qwenwork-bridge-community`，用于区分 npm 与安装源。

## [0.4.2] — 2026-12-28

### 变更

- GitHub 仓库正式改名为 `xinmeiguo/dsh-qwenwork-bridge-community`，同步更新 `package.json`、README 与所有安装链接。

## [0.4.1] — 2026-12-28

### 变更

- **独立社区维护版**：包名改为 `dsh-qwenwork-bridge-community`，displayName 改为「DSH 千问办公 Bridge（社区维护版）」，作者与仓库/homepage/issues 指向 `xinmeiguo`。插件 patch、browser client 模块 id、本地路由与日志前缀同步改名，避免与原作者包冲突；本地主密钥缓存目录保持不变。
- 补全 npm/DSH 插件管理页元数据：keywords、repository、homepage、bugs、locale `meta.title` / `meta.description`；README 增加安装、市场索引与迁移说明。

### 修复

- **兼容 DSH 0.4.0-rc.1**：`engines.dsh` 放宽为 `^0.2.2-rc.3 || ^0.3.0-rc.2 || ^0.4.0-rc.1`，`dsh-llm` / `dsh-llm-pi-ai` peer 范围同步放宽。DSH 0.4 中本插件使用的 `PiAiAdapter`、`resolveRetryPolicy`、`createProvider`、`webServer.register` 与客户端 `conversation.input.right` / `modelDirectories` 接口均保持不变。

## [0.4.0] — 2026-12-28

### 修复

- **兼容 DSH 0.4.0-rc.1**：首次放宽 `engines.dsh` 与 peerDependencies 到 0.4.0-rc.1。

## [0.3.2] — 2026-12-15

### 修复

- **兼容 DSH 0.3.0-rc.2**：`engines.dsh` 放宽为 `^0.2.2-rc.3 || ^0.3.0-rc.2`，`dsh-llm` / `dsh-llm-pi-ai` 的 peer 范围同步放宽；手写的 adapter profile 补上 DSH 0.3 新增的 `requestImageBudgetCount`（默认值 20），修复 HTTP 路由在 0.3 默认要求认证后拿不到数据的问题（显式声明 `auth: 'required'`）。
- 状态、刷新、余额、签到四个本地路由显式声明 `auth: 'required'`，浏览器同源请求会自动带上登录 cookie。

## [0.3.1] — 2026-11-30

### 变更

- **积分显示改成 WorkBuddy 那样**：从输入框下方的 `conversation.input.dock` 挪到 `conversation.input.right`，位置变成模型选择器左侧、与推理等级同一行。
- **只在选中千问办公的模型时显示**：读会话当前的选择（`ctx.modelDirectories`），选到别的 provider 就什么都不画、也不再去查余额。
- 从「按钮」改成「读数」：去掉 hover 底色与点击刷新，硬币图形 + 数字，悬停出完整句子。
- 轮询 60 秒 → 120 秒，并补一个窗口 focus 时重读。
- 读不到时不画（原来是显示 `—`，容易被读成一个余额）。
- `package.json` 的 `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-model-selection`（读当前选择需要它）。

## [0.3.0] — 2026-11-26

### 新增

- **每日签到**：启动 8 秒后查一次 `daily-check-in` 状态，命中活动且今天没签就自动领；每个北京日 0 点后重跑一次。
- `lib/checkin.js`：`GET/POST {gateway}/sash/api/v1/me/daily-check-in/{status,claim}`。
- 活动是否开放由千问办公远端配置 `announcement:credits-growth-card` 决定，未投放的账号接口直接 404 —— 这种情况记成 `supported: false` 并静默跳过，不报错。
- 领到积分后立刻让积分角标缓存失效，下一次刷新就是新数字。
- 新路由 `GET /plugins/dsh-qwenwork-bridge/checkin`（`?force=1` 手动触发）。
- 配置项 `autoCheckin`（默认开）。

## [0.2.0] — 2026-11-26

### 新增

- **积分角标**：输入框下方的 dock 里显示当前账号剩余积分，挂在 `conversation.input.dock` 槽位。点击强制刷新，60 秒自动轮询，积分耗尽时变红，读取失败保留旧值并降低透明度。
- `lib/balance.js`：读千问办公自己的账号上下文接口（`account-context` 的 `quota.remaining`），带客户端版本头。
- 新路由 `GET /plugins/dsh-qwenwork-bridge/balance`（`?force=1` 穿透缓存），宿主侧 30 秒缓存。
- `client.js` 浏览器模块，通过 `dsh.client` 段随插件一起加载。

## [0.1.0] — 2026-11-25

首个版本。

### 新增

- 把千问办公（QwenWork）的 14 个内置模型接进 DSH，注册为 `qwenwork` 路由。
- 凭据链：`Local State` 的 DPAPI 保护主密钥 → OSCrypt 解 `auth-v2.dat` 得账号 JWT，主密钥缓存在 `~/.dsh/qwenwork-bridge/storage-key.txt`。
- MaaS 密钥：用 JWT 向 `gateway.qwenwork.cn/api/desktop-sessions` 换 2 小时 TTL 的 `sk-mm-v1.…`，到期前 10 分钟续签，失败 30 秒退避，in-flight 去重。
- 本地回环 shim（`127.0.0.1` 随机端口 + 随机 Bearer + 回环校验），流式原样搬字节。
- 状态码映射：401/403 → 401，402/429 → **402**，404 → 404，≥500 → 502。
- 只读状态路由 `/plugins/dsh-qwenwork-bridge/status` 与 `/refresh`。
