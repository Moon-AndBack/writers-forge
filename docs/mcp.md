# MCP 接入（Model Context Protocol）

Writer's Forge 提供本机 MCP 服务：在应用「设置 → MCP」开启「启用 MCP 服务」后，外部 AI 客户端（Claude Desktop、Cursor、OpenCode 等）可通过 **101 个 MCP 工具（只读 30 + 写入 71）**读写全业务模块数据，覆盖书架书籍与封面、卷章正文与回收站、搜索替换、大纲、剧情与时间线、统一设定库、伏笔、灵感与违禁词词库。

> 口径：代码是唯一真源。协议与 op 白名单见 `src/shared/mcp/bridgeProtocol.ts` 与 `src/shared/mcp/ops/`，主进程实现见 `src/main/mcp/`，MCP stdio 薄进程见 `mcp-server/src/`，全部工具与关键参数见 [`mcp-tools.md`](./mcp-tools.md)。与本文冲突时以源码为准。

## 1. 能做什么：101 个工具

MCP 进程启动时默认注册全部 101 个工具；**能否执行**由应用侧「设置 → MCP」的总开关与写操作确认开关决定。MCP 服务关闭或应用未运行时，桥接不监听，任何调用都返回 `BRIDGE_UNAVAILABLE`。

| 模块                                 | 只读   | 写入   | 覆盖内容                                                  |
| ------------------------------------ | ------ | ------ | --------------------------------------------------------- |
| books                                | 5      | 7      | 书籍元信息 / 统计、分类、书架统计、封面读设删与教学书恢复 |
| chapters / volumes / trash / replace | 6      | 19     | 卷章结构、正文读写、回收站软删还原与彻底删除、搜索与替换  |
| outline                              | 2      | 11     | 大纲结构 / 卷纲正文、条目增删改排移、正文保存、回收站     |
| plot / timeline                      | 2      | 11     | 剧情线、场景正文与关联实体、时间线增改选删                |
| world                                | 8      | 10     | 统一设定库实体、子类分类、通用关系与语义码字典            |
| threads（伏笔 / 灵感）               | 5      | 9      | 伏笔锚点 / 回收 / 废弃、灵感与标签                        |
| cleanWords（违禁词）                 | 2      | 4      | 全局违禁词库列表 / 汇总、导入、启停与删除                 |
| **合计**                             | **30** | **71** | **101**                                                   |

- 完整工具名、参数与逐条限制见 [`mcp-tools.md`](./mcp-tools.md)。
- 只读工具直接转发；写工具（含破坏性操作）统一经受「MCP 写操作确认」开关、写前落盘与写后刷新流程。
- 没有通用批量写 / 任意调用工具；唯一批量正文写工具是 `replace_text_in_chapters` 同步事务替换。

## 2. 启动与开关

### 2.1 构建与启动 MCP 进程

MCP 入口是独立构建产物：开发态为仓库内 `out/mcp/server.mjs`，安装版为 `<安装目录>/resources/mcp/server.mjs`（随安装包分发，见 §3.3 与 §6）。两者都需要 **Node.js 22 或更高版本**（`esbuild` target `node22`）：

```bash
npm run build:mcp
node out/mcp/server.mjs --user-data-dir D:/Projects/writers-forge/user_data
```

- `--user-data-dir <dir>` 或 `--user-data-dir=<dir>`：指定要读取桥接发现文件的 userData 目录（优先级高于环境变量 `WRITERS_FORGE_USER_DATA_DIR`）。
- 默认值（未传参数与环境变量时）：按平台推导的打包态应用数据目录——Windows 为 `%APPDATA%/Writer's Forge`，macOS 为 `~/Library/Application Support/Writer's Forge`，Linux 为 `$XDG_CONFIG_HOME/Writer's Forge`（未设置则为 `~/.config/Writer's Forge`）。
- 本地开发态应用使用项目根目录下的 `user_data/`，因此联调时必须给 MCP 进程传 `--user-data-dir <仓库根>/user_data` 或设置 `WRITERS_FORGE_USER_DATA_DIR`；否则 MCP 会去找打包态目录并报桥接不可用。

