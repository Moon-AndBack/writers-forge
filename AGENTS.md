# AGENTS.md

面向 AI 编码代理的项目级规范。所有改动必须遵守本文件；与用户明确指令冲突时，以用户指令为准。

## 1. 项目概览

`writers-forge` 是基于 Electron + TypeScript + React 的跨平台桌面写作应用：Electron 负责主进程与窗口，React 负责渲染界面，better-sqlite3 负责本地持久化。

技术栈：Electron 44、electron-vite 5、Vite 7、TypeScript 5.9、React 19、react-router-dom 7、i18next 26 + react-i18next 17、better-sqlite3 13（N-API 预编译）、ESLint 10（flat config）+ Prettier 3。

构建与打包：electron-vite 构建，electron-builder 打包。主进程产物为 CJS（`package.json` 无 `"type": "module"`，入口 `./out/main/index.js`）。

## 2. 目录分层规范

目标结构（新功能向此收敛）：

```
src/
  main/
    index.ts        # 装配
    window.ts       # 窗口创建 / 管理
    database/       # index.ts: getDb()/closeDb() + schema；documents.ts: DocumentRow + 增删查
    ipc/            # index.ts: registerIpc() 聚合；documents.ts: documents:list/create/delete
  preload/
    index.ts        # 最小 contextBridge
    index.d.ts      # Window.api 类型
  renderer/
    index.html
    src/
      main.tsx
      App.tsx       # 布局 + 路由表
      styles/global.css
      pages/        # 页面级组件
      components/   # 可复用 UI（预留）
      i18n/         # config / context / LocaleProvider + locales/{zh-CN,en}
```

- **渲染层按「页面 → 组件」分层**：一次路由 / 一屏一个文件放 `pages/`；跨页面复用 UI 放 `components/`；样式集中 `styles/`。
- **主进程按职责分层**：数据访问 `database/`、IPC `ipc/`、窗口 `window.ts`；`index.ts` 只做装配。
- **preload 保持最小**：只做 `contextBridge` 暴露，类型放 `index.d.ts`。
- 新增功能按模块建目录，禁止多职责平铺进单文件。

## 3. 文件大小约束（硬性）

- **单个源码文件不得超过 500 行**；达到或接近时必须按职责拆分为子模块 / 子组件 / 自定义 hooks。
- 拆分保持单一职责与内聚，导入路径清晰，不复制粘贴重复逻辑。

## 4. 安全与边界约束

- `template/` 若重新引入，视为只读设计资产，不得修改 / 删除。
- 破坏性操作（删除文件、安装依赖、数据库迁移、生产部署、`git push` 等）需先经用户确认。
- 优先最小改动；`edit` 锚点须逐字精确。
- Playwright（含 Playwright MCP）做渲染层 / UI 验证一律使用 **headless**，不得启动有头窗口。

## 5. 常用命令

- `npm run dev`：开发（electron-vite dev）
- `npm run build`：构建（electron-vite build）
- `npm run typecheck`：类型检查（node + web）
- `npm run lint`：ESLint
- `npm run format`：Prettier
- `npm run build:win`：Windows 打包（build + electron-builder --win）
- **提交钩子只校验不写盘**：`.husky/pre-commit` 对暂存文件跑 eslint（无 `--fix`）+ `prettier --check` + `npm run typecheck`，不合规即拒绝。禁止 `--fix` / `--write` / `git add` / `git stash` 等写盘或改索引方案；提交前先跑 `npm run format`。

## 6. 已知事项 / 技术备注

- better-sqlite3 为 N-API 预编译，跨 Node / Electron ABI 稳定，无需 electron-rebuild（`electron-builder.yml` 的 `npmRebuild: false`）。
- `@vitejs/plugin-react` 固定 `^5`（v6 需 Vite 8，与 electron-vite 5 不兼容）。

## 7. 测试与验证约束

- **任务完成后禁止编写 / 运行冒烟测试**：临时验证脚本、探针、Playwright 断言、为验证临时启动的服务器等一律不做。
- **仅诊断时允许**：排查缺陷、复现问题、定位回归根因时，才可写必要验证脚本。
- **交付即完成**：日常验收以 `npm run typecheck`、`npm run lint`、`npm run build` 与代码审查为准，不为证明完成搭验证基建。
- 诊断性验证须先说明理由，完成后清理全部临时产物（脚本、服务、截图、沙箱目录）。

