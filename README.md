# Writer's Forge

本地优先的桌面长篇写作工作台：书稿、设定、大纲、剧情、伏笔与 AI 辅助，都在同一本书里。

[![Release](https://img.shields.io/github/v/release/Moon-AndBack/writers-forge?label=release)](https://github.com/Moon-AndBack/writers-forge/releases)
[![Electron](https://img.shields.io/badge/Electron-44-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-3DA639)](./LICENSE)

## 这是什么

Writer's Forge 是一个**本地优先**的桌面长篇写作工具，面向需要长期维护同一套人物、势力与世界观的作者。它不把写作拆成「码字软件 + 设定笔记 + 关系表格」几套工具，而是把章节正文、卷纲、剧情线、时间线、伏笔、灵感和设定档案放进同一本书，让它们在写作时互相可见。

它更适合这样的场景：写几十万字以上的连载或系列长篇；人物、门派、地名和物品越积越多；习惯先搭世界观再动笔；希望正文、大纲和设定始终能对上。统一设定库、正文实体高亮、关系图与伏笔锚点，都是为了减少「翻回去找」和「写完才发现忘了」的成本。

写作页采用三栏结构：左侧是卷 / 章树，中间是专注的富文本正文，右栏按需切换大纲、剧情、伏笔、灵感、实体与 AI。正文里的实体名和别名会自动高亮，悬停即可看到档案摘要、关系与首次 / 最后登场章节，不必离开当前段落去翻设定。

它不需要注册 Writer's Forge 账号。书稿、设定与大纲默认保存在本机 SQLite 数据库，备份文件也只写在本机磁盘，核心写作与整理功能离线可用；只有在你主动配置 AI 服务商或 OneDrive 备份后，相关数据才会发往对应服务。首次启动会自带一本《使用指南》，按功能分区演示实际操作。

![Writer's Forge 深色主题写作界面：左侧卷 / 章树，中间章节正文，右侧实体档案卡，正文实体高亮与悬停信息卡](docs/screenshots/writer-dark.png)

_深色主题写作页：卷 / 章树、正文实体高亮、右侧实体卡与悬停档案卡。_

## 核心功能

### 写作与结构

- **书架管理**：书籍支持分类、频道 / 篇幅、连载状态、封面色与封面图；可按书名搜索，并按最近编辑、字数、章节数或书名排序。
- **卷 / 章树**：正文卷、自定义卷与特殊章（自定义前缀，如序章 / 番外），支持拖拽排序、跨卷移动与特殊章置顶 / 置底；章节状态区分草稿与定稿。
- **富文本正文**：标题、列表、引用、代码块、表格、图片、文字颜色与高亮等常用格式；定稿章节自动转为只读，避免误改。
- **自动保存**：停止输入后自动落库，可在设置中关闭；切换章节或关窗时仍会统一保存，保存状态在界面中可见。
- **查找与替换**：支持本章 / 全书范围，带命中列表与「替换全部」；大纲同样支持搜索替换。
- **回收站**：卷、章、分组与大纲条目删除后进入回收站，可还原或彻底删除，也可一键清空。
- **字数与写作节奏**：单篇有效字数上限、本章 / 全书字数、本次码字字数与打字速度；稿纸横线、页宽、缩放与字体排版可调。
- **快捷键**：保存、模块切换、查找、撤销 / 重做、格式操作与关系大图等，均可在「帮助」面板查看。

### 大纲、剧情与灵感

- **大纲**：按卷组织卷纲与章节条目，支持分组、独立条目、拖拽调整、搜索替换与回收站。
- **剧情**：按剧情线（主线 / 支线 / 感情 / 暗线等类型）编排场景节点，节点可设年份、时间描述、标题与正文；剧情线可归属到某条时间线。
- **时间线**：可建多条时间线，设置纪年原点，以「纪前 / 元年 / 纪后 + 年份」为剧情节点提供统一坐标。
- **伏笔**：正文与大纲双埋点，可记录回收位置；展示状态由锚点自动派生为建设中 / 埋设中 / 已回收 / 已废弃，支持筛选、搜索与全书总览，原文改动后提示锚点失效。
- **灵感**：带标签的灵感卡片，支持搜索、筛选与全书总览，适合记录片段、台词和临时想法。

### 统一设定库

- **五类实体，一套结构**：世界观、人物、物品功法、势力、境界体系共用统一主表；内置 21 个预设子类，也可创建自定义子类，子类决定专属字段与标签配色。
- **关系语义**：组织关系 4 类、人物关系 14 类，覆盖上下级、盟友 / 敌对、亲属称谓等；关系可标注称谓、备注与排序，在档案、悬停卡与关系图中复用。
- **关系图**：角色关系图、势力组织架构图与全书关系大图，支持筛选、折叠、缩放与拖拽节点，未连线节点有独立的收纳区域。
- **正文实体高亮**：章节正文、大纲、剧情、伏笔描述与设定正文中的实体名 / 别名自动高亮；悬停显示类型、子类、关系、首次 / 最后登场与专属字段。高亮只读，点击不会跳转或打开条目。
- **设定档案**：别名、标签、自定义字段、正文与关系集中管理；档案按子类展示专属字段，并记录实体在章节中的出场位置。
- **统一检索**：右栏实体页签可按模块、子类筛选，搜索名称、别名与类别；各实体模块也提供按书查看的列表与筛选。

### AI 助手

- **服务商**：支持 DeepSeek 与 OpenCode Go（OpenAI 兼容接口），可刷新模型列表、填写 Base URL 或中转地址。
- **写作辅助**：流式对话，支持润色、续写、重写本段、翻译与自由对话；可携带全章或选中文本，上下文接近窗口上限时可自动压缩早期对话，回复可替换或插入正文。
- **章节校对**：按段落分段请求，提供保守 / 通顺两档强度；结果可按错别字、标点、语病、通顺筛选，逐条定位、勾选应用，失败段可重试。
- **总开关**：关闭后写作页的 AI 页签隐藏，已有配置与会话历史保留，重新开启即恢复。
- **密钥安全**：API Key 经系统安全存储（safeStorage）加密后保存在本地，仅在主进程解密使用，界面只显示掩码。

### 质量与统计

- **违禁词自检**：内置 9 类、1274 条词条，支持自定义词条、按类别批量启停、按来源 / 类别 / 关键词筛选；正文命中只做标记提示，不阻断写作。
- **字数口径**：有效字数排除标点、符号、空白与控制符；单篇正文达到上限时会提示并拒绝继续写入。
- **写作统计**：书架展示累计字数、今日写作与连续写作天数；书籍卡展示章数与字数；状态栏展示本次码字字数与打字速度。

### 数据、外观与语言

- **本地备份**：一键创建整库快照，支持重命名、删除与恢复；恢复前自动创建安全副本，也可从 `.db` 备份文件恢复或导出整库数据库。
- **OneDrive 云备份**：目前唯一的云备份渠道，浏览器授权登录后可手动上传整库快照，并在云端列表中恢复或删除；恢复前同样会生成本地安全副本。
- **数据诊断**：启动后检查表 / 列 / 索引、悬空外键、领域不变量与 SQLite 完整性；发现问题不阻塞启动，并提示先备份再处理。
- **主题与材质**：支持跟随系统与亮色 / 暗色 / 浅绿 / 浅黄四套预设；Windows 11 22H2+ 可选亚克力 / 云母窗口材质，也可关闭。
- **排版**：系统默认与 6 款内置中文字体，行距、字距、页宽、页面缩放与稿纸横线均可调。
- **双语界面**：简体中文 / English，可在设置中切换并持久化。
- **应用内更新**：设置「关于与更新」或帮助弹窗可检查、下载并重启安装；下载差量优先，条件不满足时自动回退整包。支持跳过指定版本、自动检查开关与发布页入口。
- **首启引导**：首次启动填写笔名，书架自带《使用指南》；删除后可从「帮助」或书架空态恢复。

### 当前边界

- 没有 Writer's Forge 账号，也没有跨设备实时同步；OneDrive 仅用于整库备份 / 恢复。
- 没有书籍级导入 / 导出；可在设置中导出整库 `.db` 文件。
- AI 需要自备 API Key，且只支持 DeepSeek 与 OpenCode Go。

## 下载与安装

当前版本：**v1.3.0**（2026-12-20）· [GitHub Releases](https://github.com/Moon-AndBack/writers-forge/releases/tag/v1.3.0)

- **安装包**：`writers-forge-1.3.0-setup.exe`
- **平台**：Windows 10 / 11（x64）
- **数据位置**：书稿与设定默认保存在本机用户数据目录，升级或卸载前建议先做一次本地备份。

安装包未签名，Windows SmartScreen 可能提示「Windows 已保护你的电脑」。点击「更多信息」→「仍要运行」即可继续安装。

v1.1.0 起支持应用内更新：在「设置 → 关于与更新」或帮助弹窗中检查、下载并重启安装；下载优先使用差量包，旧安装文件不可用时自动回退整包。发布说明、状态机与签名边界见 [`docs/integrations/updates.md`](./docs/integrations/updates.md)。

**从 1.0.0 升级**：v1.0.0 不包含应用内更新，需要先到 Releases 手动下载并安装一次 v1.1.0；此后即可在应用内接收更新，无需每次手动下载。

## 配置 MCP（可选）

Writer's Forge 内置本机 MCP 服务：外部 AI 客户端（OpenCode、Claude Desktop、Cursor 等）可通过 101 个工具（只读 30 + 写入 71）读写书稿、设定与大纲等数据。不需要 MCP 时跳过本节。

应用侧：打开 Writer's Forge →「设置 → MCP」→ 开启「启用 MCP 服务」（默认关闭；关闭会立即断开连接并清理桥接文件）。「MCP 写操作确认」默认开启，每次写前弹确认框；关闭后写工具直接执行，但仍受 MCP 服务总开关约束。使用期间应用需保持运行。

客户端配置：入口随安装包分发在 `<安装目录>/resources/mcp/server.mjs`，Windows 默认安装目录为 `%LOCALAPPDATA%\Programs\writers-forge`；运行需 Node.js ≥ 22。安装版命令示例：

```text
node "<安装目录>/resources/mcp/server.mjs" --user-data-dir "%APPDATA%\\Writer's Forge"
```

OpenCode（`~/.config/opencode/opencode.json`）：

```json
{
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

Claude Desktop / Cursor（`mcpServers`）：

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

Windows 路径可用正斜杠（JSON 中的反斜杠需写成 `\\`）。开发态先 `npm run build:mcp`，入口改用 `out/mcp/server.mjs`、数据目录改用 `user_data`，例如 `node out/mcp/server.mjs --user-data-dir "<仓库>/user_data"`。

配置后重启 MCP 客户端。应用未运行或未开启 MCP 服务时，工具调用返回 `BRIDGE_UNAVAILABLE`；写操作前会先保存编辑器内容并刷新界面。

MCP 只监听本机命名管道 / Unix socket，不开放 TCP 端口；设置、AI 密钥、备份与更新等系统类模块不开放。接入、开关、安全与限制详见 [`docs/mcp.md`](./docs/mcp.md)，101 个工具的清单与参数见 [`docs/mcp-tools.md`](./docs/mcp-tools.md)。

## 从源码开发

需要 Node.js 22 或更高版本（本地开发可用 26，仓库 `.nvmrc` 为 26；CI 使用 22）与 npm。Windows / macOS / Linux 均可用于开发，当前 Release 仅提供 Windows 安装包。

```bash
npm install
npm run dev
```

| 命令                | 说明                                        |
| ------------------- | ------------------------------------------- |
| `npm run dev`       | 启动开发模式（electron-vite dev）           |
| `npm run build`     | 构建主进程、preload 与渲染层产物到 `out/`   |
| `npm run typecheck` | 类型检查（Node 与 Web 两套 tsconfig）       |
| `npm run lint`      | ESLint 检查（flat config）                  |
| `npm run format`    | Prettier 格式化                             |
| `npm run build:win` | 构建并打包 Windows 安装包（输出到 `dist/`） |
| `npm run start`     | 预览已构建产物（electron-vite preview）     |

<details>
<summary>Electron 下载镜像与首次启动说明</summary>

Electron 44 **不会在 `npm install` 阶段下载二进制**，而是在首次 `npm run dev` 或 `npm run build:win` 时惰性下载。仓库在 `package.json` 的 `config.electron_mirror` 中配置了 npmmirror；如需覆盖，请设置 `npm_config_electron_mirror` 环境变量（单独设置 `ELECTRON_MIRROR` 不会生效）。

</details>

提交钩子（`.husky/pre-commit`）**只校验不写盘**：对暂存文件运行 ESLint（不带 `--fix`）与 `prettier --check`，最后执行 `npm run typecheck`；不合规即拒绝提交。提交前请先运行 `npm run format`（自查可用 `npm run format:check`）。

## 数据目录

- **打包安装态**：系统应用数据目录下的 `Writer's Forge`（Windows 为 `%APPDATA%\Writer's Forge`）。
- **本地开发态**：项目根目录的 `user_data/`，由 `.gitignore` 忽略，与正式数据隔离。

应用会在启动前通过 `configureAppPaths()` 固定 `userData`；排查问题或迁移数据前，先确认自己看的是哪个目录。

## 技术栈

| 依赖                    | 版本               | 用途                          |
| ----------------------- | ------------------ | ----------------------------- |
| Electron                | ^44.6.0            | 桌面运行时、主进程与窗口      |
| React / React DOM       | ^19.3.0            | 渲染层 UI                     |
| TypeScript              | ^5.9.3             | 全项目类型检查                |
| TipTap                  | ^3.31.4            | 富文本编辑器                  |
| better-sqlite3          | ^13.0.3            | 本地 SQLite 持久化            |
| electron-vite / Vite    | ^5.0.0 / ^7.3.7    | 三端构建与开发服务器          |
| i18next / react-i18next | ^26.4.3 / ^17.0.16 | 国际化（简体中文 / English）  |
| electron-updater        | ^6.8.12            | 应用内更新（GitHub Releases） |
| electron-builder        | ^26.15.3           | Windows 安装包构建            |

版本以 `package.json` 为准。

## 项目文档

- [`docs/README.md`](./docs/README.md)：文档总索引，涵盖架构、数据库、IPC、UI 规范、设定库、AI / OneDrive 与种子变更日志。
- [`docs/mcp.md`](./docs/mcp.md)：本地 MCP 接入：101 个工具（只读 30 + 写入 71，覆盖全业务模块）、启动开关、客户端配置、安全确认与限制；工具清单与参数见 [`docs/mcp-tools.md`](./docs/mcp-tools.md)。
- [`AGENTS.md`](./AGENTS.md)：目录分层、单文件 500 行上限、i18n、设计系统、组件复用与提交规范。

## 许可证

[MIT](./LICENSE) © 2026 Moon-AndBack