MCP 进程参数与环境变量：

| 开关 / 变量                                         | 作用                                                                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `--user-data-dir` / `WRITERS_FORGE_USER_DATA_DIR`   | 指定 userData 目录；命令行参数优先于环境变量                                                                |
| `--allow-write` / `WRITERS_FORGE_MCP_ALLOW_WRITE=1` | 旧写工具开关，仅兼容解析：仍可传入且不报错，但不再影响工具注册或启用门控（默认始终注册全部 101 个工具）     |
| `WRITERS_FORGE_MCP_REQUEST_TIMEOUT_MS`              | 覆盖 MCP 进程侧全部请求超时（毫秒）；默认只读 60s、`search_chapters` 120s、写工具 300s；连接建立超时固定 2s |

- 旧配置里的 `--allow-write` 与 `--allow-ai` 都不再必需：`--allow-write` 被兼容解析；`--allow-ai` 无解析分支，会被当作未知参数忽略，不影响启动。
- 单帧（请求 / 响应）上限 32 MiB；超限返回 `FRAME_TOO_LARGE`。
- 请求超时统一映射为 `BRIDGE_UNAVAILABLE`（提示请求超时）；`search_chapters` 支持取消。

### 2.2 在应用设置中开启 / 关闭 MCP 服务

应用启动时 MCP 服务**默认关闭**。打开「设置 → MCP」，在「启用 MCP 服务」一行打开总开关即可：

- **开启**：立即在应用内启动本机 MCP 桥接（监听命名管道 / Unix socket，并写入 `<userData>/mcp/` 下的发现文件与令牌）。全部读 / 写工具可用，无需重启应用或 MCP 客户端。
- **关闭**：立即停止桥接——关闭监听、中止现有连接与在途请求，并清理发现文件与令牌；外部 MCP 客户端下次调用返回 `BRIDGE_UNAVAILABLE`。再次开启会重新监听并写入新的发现文件与令牌；客户端每次调用都会重新读取发现文件，无需重启 MCP 客户端。
- **写操作确认**：同一分区的「MCP 写操作确认」开关默认开启，仅在「启用 MCP 服务」开启时可切换；总开关关闭时该开关置灰，但保留用户已有选择。开启时每次写前弹原生确认框；关闭后写操作直接执行（仍需 MCP 服务保持开启）。
- **重置为默认**：MCP 服务总开关与写操作确认开关都不在「重置为默认」范围内，需要手动切换。

**开发兜底（启动参数 / 环境变量）**：当 `mcp:enabled` 设置从未保存（值为 null）时，应用仍接受 `--mcp-bridge` 或 `WRITERS_FORGE_MCP_BRIDGE=1` 作为开发兜底：启动桥接并自动把 `mcp:enabled` 持久化为 `true`。设置值已存在（`true` / `false`）时设置优先——设置为 `false` 时即使带启动参数也不会启动。旧的应用侧 `--mcp-allow-write` 及其环境变量 `WRITERS_FORGE_MCP_ALLOW_WRITE=1` 可继续解析但不再参与门控；开启 MCP 服务即允许写工具。旧客户端参数 `--allow-ai` 在应用侧无对应解析。

开发态示例：

```powershell
# 推荐：启动应用后在「设置 → MCP」开启总开关（无需任何启动参数）
npm run dev
```

```powershell
# 开发兜底：未保存过 mcp:enabled 设置时用环境变量开启
$env:WRITERS_FORGE_MCP_BRIDGE='1'
npm run dev
```

```bash
# bash / Git Bash
WRITERS_FORGE_MCP_BRIDGE=1 npm run dev
# 或经 electron-vite 透传参数给 Electron
npm run dev -- -- --mcp-bridge
```

**打包安装态**：直接启动应用，在「设置 → MCP」中开启「启用 MCP 服务」即可。打包态 `userData` 为 `%APPDATA%\Writer's Forge`，与 MCP 进程默认目录一致，无需额外传 `--user-data-dir`。