## 7.5 教学书籍种子维护（发布检查项）

- **教学书是首启唯一书籍**：数据目录为空时，`chapterSeed.ts` 的 `resetChapterDataOnce` 重灌「Writer's Forge · 使用指南」——卷 = 功能分区、章 = 具体功能，正文为块级 JSON（heading 步骤标题 + bulletList 步骤 + bold 关键词）；大纲域建「分组 = 分区、条目 = 功能要点」的教学大纲（另有置顶独立条目）；实体域播种四类示范实体。数据源在 `seedGuideBook/`（`volumes.ts` 卷章与书籍元信息、`outline.ts` 大纲内容、`seedGuideBook.ts` 仅聚合导出）与 `seedBlocks.ts`（块构造器 + 大纲整条 JSON 构造）。
- **同步义务（硬性）**：新增功能或不兼容变更（数据结构、按钮位置 / 快捷键 / 流程）时，必须同步修改教学书种子（`seedGuideBook/`，必要时 `entitySeed.ts`），保证文案与实际交互逐条一致。
- **发布检查**：发布前核对教学书种子是否随本批变更更新；内容与实现不一致视同缺陷。
- **幂等**：由 `chapterSeed.ts` 的 `MIGRATION_KEY` 守卫，只执行一次；更换该键可强制老库重灌。

## 8. UI 设计规范（视觉系统）

> 详细取值、代表位置、例外与历史债务见 [`docs/ui/design-language.md`](docs/ui/design-language.md)。本节为可判定硬约束：**MUST** = 硬性，**SHOULD** = 建议。

### 8.1 单一真源与配色

- **MUST** 颜色、动效时长、缓动只从 `src/renderer/src/styles/theme.css` 的 `--*` 令牌取用；圆角只用两档：`--r-lg`（8，全部界面元素）、`--r-pill`（999，胶囊 / chip / 开关轨道 / 进度条 / 滚动条）；正圆仅图标按钮与状态点；`≤3px` 装饰微条与贴平（`0`）为例外。阴影优先用 `--sh-*` / `--panel-ring`。
- **MUST** 不写颜色 / 时长 / 缓动 / 圆角字面量；例外须同时在 `design-language.md` 登记、代码处 `/* 例外：… */` 注明、不扩大范围（卡片光晕公式见 §8.8）。
- **MUST** 组件填充默认用不透明 `--*-solid`（或 `--pane` / `--control-on-soft`）；`--soft` 等半透明档只用于确需透出下层的浮层，不得用于卡片 / 控件主体。
- **MUST** 材质态（亚克力 / 云母）：正文与可编辑表面 alpha = 1；章节 / 大纲中栏在 sage / honey 下不透明；其它模块与 light / dark 一致，中栏可降至 `--surface-pane`，但正文对比度不得低于 AA。左右栏与悬浮活动栏可用 `--surface-pane`，其内 L2 / L3 软底须同域重派生（`--text` 混 `transparent`），面板浮卡用 `--surface-pane-float`（`--text` 10% 薄雾 + 1px 文字色环）；只读内容块（代码块 / 行内代码 / 表头 / 缺图占位）保留 `--surface-pane-card`；浮层始终不透明。
- **MUST** 书架 / 欢迎页：书籍卡与欢迎卡（`.wf-welcome__card`）用 `--surface-pane-card`（`--pane` 58%，叠在页面底约 68.5%），工具条用 `--chrome-*`（薄雾底 + 1px 描边环），页面内软底同域重派生；封面画作 / 状态胶囊 / 操作按钮不透明；共享 `Window` 本体（`.wf-window`）不得改。
- **MUST** 标题栏 / 状态栏控件在材质态用 `--chrome-*`（薄雾底 + 1px 描边环，或图标自身足够对比）。
- **MUST NOT** 中栏 sage / honey 纸色面、`.tb-brand-mark`、任何浮层（Modal / Select / Tooltip / 状态栏弹层）使用半透明填充。
- **MUST** 关闭材质（`data-material='none'`）时以上令牌回退原不透明值，外观与改动前一致。
- **MUST** 固定态活动栏的轻微磨砂保留为既有例外；其余材质态透明只允许走 `--surface-pane`（含 `--surface-pane-float` / `--surface-pane-card`）/ `--chrome-*` 三条已登记路径；右栏胶囊 tone 混色见 `design-language.md` 例外登记表。
- **SHOULD** 语义色只表达状态：`--ok` / `--warn` / `--danger` 不作强调色；`--brand` 可被系统强调色覆盖，不作固定插画色。

