# 应用内更新（electron-updater）

> 代码是唯一真源。本文解释 `src/main/updater/`、`src/main/ipc/update.ts`、
> `src/shared/update.ts` 与更新 UI 的契约；行为冲突时以代码为准。
>
> 最后核对：2026-12-20（v1.3.0）

## 1. 边界与入口

应用内更新只覆盖**已打包的 Windows 安装版**：

| 条件                                     | 结果                                                      |
| ---------------------------------------- | --------------------------------------------------------- |
| `app.isPackaged === true` 且存在更新配置 | `supported = true`，可使用检查 / 下载 / 安装              |
| 开发态（`npm run dev` / 未打包预览）     | `supported = false`，状态 `unsupported`，所有操作安全空转 |
| 打包但缺少 `resources/app-update.yml`    | `supported = false`，同样回到 `unsupported`，不抛异常     |

判定在 `src/main/updater/index.ts` 的 `initUpdater()` 中完成；主进程入口在
`registerIpc()` 之后、创建窗口之前调用它（`src/main/index.ts`）。窗口
`ready-to-show` 后再延迟 `AUTO_UPDATE_CHECK_DELAY_MS`（10 秒）触发一次静默检查。

更新源由 `electron-builder.yml` 的 `publish` 段声明：

```yaml
publish:
  provider: github
  owner: Moon-AndBack
  repo: writers-forge
```

electron-builder 打包时据此生成 `resources/app-update.yml`。`npm run build:win`
固定带 `--publish never`，即**只构建、不上传**；发布动作由维护者手动完成，避免
CI 或本地脚本误发。

`electron-builder.yml` 的 `releaseInfo.releaseNotesFile` 指向根目录
`release-notes.md`（Markdown）；构建期把原文写入 `latest.yml` 的 `releaseNotes`，
应用内更新按 Markdown 安全渲染。若 `latest.yml` 缺少该字段，electron-updater 会
回退读取 GitHub Atom 的 HTML，因此发版前必须先更新 `release-notes.md`。

## 2. 通道与状态机

### 2.1 IPC / preload

| 通道                 | 入参       | 返回          | 说明                                            |
| -------------------- | ---------- | ------------- | ----------------------------------------------- |
| `update:getState`    | —          | `UpdateState` | 读取完整状态，同时刷新 settings 中的更新偏好    |
| `update:check`       | —          | `UpdateState` | 手动检查；失败写 `status='error'` + `errorCode` |
| `update:download`    | —          | `UpdateState` | 手动下载；差量优先，自动整包回退                |
| `update:install`     | —          | `boolean`     | 仅 `downloaded` 返回 true；应用退出并重启       |
| `update:skip`        | `version?` | `UpdateState` | 跳过当前可用版本；版本不匹配则忽略              |
| `update:clearSkip`   | —          | `UpdateState` | 清除跳过记录，恢复可更新提示                    |
| `update:state`（推） | —          | `UpdateState` | 主进程广播；下载进度约 150ms 节流               |

preload 暴露面为 `window.api.update`（`src/preload/api/update.ts`）。渲染层不直接
接触 `electron-updater`，也不解析发布说明以外的原始错误。

### 2.2 状态

状态 / 错误码的唯一真源是 `src/shared/update.ts`：

| 状态          | 含义                                 | UI 动作                                      |
| ------------- | ------------------------------------ | -------------------------------------------- |
| `idle`        | 尚未检查                             | 检查更新 / 打开发布页                        |
| `checking`    | 正在连接更新源                       | 加载态，禁止重复检查                         |
| `available`   | 发现更高版本                         | 下载更新 / 跳过此版本 / 打开发布页           |
| `skipped`     | 当前可用版本被用户跳过               | 取消跳过 / 检查更新 / 打开发布页             |
| `downloading` | 正在下载                             | 进度条（百分比 / 字节 / 速度），禁止重复下载 |
| `downloaded`  | 安装包已就绪                         | 重启并安装（二次确认）/ 打开发布页           |
| `up-to-date`  | 当前已是最新版本                     | 检查更新 / 打开发布页                        |
| `error`       | 检查或下载失败                       | 重试 / 打开发布页；只显示错误码文案          |
| `unsupported` | 开发版或缺少更新配置，不能应用内更新 | 打开发布页手动下载                           |

错误码只用于 UI 文案映射，不向渲染层发送原始异常文本：

| 错误码      | 典型来源                           |
| ----------- | ---------------------------------- |
| `network`   | DNS / 连接重置 / 超时 / 断网       |
| `http`      | 401 / 403 / 429 / 5xx 等 HTTP 状态 |
| `not-found` | `latest.yml` 404                   |
| `checksum`  | sha512 校验失败                    |
| `signature` | 安装包签名校验失败                 |
| `disk`      | 磁盘空间不足 / 无写入权限          |
| `unknown`   | 未归一化的异常                     |

静默自动检查失败只落日志，不把状态改成 `error`；手动检查与手动下载才广播错误。

### 2.3 偏好键

| settings 键             | 默认    | 作用                                       |
| ----------------------- | ------- | ------------------------------------------ |
| `update:autoCheck`      | `true`  | 启动静默检查开关（设置页「自动检查更新」） |
| `update:autoDownload`   | `false` | 预留；当前实现固定手动下载                 |
| `update:skippedVersion` | 无      | 用户跳过的版本号                           |