### 2.3 开关与工具可用性

- **MCP 服务关闭**：桥接不监听、发现文件已清理，MCP 进程的任何调用都返回 `BRIDGE_UNAVAILABLE`。
- **MCP 服务开启**：101 个工具全部可用。只读工具直接转发；写工具每次执行前按「MCP 写操作确认」开关决定是否弹原生确认框（默认开启），并统一执行写前落盘与写后刷新。
- 客户端不需要 `--allow-write` 或 `--allow-ai`；主进程仍保留 `WRITE_DISABLED` 作为协议级防御错误码（服务开启时 `allowWrite` 恒为 `true`）。

## 3. 客户端配置示例

以下示例分开发态（3.1 / 3.2）与安装版（3.3）。开发态假设仓库位于 `D:/Projects/writers-forge`，数据在 `D:/Projects/writers-forge/user_data`，产物为 `D:/Projects/writers-forge/out/mcp/server.mjs`。请按实际路径替换；Windows 路径在 MCP 配置中建议使用正斜杠 `/`（JSON 字符串中的反斜杠必须写成 `\\`）。开发态先执行 `npm run build:mcp` 生成产物。

### 3.1 Claude Desktop / Cursor（`mcpServers`，开发态）

Claude Desktop 配置文件通常位于 `%APPDATA%\Claude\claude_desktop_config.json`；Cursor 在 `~/.cursor/mcp.json`（或项目内 `.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "writers-forge": {
      "command": "node",
      "args": [
        "D:/Projects/writers-forge/out/mcp/server.mjs",
        "--user-data-dir",
        "D:/Projects/writers-forge/user_data"
      ]
    }
  }
}
```

客户端默认注册全部 101 个工具，无需添加 `--allow-write` / `--allow-ai`；旧配置保留 `--allow-write` 也能正常启动（兼容忽略），保留 `--allow-ai` 会被当作未知参数忽略。若工具调用返回 `BRIDGE_UNAVAILABLE`，请确认应用正在运行且已在「设置 → MCP」中开启「启用 MCP 服务」。

**Windows 说明**：`command` 直接用 `node`（确保 Node 在 `PATH` 中，或写成 `node.exe` 的绝对路径）；不要使用 `npx.cmd`、`cmd /c` 之类的 `.cmd` 包装器——部分客户端在 Windows 上无法可靠启动 `.cmd` / shell 命令，直接调用 `node` 可避免该问题。

### 3.2 OpenCode（V2 `mcp.servers`，开发态）

写入 `opencode.jsonc`（项目或 `~/.config/opencode/opencode.jsonc`）：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "writers-forge": {
        "type": "local",
        "command": [
          "node",
          "D:/Projects/writers-forge/out/mcp/server.mjs",
          "--user-data-dir",
          "D:/Projects/writers-forge/user_data"
        ]
      }
    }
  }
}
```

无需额外追加 `--allow-write` / `--allow-ai`；旧配置保留 `--allow-write` 会被兼容解析，保留 `--allow-ai` 会被当作未知参数忽略。OpenCode V2 的服务器配置在 `mcp.servers` 下，不再直接放在 `mcp` 下。

### 3.3 安装版（安装目录 `resources/mcp/server.mjs`）

MCP 入口随安装包分发到安装目录下的 `resources/mcp/server.mjs`。NSIS 为当前用户安装（`perMachine: false`），默认目录是 `%LOCALAPPDATA%\Programs\writers-forge`（`C:\Users\<用户名>\AppData\Local\Programs\writers-forge`）——目录名取自 package name（`writers-forge`），安装时可改；下文用 `<安装目录>` 表示实际路径。

- `--user-data-dir` 与打包安装态应用的 userData 一致：Windows 为 `%APPDATA%\Writer's Forge`（`C:\Users\<用户名>\AppData\Roaming\Writer's Forge`）。不传时 MCP 进程也会按平台推导到同一目录（§2.1），显式传入可避免环境差异。
- 仍需 **Node.js ≥ 22** 且在 `PATH` 中（或写 `node.exe` 绝对路径）；入口是单文件 ESM，运行时外部 import 只有 `node:*` 内置模块。
- 应用需正在运行，并在「设置 → MCP」中开启「启用 MCP 服务」，否则工具调用返回 `BRIDGE_UNAVAILABLE`。

Claude Desktop / Cursor：

```json
{
  "mcpServers": {
    "writers-forge": {
      "command": "node",
      "args": [
        "C:/Users/<用户名>/AppData/Local/Programs/writers-forge/resources/mcp/server.mjs",
        "--user-data-dir",
        "C:/Users/<用户名>/AppData/Roaming/Writer's Forge"
      ]
    }
  }
}
```

OpenCode：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "writers-forge": {
        "type": "local",
        "command": [
          "node",
          "C:/Users/<用户名>/AppData/Local/Programs/writers-forge/resources/mcp/server.mjs",
          "--user-data-dir",
          "C:/Users/<用户名>/AppData/Roaming/Writer's Forge"
        ]
      }
    }
  }
}
```