### 8.2 表面层级

- **MUST** 五层：L0 桌面 `.shell`（`--desk-*`）→ L1 栏 / 编辑区（默认 `--pane`；材质态非纸面模块 `--surface-pane`）→ L2 分区（`--soft-solid`，内衬 6，`--r-lg`）→ L3 卡片（`--soft-solid`，内衬 14×16，`--r-lg`，`--sh-xs` / `--sh-sm`）→ L4 控件 / 只读块（`--control-on-soft`，默认无描边，边界靠与 `--soft-solid` 的底色差；仅 focus / invalid / checked 用描边；只读块内衬 10×12、输入类 9×12）。浮层独立，用不透明 `--pane` + `--sh-sm`。
- **MUST** 材质态面板底与 L2 / L3 软底同域成套替换；sage / honey 章节 / 大纲中栏仍用不透明 `--doc-surface`；浮层不参与面板透明。
- **MUST** 同色软底不套同色软底卡；再分层用 `--control-on-soft`、`--pane` 或描边 / 间距。
- **MUST** 内衬固定：栏 8、分区 6、卡片 14×16、弹窗 body 4×20×16；同类容器不另立内衬。
- **SHOULD** 层级优先用底色 + 间距 / 描边，不堆阴影。

### 8.3 排版

- **MUST** 字号只用 5 档：`--fs-micro` 10 / `--fs-body` 12 / `--fs-title` 14；展示档 `--fs-display` 20 / `--fs-display-lg` 26 仅限登记位置；正文 `calc(18px * var(--doc-zoom))`。
- **MUST** 界面 CSS 不写 `font-size` 字面量；封面 34 / 56 为已登记例外；新字号先复用 5 档，确需新增同步 `design-language.md` 与 `theme.css`。
- **MUST** 正文容器（编辑器 / 右栏大纲 / 实体详情 / 回收站）用 `--doc-font` + 上述公式 + `--doc-line` + `--doc-letter`；右栏只读底座用 `--doc-font` + `--fs-body` / 1.75。
- **MUST** 文本层级：`--text` 主、`--text-dim` 次级 / 只读、`--text-mute` 元信息 / 占位 / 禁用；不用 `opacity` 代替 `--text-mute`。
- **SHOULD** 字重只用 400 / 500 / 600 / 700。

### 8.4 控件与间距

- **MUST** 同一行控件等高，以最高控件对齐，不用 `align-items: center` 掩盖。
- **MUST** 控件高统一 32（`--control-h-md`）；状态栏 24 / 活动栏 36 / 标题栏 42 为 chrome 独立域。
- **MUST** 例外：`.doc-meta` 内「最后编辑」「状态」胶囊 22（`--row-act`），标题行「复制全文」仍 32；标题栏内大控件可用 28（仅 `.titlebar`，上下各留 7）。
- **MUST** 中栏 `.editor-scroll` 的四边 20px 属内容留白，不是栏内衬 8px；栏内衬仍只指栏容器自身内衬，不得据此把栏内衬改成 20px。
- **MUST** 禁止局部控件高度魔法值（如 `--cw-control-h`、`--ai-ctl-h`），统一用尺寸档或 `--wf-*`。
- **MUST** 间距 4px 网格、默认 8；既有半档仅分区 6、列表行 10、卡片 14×16；新增优先 4 / 8 / 12 / 16 / 20 / 24 / 32。

### 8.5 列表行与选中态