读取口径为「缺省按默认，仅显式 `'true'` 为真」；写入失败不阻断更新流程，只沿用内存值。

## 3. 差量下载与回退

- `autoUpdater.disableDifferentialDownload = false`：保持 electron-updater 默认的
  差量优先策略。
- NSIS 安装包旁的 `.blockmap` 存在、且旧安装文件仍可定位时，只下载变化块；
  任一前提不满足时 electron-updater **自动回退整包**，业务层不需要分支。
- 手动下载固定 `autoUpdater.autoDownload = false`；检查完成后不会偷偷下载。
- 安装固定 `autoInstallOnAppQuit = false`：退出应用不会静默安装，必须由用户点
  「重启并安装」。
- 升级方向 `allowDowngrade = false`、`allowPrerelease = false`：只升不降，不接收
  预发布版。

## 4. 发布清单

发布新版本时按顺序执行（以 v1.1.0 为例）：

1. 更新根目录 `release-notes.md`（Markdown）：作为本次发布说明，构建时会被内嵌进
   `latest.yml` 的 `releaseNotes`；GitHub Release 正文可复制同一份 Markdown 供网页展示。
2. 更新 `package.json` 版本（`npm version 1.1.0 --no-git-tag-version`），确认
   `package-lock.json` 同步。
3. 运行 `npm run typecheck`、`npm run lint`、`npm run build`、`npm run format:check`。
4. 运行 `npm run build:win`，产物在 `dist/`；确认安装包、`latest.yml` 与
   `*.exe.blockmap` 均存在，且 `latest.yml` 顶层含 Markdown 原文的 `releaseNotes`。
5. 在 GitHub 创建 tag / Release（如 `v1.1.0`），上传**同一批**产物：安装包、
   `latest.yml`、`*.blockmap`。不要手工编辑 `latest.yml` 的 `sha512` / `path`。
6. 在 Release 说明中使用 `release-notes.md` 的同一份 Markdown 写清用户可见变化。
7. 用一台已安装旧版的机器做人工验收：发现新版本、差量下载、重启安装、版本号变化。
8. 确认 `latest.yml` 指向的版本号高于当前线上版本，否则客户端不会提示更新。

`build:win` 固定 `--publish never`，以上上传步骤必须手动完成；上传前确认 GitHub
账号与 token 权限，避免把测试包发到正式 Release。

## 5. 签名边界与信任模型

当前 Windows 安装包**未做代码签名**，`latest.yml` 也**不是签名文件**：

- electron-updater 会校验安装包的 `sha512`，但 `sha512` 只证明「下载内容与
  `latest.yml` 记录一致」，**不证明发布者身份**。若 GitHub 账号 / Release 被篡改，
  攻击者可以同时替换安装包与 `latest.yml` 中的哈希。
- 因此当前信任根是 **GitHub 账号与仓库发布权限**：必须启用 2FA、限制 Release
  写权限、保护 tag；发现账号异常时立即撤下 Release 并发布安全公告。
- `checksum` 错误码用于发现传输损坏 / CDN 截断；`signature` 错误码只在未来接入
  代码签名后才有实际拦截意义。
- Windows SmartScreen 会因未签名提示「Windows 已保护你的电脑」；这是预期行为，
  不是更新失败。用户可按「更多信息 → 仍要运行」继续安装。
- **证书策略**：取得代码签名证书后，在 `electron-builder.yml` 配置
  `win.signingHashAlgorithms` / `certificateSubjectName`（或 CI 密钥），并在
  `docs/integrations/updates.md` 与 README 同步改写本节；启用签名前不得宣称
  「安装包已验证发布者」。

## 6. 从 1.0.0 迁移

v1.0.0 **不包含应用内更新**（没有 updater、没有 `app-update.yml`、没有 `update:*`
通道），因此：

1. 1.0.0 用户必须到 [GitHub Releases](https://github.com/Moon-AndBack/writers-forge/releases)
   手动下载并安装一次 v1.1.0 或更高版本。
2. 从 v1.1.0 起，安装包内才带有更新配置与更新服务；之后的新版本可通过
   「设置 → 关于与更新」或帮助弹窗的紧凑更新条检查、下载、重启安装。
3. 手动安装覆盖升级不会删除本机数据目录；升级前仍建议先做一次本地备份。
4. 开发态 / 未打包预览始终显示 `unsupported`，这是预期行为，不是发布包缺陷。

## 7. 排障

- **一直显示不支持**：确认是安装版、`resources/app-update.yml` 存在；开发态属预期。
- **检查失败但无错误详情**：UI 只展示错误码文案；完整异常在
  `userData/logs/main.log` 的 `updater` scope 中（可能含 URL，不含密钥）。
- **下载没有进度**：进度推送按 150ms 节流，短下载可能直接跳到完成。
- **下载完成但无法安装**：仅 `status='downloaded'` 时 `update:install` 返回 true；
  检查日志中是否有校验 / 权限错误。
- **发布后客户端无提示**：核对 `latest.yml` 的 `version` 是否高于客户端版本、
  Release 是否为正式（非 draft / prerelease）、owner / repo 是否与
  `electron-builder.yml` 一致。