若不想另装 Node，可尝试让已安装的 Electron 以 Node 模式执行：设置环境变量 `ELECTRON_RUN_AS_NODE=1`，`command` 指向 `"<安装目录>/Writer's Forge.exe"`，参数仍为入口路径与 `--user-data-dir`。该方案依赖 MCP 客户端能注入环境变量；开发版 Electron 已实测可运行 MCP 包（Node v24，stderr 有非致命的 crashpad 报错），但由 OpenCode 拉起的链路尚未验证，本版未采用。

## 4. 安全、确认、审计与错误码

### 4.1 权限与确认

- **默认关闭，设置内即时开关**：应用启动时 MCP 服务默认关闭；在「设置 → MCP」打开「启用 MCP 服务」后立即启动桥接，关闭后立即停止监听、断开现有连接并清理发现文件 / 令牌，外部调用返回 `BRIDGE_UNAVAILABLE`。开发兜底 `--mcp-bridge` / `WRITERS_FORGE_MCP_BRIDGE=1` 仅在未保存过设置时生效，设置值优先。
- **仅本机命名管道**：Windows 使用命名管道（由 userData 路径哈希派生名字）、macOS / Linux 使用临时目录下的本地 Unix socket，**不监听任何 TCP 端口**。发现文件 `bridge.json` 与令牌 `bridge.token` 位于 `<userData>/mcp/`；每次启动生成 32 字节随机令牌（hex），连接需携带令牌并做常量时间比较；令牌文件 best-effort 设为仅当前用户可读（`0600`）。
- **写操作可用条件**：必须先在应用中开启 MCP 服务；全部 101 个工具注册本身不受写开关影响，但所有写工具（包括破坏性操作）都受「MCP 写操作确认」开关控制：**默认开启**，每次写操作前由主进程弹原生确认框（默认焦点在「取消」），确认后才写入，取消或关闭返回 `USER_DENIED`；**关闭后直接执行，不另设强制确认策略**（仍需 MCP 服务保持开启）。无可用窗口或对话框异常按 fail-closed 返回 `CONFIRM_UNAVAILABLE`，绝不绕过确认。确认框串行处理；多个写操作全局排队串行执行。
- **写入前后界面配合**：写流程为「确认（按开关）→ 写前 flush 编辑器未保存内容（超时 15s；超时 / 失败 / 取消 → 拒绝写入 `RENDERER_BUSY`）→ 执行写库 → 写后 `reload` 刷新窗口并等待 `did-finish-load`（超时 10s；超时或失败仅记日志，不推翻已成功的写入结果）」。只读工具不进入写队列，可与写操作并发；搜索等支持取消。
- **敏感数据不暴露**：MCP 工具与桥接响应不返回 AI API Key、Base URL、OneDrive 凭据或其它内部配置；密钥在应用内以系统安全存储（safeStorage）加密保存，仅在主进程内部使用。设置、主题、备份、OneDrive、更新器、AI 配置、图片模块、旧 entities、chipColors 等系统类模块不开放 MCP。
- **最小能力边界**：MCP 不提供任意 SQL、任意文件路径读写、命令执行或任意 IPC 调用，只暴露白名单内的固定工具；每个 op 在主进程独立重新校验参数，不信任 MCP 薄进程传入的值。写入是直接落库的普通保存，**不进入应用内撤销栈**。
- **确认摘要与审计**：确认框展示工具名与目标 id / 名称 / 数量 / 模式 / 长度等简洁信息，不放入大段正文、完整富文本 JSON、base64、违禁词原文或伏笔摘录原文（摘录仅显示长度）；查找 / 替换类工具的确认框会显示 `query` / `replacement` 最多 40 字符预览以确认目标。主进程审计日志记录请求 id、op、结果码、耗时、目标 id / 枚举与参数规模（字符数 / 条数 / 长度），不记录正文、完整 JSON、base64、词条原文、摘录原文、token 或内部路径；未预期异常只把原始 error 写入主进程日志，对外统一返回 `INTERNAL_ERROR`。