- **MUST** 树 / 导航行内衬 9×10、数据行 8×10、行内 gap 10、圆角 `--r-lg`；同类行不另立内衬。
- **MUST** 选中态公式：`background: color-mix(in srgb, var(--brand) var(--select-tint), var(--pane))`（卡内混 `--soft-solid`；light / dark / sage 18%、honey 24%）；主名 `--brand` + 600；状态点 `--brand`。
- **MUST** 选中行 hover 回落 `--soft-hover-solid`（卡内 `--control-on-soft`），不在品牌底上叠第二层品牌色。
- **MUST** 禁止整行加粗、左侧色条、下划线等第二套选中语言；禁止只换文字色不换底（或反之）。
- **MUST** 选中态不用描边 / 光环；品牌文字不得作唯一标识，必须同时有品牌底 + 600 字重。
- **MUST** 行操作按钮 22×22，绝对定位右缘，`visibility` + `opacity` 在 `:hover` / `:focus-within` 浮现；主名用 `margin-right` 让位（48 / 52 / 72 / 95），不用 `padding`。
- **MUST** 行 hover 只过渡背景色；新增用 `--dur-fast`，修改既有沿用原时长。

### 8.6 状态呈现

- **MUST** 判定顺序：loading → error → empty → content；loading 先于 error / empty，error 先于 empty。
- **MUST** 已有数据时读取错误不替换内容，用行内提示 / 重试条保留旧数据。
- **MUST** 空态用 `EmptyState`（紧凑 180 / 常规 260），错误态用 `LoadErrorState`（danger 标题 + 重试）；禁止冒充或自写第二套。
- **SHOULD** 300ms 内可完成的读取不闪 loading。

### 8.7 浮层与弹窗

- **MUST** 对话框一律 `Modal + Window`（Window 负责面板 / 标题 / 底栏），不直接写遮罩 + 面板。
- **MUST** 宽度只用 360 / 480 / 640 / 880（sm / md / lg / xl）；底栏按钮 `min-width: 104px`。
- **MUST** z 层级只用 `--z-*`；目标档位：下拉 60 / 状态栏 900 / 格式工具条 940 / tooltip 990 / modal 1000 / select 1040 / toast 1100。当前仅 `--z-hover-card`(970) / `--z-popover`(971) / `--z-popover-nested`(972) 已令牌化，其余字面量待收敛；新代码不得写裸 `z-index`。
- **SHOULD** 新浮层落在既有档位之间，不用 `z-index: 9999` 兜底。

### 8.8 动效与卡片 hover

- **MUST** 卡片 hover 不使用 `transform` 位移 / 缩放，只改颜色 / 描边 / 阴影。
- **MUST** 卡片 hover 用边缘光晕：`0 0 0 1px color-mix(in srgb, var(--brand) 45%, transparent)` + `0 0 24px -6px color-mix(in srgb, var(--brand) 50%, transparent)` + `var(--sh-sm)` + `var(--panel-ring)`；选中不叠环与光晕，只靠品牌底与标题色。
- **MUST** hover 的 `transition` 只含 `box-shadow` / `border-color` / `background` / `color`，不含 `transform`。
- **MUST** 新代码动效时长用 `--dur-fast` / `--dur-slow`，缓动用 `--ease` / `--ease-out`；不写新字面量。存量字面量（约 140 处，实际多为 150–180ms，与 `--dur-fast` 120ms 不一致）在修改既有规则时沿用原时长，不顺手换令牌。
- **MUST** 功能性 `transform`（Modal 进出场、折叠箭头、Switch 滑块、按钮按压、卡片网格列数变化 FLIP）必须包在 `prefers-reduced-motion: reduce` 的关闭分支内。
- **SHOULD** 入场位移统一 8px（`wf-enter-up` / `wf-exit-down`）。

### 8.9 分隔线与装饰

- **MUST** 窗口内渐隐分隔线用 `var(--wf-window-fade-line)`，窗口外用 `var(--line)`；1px 高、伪元素、`linear-gradient(to right, transparent, <line> 20%, <line> 80%, transparent)`。
- **MUST** 实线分隔一律 `1px solid var(--line)`；不用背景块模拟分隔。
- **SHOULD** 装饰渐隐 / 光斑不承载状态信息。

### 8.10 禁止清单与交付自检