### 4.2 错误码

| 错误码                | 触发场景简述                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `BRIDGE_UNAVAILABLE`  | 应用未运行 / MCP 服务未开启 / 发现文件缺失或损坏 / 协议版本不兼容 / 连接失败 / 请求超时                                                        |
| `UNAUTHORIZED`        | 桥接令牌缺失、错误或长度不符                                                                                                                   |
| `INVALID_PARAMS`      | 请求帧 / 参数非法、枚举 / 长度 / 富文本 JSON / 业务规则校验失败、不支持的操作、列表超上限                                                      |
| `NOT_FOUND`           | 目标书籍、卷、章、条目、剧情线、场景、时间线、实体、子类、关系、伏笔、灵感、违禁词等不存在或不可见                                             |
| `CHAPTER_DELETED`     | 目标章节位于回收站（`read_chapter` 与章节写工具）                                                                                              |
| `CHAPTER_DONE`        | 目标章节已定稿（`write_chapter_content`、`replace_chapter_text`）                                                                              |
| `CONFLICT`            | 状态冲突：重复名称 / 已回收伏笔移除埋点或废弃 / 内置词删除 / 预设子类修改删除 / 关系约束 / 回收站状态不符 / 仅剩最后一条时间线或被剧情线引用等 |
| `WRITE_DISABLED`      | 协议级写门控的防御错误码（当前服务开启时写门恒开，正常不会触发）                                                                               |
| `USER_DENIED`         | 用户在原生确认框取消或关闭确认框                                                                                                               |
| `CONFIRM_UNAVAILABLE` | 确认框不可用（无可用窗口 / 对话框调用失败），fail-closed                                                                                       |
| `RENDERER_BUSY`       | 写前等待渲染层落盘超时、失败或取消                                                                                                             |
| `FRAME_TOO_LARGE`     | 请求帧、响应帧或封面参数超过 32 MiB 帧上限（封面预检预留 4 KiB 余量）                                                                          |
| `INTERNAL_ERROR`      | 未预期内部异常（对外固定文案，细节仅主进程日志）                                                                                               |
| `CANCELLED`           | 客户端取消 / 断开连接，或请求处理中被中止                                                                                                      |

### 4.3 超时策略

MCP 进程侧（`mcp-server/src/bridgeClient.ts`）默认超时：只读工具 **60s**；`search_chapters` **120s**；写工具 **300s**（含等待用户确认、写前落盘、写库与写后刷新）；连接建立 **2s**。设置环境变量 `WRITERS_FORGE_MCP_REQUEST_TIMEOUT_MS` 可覆盖全部 op 的请求超时（连接超时仍固定 2s）；超时返回 `BRIDGE_UNAVAILABLE`（「请求 Writer's Forge 超时，请稍后重试」）。

- `get_book_cover` 的 `thumb` / `original` 返回体积很大（原图 base64 文本可达约 28 MB），默认走只读 60s；优先用默认 `meta`。
- `list_world_entity_appearances` 首次调用会扫描全书章节，可能较慢（之后走内存缓存增量重扫）；默认只读 60s，可提高 `WRITERS_FORGE_MCP_REQUEST_TIMEOUT_MS`。
- `get_book_structure` 等其余只读工具默认 60s；`search_chapters` 120s 且支持取消。
- `replace_text_in_chapters` 为同步单事务批量替换，大书可能接近 300s 写超时；无进度回报，**执行前请先备份**。

## 5. 行为约定与不可恢复操作

- **软删可还原（回收站）**：`delete_chapter`（`restore_chapter`）、`delete_volume`（`restore_chapter_volume`，含其下章节与大纲条目 / 卷纲行）、`delete_outline_item`（`restore_outline_item`）与大纲可见卷（`restore_outline_volume`）进入回收站，可还原；`purge_chapter`、`purge_chapter_volume`、`purge_all_deleted_chapters`、`purge_outline_item`、`purge_outline_volume`、`purge_all_deleted_outline` 为**物理彻底删除，不可恢复**。
- **不可恢复（无回收站 / 恢复入口）**：
  - `delete_book` 物理删除整本书及其全部关联数据；若删除教学书（`id=guide`），缺失时可用 `restore_guide_book` 按种子文案重建（重建会写回种子内容；若教学书已存在则返回 `{ restored:false }`，不覆盖用户修改）。
  - `delete_plot_line` / `delete_plot_scene` 在数据层为软删，但本域无回收站 / 恢复工具，**删除后无法经 MCP 恢复**。
  - `delete_timeline` 不可恢复（无回收站）；至少保留一条时间线，仍被未删除剧情线引用时拒绝；删除当前选中项自动切换到剩余第一条。
  - `delete_world_entity`（软删实体并同时物理清理全部关系）、`delete_world_subtype`（软删，无恢复入口）、`remove_world_relation`、`delete_foreshadow`、`delete_inspiration`、`delete_clean_word`（仅用户词）、`delete_book_cover` 均为不可恢复（数据层软删无恢复入口，或物理删除）；`clear_foreshadow_anchor` 清除的锚点快照不可恢复。