- **MUST NOT**：
  1. 卡片 / 行 hover 用 `transform`；
  2. 硬编码颜色（`#hex` / `rgb()` / `hsl()`）或裸阴影色值；
  3. 新增 5 档之外的字号档；
  4. 新增局部控件高度魔法值；
  5. 自造第二套选中态（左色条 / 下划线 / 整行加粗）；
  6. 裸 `z-index`、裸时长、裸缓动；
  7. 复制整份组件做平行实现；
  8. 用 `--soft` 等半透明令牌填充卡片 / 控件主体；
  9. 给仅由主题令牌引起的 `color` / `background` / `box-shadow` 挂 `transition`；
  10. 滥用 `backdrop-filter`（仅窗口材质、Modal 遮罩、固定态活动栏）；
  11. 用空态冒充错误，或错误态替换已有内容；
  12. 覆盖共享组件样式而不写例外注释与登记。
- **MUST** 交付前自检：① 颜色 / 圆角 / 阴影 / 时长 / 缓动全部走令牌；② 控件高度统一 32；③ 同一行控件等高；④ 列表行内衬与选中态符合 §8.5；⑤ 三态顺序 loading → error → empty；⑥ 卡片 hover 无 `transform`；⑦ 对话框走 `Modal + Window` 且浮层 z 层级用令牌；⑧ 新增字面量例外已登记；⑨ 新增 / 修改文案已走 `t()`（§10）；⑩ 组件复用而非复制（§9）。

## 9. 组件通用化约束

- 功能 / 类型相同的组件必须做成共享组件（`src/renderer/src/components/` 或对应共享层），禁止页面内复制平行实现。
- 差异用 props / 配置 / children / CSS 变量 / 条件类表达，不复制整份组件。
- 新建前先检索既有组件；两处以上相同结构 / 行为即上提共享；重构触及时顺手收敛。
- 确有不可调和的域差异才独立实现，并在注释处登记理由。
- 存量平行实现（章节 / 大纲列表面板）分批收敛：行为 hook、共享行组件、CSS 优先，域特有逻辑留在页面层。

## 10. 国际化（i18n）约束

- **界面文案必须走 `t()`**：按钮、标题、提示、空态、`aria-label`、`title`、`placeholder`、`alt`、toast、确认框等一切可感知文本，不得硬编码中文。
- **资源组织与 key**：文案放 `src/renderer/src/i18n/locales/<locale>/`，按 ns 一文件一对象；组件用 `useTranslation('<ns>')` 点分取用，跨 ns 多次调用；key 用 `<group>.<leaf>` 小写 camelCase，稳定不随 UI 微调改名；插值用 `{{name}}`，富文本用 `<Trans components={{ b: <b /> }} />`，不手工拼标签。
- **新增 ns 双端注册**：同时在 `locales/zh-CN/` 与 `locales/en/` 建同名文件，并在两处 `locales/*/index.ts` 汇总登记（顺序一致），禁止只加一侧。
- **zh-CN 为真源、en 同步**：`en` 文件头保留「机翻占位 · 待校」；`en` 经 `satisfies ZhCNResources` 与 zh-CN 保持 key 全等，缺 / 多 key 由 `npm run typecheck` 报错，不得跳译。
- **语言与持久化**：仅 `zh-CN` / `en`（`SUPPORTED_LOCALES`）；真源为 `settings` 表 `locale`，缺省按 `navigator.language` 经 `resolveLocale` 规整、回退 `DEFAULT_LOCALE`（`zh-CN`）；切换必须经 `LocaleProvider` 三处同步（i18next + `<html lang>` + 落库），不另存状态。
- **类型以 zh-CN 为准**：`i18n/types.d.ts` 的 `CustomTypeOptions`（`defaultNS: 'common'`、`resources: ZhCNResources`）提供 key 校验；报错修资源，不放宽类型。
- **不译项**：品牌「Writer's Forge」、用户 / 演示数据、分类名（`categories.name`）、封面色 `COVER_COLORS[].label`，不得拆进 i18n。
- **二期边界**：章 / 卷中文编号、相对时间、主进程日志与种子数据保持中文，不顺手改。
- **`<html lang>` 首帧**：`index.html` 静态写 `zh-CN`，运行期由 `LocaleProvider` 校正；页面不得自行改写 `document.documentElement.lang`。