- **正文守卫**：`write_chapter_content` 对定稿章返回 `CHAPTER_DONE`、回收站章返回 `CHAPTER_DELETED`、超单篇有效字数上限返回 `INVALID_PARAMS`；段落项可为纯文本或 `{ text, contentJson? }`（`contentJson` 合法 JSON 且 ≤200000 字符，非法整包拒绝），`append` 保留现有段落与 `contentJson`。
- **搜索替换**：`replace_chapter_text` 过期命中 / 段落不存在 / 替换后超单篇上限返回 `{ replaced:0, chapterId }` 不报错；MCP 额外收紧为定稿章 `CHAPTER_DONE`、回收站章 `CHAPTER_DELETED`、不属于该书 `NOT_FOUND`。`replace_text_in_chapters` 自动跳过范围内已定稿章并在返回的 `skippedDoneChapterIds` 报告（范围全部定稿 / 无活章返回 `replaced:0, chapters:0, chapterIds:[]` 与 `skippedDoneChapterIds`，不报错）；超单篇上限的章按既有语义跳过并记日志；单次调用为**同步单事务原子操作**，无进度回报，可能耗时，**不可恢复，执行前请先备份**。
- **时间线规则**：不可修改 `origin`；`create_timeline` 自动选中新条目；`update_timeline` 保留其它条目全部字段（含 `originName / description / descriptionJson`）与未提供字段；`descriptionJson` 提供（含 `null`）时作为真源并派生 `description`，仅 `description` 时清空 `descriptionJson`；`delete_timeline` 最后一条或仍被未删剧情线引用返回 `CONFLICT`，删除当前选中项自动切换。
- **剧情场景关联**：`set_plot_scene_entities` 为整体替换（单事务先删后插，最多 500 条，过滤非法 / 跨书 / 已删实体并去重），返回实际生效列表。
- **设定库**：实体支持 `bodyJson`、`gender`、`characterBirths`、预设子类专属字段（`worldviewFields / itemFields / factionFields`）与 `customFields`（仅 item / faction 自定义子类）；`delete_world_entity` 同事务物理清理出 / 入边关系；关系语义码 18 个（组织 / 通用四码 + 人物关系十四码，人物码仅角色 ↔ 角色且同一对人物仅一条关系）；预设子类 21 条由 `ensure_world_subtypes` 幂等补齐。
- **伏笔**：锚点目标必须未删除且属于同书；`list_foreshadows_by_anchor` 同时提供 `chapterId` 与 `outlineItemId` 时遵循「chapter 优先」；`role=anchor` 按埋点反查（带 `slot`），`role=recover` 按回收点反查；`displayStatus` 由锚点 / 废弃派生；已回收伏笔不可移除埋点或废弃，需先清回收点撤销回收；`delete_foreshadow` 物理删除不可恢复。
- **封面二进制**：`set_book_cover` / `set_book_cover_thumb` 只接受纯标准 base64（不 trim，不接受空白、data URL、路径、URL）；封面原图 MIME 仅 `image/png`、`image/jpeg`、`image/webp`、`image/gif`，解码后 ≤20 MiB；缩略图 MIME 仅 `image/webp`、`image/png`，解码后 ≤512 KiB；帧上限预检超限返回 `FRAME_TOO_LARGE`；主进程不生成缩略图，需调用方提供；`get_book_cover` 默认 `meta` 不返回 base64；`set_book_cover` 不传 `thumb` 会清除旧缩略图；`set_book_cover_thumb` 幂等 `INSERT OR IGNORE`，已有缩略图不覆盖。
- **违禁词词库**：全局共享、不按书区分；`import_clean_words` 最多 50000 条、`word` ≤100 字符且非空、`category` 为 9 类枚举、`replacement` ≤200 字符、来源强制 `user`；同词已存在时内置词更新类别 / 替代词并保留 `enabled`、用户词字段不动（均计入 `updated`）；新词默认启用计入 `inserted`；单事务整批回滚；内置词可禁用不可删除（删除返回 `CONFLICT`）；`get_clean_words_summary` 返回 `{ total, builtin, user, enabled, disabled, byCategory }`（byCategory 固定 9 类，无原文）；`list_clean_words` 返回含词条 / 替代词原文，仅用于词库管理，请谨慎输出。
- **请求取消**：MCP 客户端取消 / 断开连接时，薄进程关闭桥接连接，主进程同步中止在途请求（如章节搜索），返回 / 映射为 `CANCELLED`。

## 6. 限制与当前分发状态

- MCP 入口随安装包分发到安装目录 `resources/mcp/server.mjs`（`electron-builder.yml` 的 `extraResources`；开发态为仓库内独立构建产物 `out/mcp/server.mjs`，`npm run build:mcp`），运行需要 **Node.js ≥ 22**。客户端配置 `node "<安装目录>/resources/mcp/server.mjs" --user-data-dir "%APPDATA%\Writer's Forge"` 即可；asar 内（`files: out/**`）另有一份副本，不影响外部直接运行。
- 客户端旧参数 `--allow-write` 仅兼容解析、`--allow-ai` 作为未知参数忽略；应用侧旧 `--mcp-allow-write` / `WRITERS_FORGE_MCP_ALLOW_WRITE=1` 可解析但不参与门控；都不再必需。
- 本批已更新教学书种子中的 MCP 文案，并提升 **`CHAPTER_SEED_VERSION`（当前 `v219`）**：老库启动时自动重灌教学书（覆盖用户对教学书的编辑并重播演示实体 / 伏笔 / 灵感；用户自建书籍不受影响），新库直接使用新文案。
- 开发与联调：先 `npm run build:mcp`，启动应用并在「设置 → MCP」中开启「启用 MCP 服务」（开发兜底也可用 `--mcp-bridge` 启动），再在 MCP 客户端中连接 `node out/mcp/server.mjs --user-data-dir ...`。

最后核对：2026-12-18
