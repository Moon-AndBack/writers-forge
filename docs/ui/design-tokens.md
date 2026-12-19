# 设计令牌（Design Tokens）

本文描述 `src/renderer/src/styles/theme.css` 的令牌体系：单一真源的组织、主题标识与 `system` 解析、主题无关令牌、四套主题的分组与差异、不透明 / 半透明令牌与窗口材质的配合、系统强调色、主题切换过渡、样式导入顺序与使用规约。

- 令牌定义：`src/renderer/src/styles/theme.css`（495 行，217 条声明）
- 主题标识 / 解析：`theme/themes.ts`、`theme/ThemeProvider.tsx`；系统强调色：`theme/useSystemAccent.ts`、`theme/color.ts`、`src/main/theme.ts`、`src/main/ipc/theme.ts`
- 切换过渡：`theme/themeReveal.ts`、`styles/components/motion.css`；材质 / 外壳：`styles/material.css`、`styles/shell.css`；入口：`styles/index.css`、`App.tsx`

---

## 1. 单一真源与文件结构

`theme.css` 是**主题 / 语义令牌**的单一真源（颜色、字号、圆角、字体、动效、层级、光斑）；其他样式一律 `var(--x)` 取用，组件样式不得重定义同名主题令牌。注意：领域色板 / 组件局部变量不在本文件范围内——`chip-pill-tokens.css`（29 条 `--*:` 声明 / 8 个唯一自定义属性）、`entity-highlight-tokens.css`（9 条声明 / 9 个唯一属性：5 基色 + 3 旧别名 + 1 hover ring）、`theme-switcher.css`（28 条 `--mini-*` 预览镜像）各自定义领域令牌；`material.css` 另派生材质态专用的 `--surface-pane*` / `--surface-panel-shadow`；`shell.css`、`window.css`、`clean-words.css`、`writer-ai.css` 等另有局部变量。间距 / 控件高度 / 选中态等视觉规则不在本文件，见 [`design-language.md`](./design-language.md)。

| 区块         | 选择器                        | 行号    | 声明数  | 作用                                                                                                          |
| ------------ | ----------------------------- | ------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| 主题无关     | `:root`                       | 9-178   | 72      | 排版、字号、圆角、控件高度、字体、动效、层级、光斑、材质透明度、固定前景 / 高光、chrome 组、选区、CanvasGraph |
| 亮色（默认） | `:root, [data-theme='light']` | 181-278 | 38      | 亮色主题，同时是全部主题的**基底**                                                                            |
| 暗色         | `[data-theme='dark']`         | 281-356 | 36      | 暗色主题                                                                                                      |
| 浅绿         | `[data-theme='sage']`         | 359-422 | 35      | 浅绿主题                                                                                                      |
| 浅黄         | `[data-theme='honey']`        | 425-495 | 36      | 浅黄主题                                                                                                      |
| **合计**     | —                             | —       | **217** | —                                                                                                             |

- **亮色块与 `:root` 同挂 `<html>`**：选择器是 `:root, [data-theme='light']`，任何主题下都会命中。sage / honey 块同为 0,1,0 特异性且排在后面，只覆盖自己声明的属性，**未声明项回退到亮色块**——这正是它们分别为 35 / 36 条的原因（省略了 `--sh-xs`、`--sh-sm`、sage 的 `--overlay-mask` 等）。
- 每个主题块首行写 `color-scheme`（light / dark），驱动原生滚动条、表单控件与选区基线；块内分组顺序固定：桌面/窗口表面 → 交互底色 → 不透明交互底色 → 控件 on-soft → 文本 → 品牌/语义 → 正文 → 阴影/描边 → 遮罩 → 选区。变量名沿用原型命名，仅 `--desk-3` 大小写被规范为小写。

> `theme.css` 顶部注释已改指 `docs/ui/design-language.md`。`template/` 已删除，**不得**再作为设计出处；以当前取值为准。

---

## 2. 主题标识与 `system` 解析

| 常量                          | 值                                         | 说明                                                            |
| ----------------------------- | ------------------------------------------ | --------------------------------------------------------------- |
| `THEME_IDS`                   | `system`、`light`、`dark`、`sage`、`honey` | 用户可选项（`themes.ts:9`）                                     |
| `ThemeId` / `ResolvedThemeId` | 五者联合 / 去掉 `system`                   | 前者含 `system`；后者是写入 `data-theme` 的值（`themes.ts:14`） |
| `DEFAULT_THEME`               | `'system'`                                 | 缺省档（`themes.ts:31`）                                        |
| `THEME_SETTING_KEY`           | `'theme'`                                  | settings 表持久化键（`themes.ts:34`）                           |
| `isThemeId()`                 | 字符串守卫                                 | 校验持久化值（`themes.ts:36-38`）                               |

解析规则（`ThemeProvider.tsx:16-20`）：`system` 在系统深色时解析为 `dark`、否则 `light`；其余四档原样返回。系统明暗保存在可写的 `systemDark` 状态（初值取 `matchMedia`），并由空依赖 effect 订阅 `(prefers-color-scheme: dark)` 的 change 事件实时更新（`ThemeProvider.tsx:36-49`）——订阅只注册一次，`setTheme` 重建不会重复订阅 / 退订。

- **切回 `system` 时以主进程返回的权威明暗为准**：主进程按应用主题设置 `nativeTheme.themeSource` 后，`matchMedia` 返回的是被覆盖后的值而非真实 OS 状态。`setTheme('system')` 先经 `theme:apply` 取回 `shouldUseDarkColors`，同批校正 `systemDark` 与档位后再提交，避免从 sage 切回 system（OS 深色）时先解析成 light、随后媒体查询翻回再硬切 dark 的「先浅后深」（`ThemeProvider.tsx:96-117`；主进程映射见 [`window.md`](./window.md) §4.7）。显式 light / dark / sage / honey 不受此影响：它们不读系统明暗。
- `data-theme` **只写解析结果**，绝不写 `system`（`ThemeProvider.tsx:51-57`）。四套主题块不需要也不应出现 `[data-theme='system']`。
- settings 保存的是**用户选择本身**（`ThemeProvider.tsx:62-65`），取值可以是 `system`；启动时 `main.tsx:34-42` 预取并经 `isThemeId` 校验后传入 `initialTheme`，避免异步读取造成闪屏。易混淆点：**`system` 会落库，但不会进 `data-theme`**——前者是偏好，后者是生效值。

---

## 3. 主题无关令牌（72 条）

`:root`（`theme.css:9-178`）中取值与主题无关的令牌：

| 变量                        | 值 / 含义                                  | 用途                                                                                    |
| --------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `--page-width`              | `620px`                                    | 中栏版心最大宽度（仅章节 / 大纲；右栏由 `.rp-view` 归为 `100%`）                        |
| `--doc-font`                | 系统默认字体栈                             | 文档正文，与 `typographyContext.ts` 的 `DEFAULT_DOC_FONT` 逐字一致                      |
| `--doc-line`                | `2`                                        | 正文行高倍数                                                                            |
| `--doc-zoom`                | `1`                                        | 正文缩放，`calc(18px * var(--doc-zoom))`                                                |
| `--doc-letter`              | `0.01em`                                   | 正文字距                                                                                |
| `--fs-micro`                | `10px`                                     | 微字（Badge / 徽标 / 关闭图标 / 元信息提示）                                            |
| `--fs-body`                 | `12px`                                     | 界面基准（输入 / 按钮 / 紧凑正文）                                                      |
| `--fs-title`                | `14px`                                     | 卡片 / 详情 / 弹窗标题                                                                  |
| `--fs-display`              | `20px`                                     | 展示档：欢迎标题 / 视口占位                                                             |
| `--fs-display-lg`           | `26px`                                     | 展示档：文档标题                                                                        |
| `--r-lg`                    | `8px`                                      | 界面统一圆角（面板 / 卡片 / 浮层 / 控件 / 列表行 / Tag / Badge）                        |
| `--r-pill`                  | `999px`                                    | 胶囊 / chip（含与 `.wf-tag` 叠加态）/ 开关轨道 / 进度条 / 滚动条全圆                    |
| `--control-h-sm/md/lg`      | `32px`                                     | 控件高度单档；三值同名仅为兼容旧引用                                                    |
| `--row-act`                 | `22px`                                     | 行操作按钮与 `.doc-meta` 元信息胶囊共用（§9 #18 / #35）                                 |
| `--font`                    | Segoe UI Variable / 微软雅黑 / PingFang 栈 | 界面字体（挂在 `body`）                                                                 |
| `--serif`                   | 宋体 / Source Han Serif / Georgia 栈       | 衬线字体（书封、摘录）                                                                  |
| `--mono`                    | Cascadia Mono / Consolas 栈                | 等宽字体（代码、字数）                                                                  |
| `--ease`                    | `cubic-bezier(0.33, 0, 0.67, 1)`           | 对称缓动，交互与主题淡化共用                                                            |
| `--ease-out`                | `cubic-bezier(0.22, 1, 0.36, 1)`           | 进场专用（快出慢入）                                                                    |
| `--dur-fast`                | `120ms`                                    | 状态反馈（hover / 颜色 / 背景）                                                         |
| `--dur-slow`                | `240ms`                                    | 位移 / 尺寸变化 / 展开收起 / 进场                                                       |
| `--dur-theme-reveal`        | `400ms`                                    | 主题切换覆盖层三阶段（模糊 / 不透明遮罩 / tint 交叉），合计 1.0s                        |
| `--dur-theme-badge-in`      | `300ms`                                    | 主题切换图标入场（仅覆盖层图标消费）                                                    |
| `--dur-theme-badge-hold`    | `700ms`                                    | 主题切换图标完全可见停留（仅覆盖层图标消费）                                            |
| `--dur-theme-badge-out`     | `250ms`                                    | 主题切换图标淡出（仅覆盖层图标消费）                                                    |
| `--z-hover-card`            | `970`                                      | 悬停卡浮层                                                                              |
| `--z-popover`               | `971`                                      | 「+N」等浮窗                                                                            |
| `--z-popover-nested`        | `972`                                      | 嵌套详情卡                                                                              |
| `--z-theme-reveal`          | `1105`                                     | 主题切换全屏覆盖层（仅动画期间存在，结束即移除）                                        |
| `--z-row-raised`            | `1`                                        | 行内拖拽抬升（非浮层）                                                                  |
| `--desk-spot-1/2/3`         | `1000×640` / `880×620` / `700×500`（px）   | `.shell` 三层 radial 光斑的椭圆尺寸                                                     |
| `--desk-solid-alpha`        | `25%`                                      | acrylic 的 `--desk-solid` 保留不透明度（mica 不使用）；与 58% 面板相乘 ≈ 31.5% 壁纸贡献 |
| `--pane-surface-alpha`      | `58%`                                      | 材质态面板底不透明度（`--surface-pane`）；仅三栏 / 悬浮活动栏，浮层与 none 不用         |
| `--surface-pane-float`      | 默认 `var(--pane)`；材质态 `--text` 10%    | 面板浮卡底（右栏伏笔 / 灵感 / 剧情卡、AI 气泡等）                                       |
| `--surface-pane-float-ring` | 默认 `none`；材质态 1px `--text` 8%        | 面板浮卡边界，替代域内 `box-shadow: none`                                               |
| `--chrome-fill`             | `var(--pill-bg-solid)`                     | 标题栏 / 状态栏控件底；材质态覆写为 `--text` 5% 薄雾                                    |
| `--chrome-fill-hover`       | `var(--pill-bg-hover-solid)`               | chrome 控件 hover；材质态 `--text` 8%                                                   |
| `--chrome-fill-strong`      | `var(--soft-press-solid)`                  | chrome 控件按下 / 强底；材质态 `--text` 11%                                             |
| `--chrome-hover`            | `var(--soft-hover-solid)`                  | chrome 轻量 hover；材质态 `--text` 7%                                                   |
| `--chrome-active`           | `brand 18%` 混 `--pane`                    | 段控滑块 / 激活底；材质态 `brand 20%` 混 `transparent`                                  |
| `--chrome-active-soft`      | `brand 12%` 混 `--pane`                    | 状态栏激活浅底；材质态 `brand 14%` 混 `transparent`                                     |
| `--chrome-ring`             | `none`                                     | chrome 描边环；材质态展开为 `1px --text 8%`，none 下不产生阴影层                        |
| `--selection-bg`            | `brand 22%` + transparent                  | 全局 `::selection` 底色，随当前主题 `--brand` 变化                                      |
| `--on-brand`                | `#ffffff`                                  | 品牌实底 / 渐变上的固定白前景（主按钮、复选框勾选 / 半选）                              |
| `--on-danger`               | `#ffffff`                                  | 危险实底上的固定白前景（危险按钮、关闭点 / 删除 hover）                                 |
| `--switch-thumb-bg`         | `#ffffff`                                  | 开关滑块固定白（关闭 / 开启两态同色，不取 `--pane`）                                    |
| `--book-cover-highlight`    | `rgba(255, 255, 255, 0.28)`                | 书籍封面顶部固定白色高光叠加（`.book-cover::before`）                                   |

> CSS 会把 `border-radius` 钳制到 `min(宽, 高) / 2`：≤16px 元素设 8px 后渲染为正圆（16px 复选框 / 分组箭头），18×20 回收站箭头约 89% 半径（近圆），22px Tag / Badge 约 73% 半径。这是两档统一的必然结果，不是刻意设计（详见 [`design-language.md`](./design-language.md) §1.2 / §9 #20）。Tag 与胶囊层（`.chip-pill` / `.dossier-card__chip` / `.dossier-card__type`）叠加时圆角固定取 `--r-pill`，由 `chip-pill.css` 的双类规则保证，与加载顺序无关。

> `--page-width` 只作用于中栏版心（章节 / 大纲，状态栏「页宽」档 520 / 620 / 760 / 100%）。右栏根 `.rp-view` 在 `writer-editor-doc.css` 中把该令牌归为 `100%`，剧情 / 设定 / 伏笔 / 灵感右栏正文始终全宽，不随页宽设置收口。

### 3.1 CanvasGraph 画布令牌（`:root` 20 条 + 主题 2 条）

> 共享 Canvas 关系图引擎（`components/graph-canvas/`，三图已接入，含 `force` / `layered` 两种布局）专用。几何 / LOD / 未连线托盘令牌放 `:root`，Canvas 与模拟层在启动 / 主题切换时读取；`--graph-dot-color` 与 `--graph-glow-strength` 是主题相关令牌，已按四套主题各自声明（light / sage / honey 发光 0.55、dark 1.0），不依赖 `:root` 继承。

| 变量                                  | 值                                     | 用途                                                                 |
| ------------------------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `--graph-dot-gap`                     | `24px`                                 | Canvas 点阵间距（相机缩放下自动倍增，避免低缩放点阵过密）            |
| `--graph-edge-width`                  | `1.25px`                               | 默认边线宽（屏幕等宽，绘制时按 scale 换算）                          |
| `--graph-node-fill-mix`               | `18%`                                  | 节点淡色底中预设子类色的混入比例（其余为 `--pane`）                  |
| `--graph-focus-opacity`               | `0.24`                                 | 悬停节点或边 / 选中节点聚焦时非焦点节点与边的弱化不透明度            |
| `--graph-node-worldview-width/height` | `120px / 48px`                         | 世界观圆角矩形尺寸（旧 `hexagon` 兼容；现行 `roundRect` 与势力共用） |
| `--graph-node-faction-width/height`   | `120px / 48px`                         | 势力圆角矩形尺寸                                                     |
| `--graph-node-character-width/height` | `56px / 56px`                          | 人物圆形尺寸                                                         |
| `--graph-node-item-width/height`      | `96px / 40px`                          | 物品六边形尺寸                                                       |
| `--graph-lod-name-scale`              | `0.45`                                 | 低于此缩放隐藏节点名称，只保留形状与预设子类色                       |
| `--graph-lod-dot-scale`               | `0.25`                                 | 低于此缩放退化为预设子类实色块 / 圆点                                |
| `--graph-dot-color`                   | `--text` 4.5% / dark 5%（color-mix）   | 点阵颜色；主题相关，四主题各自声明                                   |
| `--graph-glow-strength`               | light / sage / honey `0.55`；dark `1`  | 节点发光强度系数（暗色更强）                                         |
| `--graph-unlinked-fill`               | `--text` 3% + transparent（color-mix） | 未连线托盘薄雾底；材质态直接叠在透明画布上                           |
| `--graph-unlinked-ring`               | `--text` 8% + transparent（color-mix） | 未连线托盘 1px 描边环                                                |
| `--graph-unlinked-title`              | `var(--text)`                          | 托盘标题文字                                                         |
| `--graph-unlinked-hint`               | `var(--text-mute)`                     | 托盘说明文字                                                         |
| `--graph-unlinked-group`              | `var(--text-dim)`                      | 类型组标题文字                                                       |
| `--graph-unlinked-count`              | `var(--text-mute)`                     | 托盘总数 / 组计数                                                    |

分组计数：排版 5、字号 5、圆角 2、控件高度 4、字体 3、动效 8、层级 5、光斑 3、材质 5（`--desk-solid-alpha` / `--pane-surface-alpha` / `--surface-pane` / `--surface-pane-float` / `--surface-pane-float-ring`）、chrome 7、选区 1、固定前景 / 高光 4、CanvasGraph 20，共 **72** 条。层级令牌覆盖 970–972 三档（悬停卡 < 浮窗 < 嵌套卡）、1105（主题切换覆盖层）与行内抬升 1；970–972 仅 `entity-highlight.css` / `writer-right-panels.css` 引用，`--z-row-raised` 仅用于行内拖拽；其余层级仍是字面量：60（下拉 / 主题面板）、100 / 101（活动栏）、900（状态栏弹窗）、940（格式工具条）、990（tooltip）、1000（Modal）、1040（Select / Combobox）、1100（Toast），另有 1–20 的局部层叠。目标档位与收敛计划见 `design-language.md` §6.2。注释明确本组光斑仅 light / sage / honey 生效——dark 由 `shell.css` 的 `[data-theme='dark'] .shell` 整体替换为无光斑的斜切色带，**四主题块均不覆写** `--desk-spot-*`。

---

## 4. 四套主题令牌

### 4.1 分组与条数

四套主题按同一分组组织，但**条数并不相同**，不能从 light 机械推导：

| 分组            | light  | dark   | sage   | honey  | 说明                                                    |
| --------------- | ------ | ------ | ------ | ------ | ------------------------------------------------------- |
| 桌面 / 窗口表面 | 8      | 5      | 8      | 8      | dark 无 `--desk-glow-*`                                 |
| 写作中栏        | 1      | 1      | 1      | 1      | `--doc-surface`（sage / honey 仅章节 / 大纲为护眼纸色） |
| 交互底色        | 2      | 2      | 2      | 2      | `--soft` / `--line`                                     |
| 不透明交互底色  | 5      | 5      | 5      | 5      | `--*-solid`                                             |
| 控件 on-soft    | 3      | 3      | 3      | 3      | `--control-on-soft*`                                    |
| 分段选中底板    | 1      | 1      | 1      | 1      | `--seg-thumb-bg`                                        |
| 文本            | 4      | 4      | 4      | 4      | `--text*`（含 `--text-mute-weak`）                      |
| 品牌 / 语义     | 5      | 5      | 5      | 5      | `--brand*` / `--ok` / `--warn` / `--danger`             |
| 正文            | 2      | 2      | 2      | 2      | `--doc-text` / `--caret`                                |
| 阴影 / 描边     | 3      | 3      | 1      | 1      | sage / honey 省略 `--sh-xs`、`--sh-sm`                  |
| 浮层遮罩        | 1      | 1      | 0      | 0      | sage / honey 继承亮色块                                 |
| 文本选区        | 0      | 1      | 0      | 1      | light / sage 用 `:root` 的 22%                          |
| 选中态混入      | 1      | 1      | 1      | 1      | `--select-tint`                                         |
| CanvasGraph     | 2      | 2      | 2      | 2      | `--graph-glow-strength` / `--graph-dot-color`           |
| **合计**        | **38** | **36** | **35** | **36** | —                                                       |

### 4.2 桌面与窗口表面

| 变量                | light                | dark          | sage         | honey        |
| ------------------- | -------------------- | ------------- | ------------ | ------------ |
| `--desk-1`          | `#dfe4f2`            | `#1c1c2b`     | `#dbe9dc`    | `#ece3cd`    |
| `--desk-2`          | `#eef0f6`            | `#1c1c2b`     | `#e9f1ea`    | `#f5edd9`    |
| `--desk-3`          | `#e6e9f4`            | `#19202b`     | `#e0ebe2`    | `#eee5d1`    |
| `--desk-solid`      | `#eef0f6`            | `#161616`     | `#e9f1ea`    | `#f5edd9`    |
| `--desk-glow-1/2/3` | 紫 / 蓝 / 白，α≈0.04 | **无**        | 绿系，α≈0.03 | 金系，α≈0.03 |
| `--pane`            | `#ffffff`            | `#202020`     | `#fcfffc`    | `#fffef9`    |
| `--doc-surface`     | `var(--pane)`        | `var(--pane)` | `#f0f8f0`    | `#faf6e8`    |

- `.shell` 桌面底 = 三层 radial 光斑 + `linear-gradient(150deg, --desk-1, --desk-2 45%, --desk-3)`（`shell.css:30-34`）；dark 由 `[data-theme='dark'] .shell` 覆盖为 4 层不透明色带（`#1c1c2b` / `#161616` / `#19202b`）。**这不是全库唯一例外**：书籍封面 / 状态胶囊固定色（`bookshelf.css:245-271`）、主题预览镜像（`theme-switcher.css:153-199`）、品牌标（`shell.css:142-145`）、头像白字、滚动条、胶囊预设色板、固定态活动栏磨砂、材质态面板 / chrome 透明等均已登记在 `design-language.md` 的「例外登记表」。
- `--desk-solid` 在 light / sage / honey 恒等于各自 `--desk-2`，dark 单独定为 `#161616`。窗口底色由主进程按材质写死（acrylic 开 → `#00000000`，关 → `#f3f3f3`），不随主题变化；Electron 文档说明 `#AARRGGBB` 的 alpha 仅在 `transparent: true` 时生效，本项目未开启（Windows 侧副作用），材质可见性以实机为准。原 `--win-rgb` 无任何消费，已删除。`--pane` 是左右栏 / 面板 / 编辑区在材质关闭时的默认不透明底（约 150 处，频次最高），材质态三栏改用 `--surface-pane`（见 §5）。`--doc-surface` 是写作中栏**章节 / 大纲**（`.editor-pane[data-module='chapters' | 'outline']` 整层，含回收站）专用底色：light / dark 与 `--pane` 同值，sage / honey 分别为 `#f0f8f0` / `#faf6e8` 护眼纸色；其它模块（剧情 / 设定五域 / 伏笔 / 灵感 / 时间线）中栏仍用 `--pane`，材质态随 `--surface-pane` 透明。纸面作用域内的 `--soft-solid` 等 5 个软底令牌在 `writer.css` 按本主题基色重派生。原先作为左右栏底色契约保留的 `--win-surface` 已无消费点，已于本次清理删除。

### 4.3 交互底色与控件底色

| 变量                                        | light                    | dark      | sage                | honey                |
| ------------------------------------------- | ------------------------ | --------- | ------------------- | -------------------- |
| `--soft`                                    | 黑 3.7%                  | 白 5%     | `rgb(20,60,30)` 5%  | `rgb(80,60,10)` 4.5% |
| `--line`                                    | 黑 8%                    | 白 10%    | `rgb(20,60,30)` 10% | `rgb(80,60,10)` 12%  |
| `--soft-solid`                              | `--text` 6% 混 `--pane`  | 5%        | `rgb(20,60,30)` 6%  | `rgb(80,60,10)` 6%   |
| `--soft-hover-solid`                        | 6%                       | 8%        | 8%                  | 7%                   |
| `--soft-press-solid`                        | 9%                       | 11%       | 11%                 | 10%                  |
| `--pill-bg-solid` / `--pill-bg-hover-solid` | 5% / 8.5%                | 7% / 12%  | 7% / 11%            | 6% / 10%             |
| `--control-on-soft` / `-hover`              | 13% / 18%                | 14% / 19% | 13% / 18%           | 13% / 18%            |
| `--control-on-soft-line`                    | 37%                      | 22%       | 37%                 | 37%                  |
| `--seg-thumb-bg`（分段选中底板）            | `--brand` 19% + `--pane` | 18%       | 19%                 | 24%                  |
| `--select-tint`（选中态品牌混入比例）       | 18%                      | 18%       | 18%                 | 24%                  |

- 半透明组中**只有 `--soft` 仍有消费点**（`writer-ai-markdown.css` 2 处）；`--soft-hover`、`--soft-press`、`--pill-bg`、`--pill-bg-hover` 早已被 `-solid` 取代、无任何消费点，已于本次清理从四主题块删除，新代码不要使用。light / sage / honey 的 `--soft-solid` **刻意加深到 6%**（左栏分区容器卡口径，全库共享），故 light 的 `--soft-solid` 与 `--soft-hover-solid` 同值，这是有意为之。
- 混色分两派：light / dark 用 `var(--text)`（dark 下白字混入 = 提亮）；sage / honey 固定用本主题基色 `rgb(20,60,30)` / `rgb(80,60,10)` 以保住绿调 / 暖黄调，改用 `--text` 会掉色相。
- **控件 on-soft 的方向相反**：light 下 `--text` 为深色，13% 混入使控件**更深**；dark 下为白色，14% 混入使控件**更亮**。统一取向是「**默认态无描边，边界靠底色差**」：浅色系约 1.13–1.16:1（已去掉旧 10% + 37% 内描边的第二套语言），dark 约 1.35:1；`--control-on-soft-line` 只用于 focus / invalid / checked 等状态线。微调只需改这三行比例，且四套主题各自显式定义，不依赖 `:root` 继承。
- **分段控件选中底板**（`--seg-thumb-bg`）不混 `--soft-solid` 而混 `--pane`：thumb 没有「行位于卡片内」的背景差可依赖，且已去掉 1px 品牌描边，比例需不低于 §8.5 的 `--select-tint`（18% / honey 24%）——light / sage 19%、dark 18%、honey 24%（honey 品牌色与纸面明度最接近）。其余仍由品牌文字 + 600 字重表达选中。

### 4.4 文本、品牌与正文

| 变量                                    | light                             | dark                              | sage                              | honey                             |
| --------------------------------------- | --------------------------------- | --------------------------------- | --------------------------------- | --------------------------------- |
| `--text` / `--text-dim` / `--text-mute` | `#1a1a1a` / `#5c5c5c` / `#8a8a8a` | `#fff` / `#c8c8c8` / `#909090`    | `#1a2a1e` / `#4e6254` / `#7e8f83` | `#2b2415` / `#6a5c3c` / `#96886c` |
| `--text-mute-weak`                      | 同 `--text-mute`（`#8a8a8a`）     | 同 `--text-mute`（`#909090`）     | 同 `--text-mute`（`#7e8f83`）     | 同 `--text-mute`（`#96886c`）     |
| `--brand` / `--brand-2`（静态）         | `#5b4de8` / `#2f9ae0`             | `#8b7ff0` / `#5fc0ec`             | `#4a9d5f` / `#6cbf88`             | `#c99426` / `#e0b85e`             |
| `--ok` / `--warn` / `--danger`          | `#0f7b4f` / `#9d5d00` / `#c42b1c` | `#4ccfa4` / `#f2b357` / `#e05252` | `#4a9d5f` / `#b88a1e` / `#c34a3a` | `#6b9d3a` / `#b88a1e` / `#c34a3a` |
| `--doc-text`                            | `#252b3b`                         | `#d8d8dc`                         | `#1f3225`                         | `#332a17`                         |
| `--caret`                               | `brand 55% + doc-text 45%`        | `var(--brand)`                    | `var(--brand)`                    | `var(--brand)`                    |

- **`--brand` / `--brand-2` 的静态值只是回退**：light / dark 下会被系统强调色内联覆盖（§6），sage / honey 始终使用静态值。
- light 的 `--caret` 由品牌色向正文色暗化，避免浅底上过亮；其余三套直接取 `--brand`。
- **`--text-mute-weak` 是材质态回退色**：默认与 `--text-mute` 同值；材质态面板作用域把 `--text-mute` 提升到 `--text-dim` 观感后，禁用 / 只读输入框改用它，保持「不可用」弱于可用元信息（`material.css` 的 `--text-mute-weak` 段）。
- **对比度现状（已决定按现状记录，不调整令牌值）**：`--text-mute` 在 `--pane` / `--soft-solid` 上为 3.45 / 3.06:1（sage 3.39 / 3.04:1、honey 3.45 / 3.11:1），低于 AA 4.5:1；`--brand` 作文字 light 5.72 / dark 4.96 达标，sage 3.32 / honey 2.68 未达标；选中行名四主题 2.17–4.40:1。使用边界（`--text-mute` 只承载可跳过阅读的元信息）与无障碍改进清单见 [`design-language.md`](./design-language.md) §2.3。
- **兼容层已删除**：`--bg` / `--fg` 原为历史令牌，仅 `global.css` 的 `body` 使用；`body` 已改用 `--desk-1` / `--text`，四套主题中的定义已移除。同组的 `--accent` / `--border` 已在更早批次删除。

### 4.5 阴影、遮罩与选区

| 变量                  | light             | dark               | sage / honey         |
| --------------------- | ----------------- | ------------------ | -------------------- |
| `--sh-xs` / `--sh-sm` | 黑 5% / 6% + 4.5% | 黑 30% / 30% + 25% | 继承 light           |
| `--panel-ring`        | 1px 黑 5%         | 1px 白 6%          | 本主题基色 6%        |
| `--overlay-mask`      | `rgba(0,0,0,.32)` | 同值               | 继承（0.32）         |
| `--selection-bg`      | `:root` 的 22%    | 30%                | sage 22% / honey 28% |

- `--panel-ring` 是面板描边的实际主力（20+ 处），常与 `--sh-*` 组合为 `box-shadow: var(--sh-sm), var(--panel-ring)`；窗口外阴影由系统承担，原先作为窗口卡片契约保留的 `--win-shadow` 无消费点，已于本次清理删除。遮罩浓度四主题统一 32%，**不随明暗变化**；组件一律引用 `--overlay-mask`。选区按底色明度单独调过：dark 22% 会糊进 `#202020` 故 30%，honey 品牌金与米色底明度接近故 28%，sage 沿用 22%。

### 4.6 light / dark 差异清单（不可互相推导）

1. **桌面结构**：light 是「光斑 + 斜向渐变」，dark 是硬编码四层色带（无光斑、无 `--desk-glow-*`）。
2. **交互底色方向**：light 用黑 α 压暗，dark 用白 α 提亮（`--soft` 3.7% → 5%，`--line` 8% → 10%）。
3. **`--soft-solid` 基数**：light 6/6/9/5/8.5%，dark 5/8/11/7/12%（dark 无「容器卡加深到 6%」偏移）；控件 on-soft 亦相反（light 13/18/37，dark 14/19/22）。
4. **阴影与描边**：light `--sh-xs` 5%、`--sh-sm` 6% + 4.5%；dark 30% / 30% + 25%，`--panel-ring` 由黑环变白环。
5. **光标与选区**：`--caret` light 混 `--doc-text`、dark 直接 `--brand`；选区 22% vs 30%；条数 38 vs 36（dark 少 3 条光斑、多 1 条选区）。

---

## 5. 不透明 / 半透明令牌与材质协同

`--*-solid` 组（各主题块各自的 `--soft-solid` 起始段）是组件自身填充专用：**alpha 恒为 1**，用 `color-mix` 把原半透明档的比例混入不透明 `--pane`。

| 令牌                                        | 语义                          | 典型消费                                                                                                                                  |
| ------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `--soft-solid`                              | 卡片 / 分区容器 / 次级按钮底  | 56 处（`surface.css`、`bookshelf.css`、`form.css`…）                                                                                      |
| `--soft-hover-solid`                        | 上述元素 hover                | 标题栏按钮、书卡、状态栏                                                                                                                  |
| `--soft-press-solid`                        | 按下态                        | 标题栏按钮                                                                                                                                |
| `--pill-bg-solid` / `--pill-bg-hover-solid` | 胶囊底 / hover                | `statusbar-widgets.css`                                                                                                                   |
| `--surface-pane`                            | 材质态面板底（`--pane` 58%）  | `material.css`（材质令牌段）；`.sidepane` / `.rightpane` / 非章节·大纲 `.editor-pane` / 悬浮 `.activitybar` / `.act-pill`（非 hover）     |
| `--surface-pane-card`                       | 材质态实底卡（58%）           | `material.css`；书架书籍卡与欢迎页引导卡（叠页面底约 68.5% / 58%）与右栏只读正文块（代码块 / 行内代码 / 表头 / 缺图占位，保持可辨识边界） |
| `--surface-pane-float`                      | 材质态面板浮卡底（文字 10%）  | `material.css`；右栏伏笔 / 灵感 / 剧情卡、AI 气泡、伏笔摘抄；叠 58% 面板 + 6% 软底复合约 64.5%（亚克力壁纸 26.6% / 云母 35.5%）           |
| `--surface-pane-float-ring`                 | 材质态浮卡边界（1px 文字 8%） | 同上；替代域内 `box-shadow: none` 的底色差边界，非材质态为 `none`                                                                         |
| `--surface-panel-shadow`                    | 材质态面板阴影（仅描边环）    | `material.css`（材质令牌段）；同上                                                                                                        |

材质（亚克力 / 云母）链路：

1. `WindowMaterialProvider` 在 `<html>` 写 `data-material='acrylic' | 'mica' | 'none'`（实际生效材质；**不写 `tabbed`**）。
2. 开启时 `.shell` 依材质分别处理：acrylic 通过 `--desk-solid-alpha` 保留 **25%** 不透明度的纯色 scrim（壁纸经实时模糊 + 25% scrim，贡献约 75%）；mica 的 `.shell` 为 `transparent`，不叠 scrim，标题栏与状态栏同样透明，直接透出云母；同时 `body` 背景置透明（`material.css:42-44`），否则 `body` 的不透明背景会挡住 DWM 材质。亚克力实时模糊、更透，云母采样壁纸着色、偏实色；客户区材质的实际可见性以实机为准（`backgroundColor` 的 alpha 需 `transparent: true` 才保证生效，本项目未开启）。
3. 材质态面板底不再固定不透明 `--pane`：左右栏 / 悬浮活动栏 / `.act-pill` 指示胶囊与中栏的非纸面模块用 `--surface-pane`（`--pane` 按 `--pane-surface-alpha` **58%** 混 `transparent`），sage / honey 的**章节 / 大纲** `.editor-pane` 保留不透明 `--doc-surface` 纸面（判别 `data-module`），其余模块与 light / dark 一致透明。面板内的 L2 / L3 软底（`--soft-solid` / `--soft-hover-solid` / `--soft-press-solid` / `--control-on-soft*`）必须在**同一作用域**改由 `--text` 混 `transparent` 重派生（比例逐项对齐原主题：light 6/6/9/13/18、dark 5/8/11/14/19），否则 58% 透明面板会在卡片内部重新铺实。右栏原先不透明的浮卡（伏笔 / 灵感 / 剧情卡、AI 气泡、伏笔摘抄）改用 `--surface-pane-float`（`--text` 10% 薄雾 + 1px 文字 8% 环；叠 58% 面板 + 6% 软底复合约 64.5%，壁纸透出 26.6% / 35.5%，仍高于面板），不再与面板同色叠加变实；只读正文块（代码块 / 行内代码 / 表头 / 缺图占位）保留 `--surface-pane-card`（58%）以维持可辨识边界；书架书籍卡与欢迎页引导卡也用 `--surface-pane-card`（叠页面底约 68.5% / 58%）。面板阴影同时降为 `--panel-ring`，避免半透明面板下叠出黑影。浮层（Modal / Select / Tooltip / 状态栏弹层）与固定态活动栏不参与，仍用不透明填充（后者见例外 #11）。
4. `--desk-solid-alpha` 是 acrylic 专用的主题无关 scrim 旋钮，四主题共用，固定为 **25%**（mica 不使用该令牌）。dark 的 `--desk-solid` 取 `#161616`（与色带中段同值），避免深色下材质偏亮。主进程窗口底：材质开 `#00000000`，关 `#f3f3f3`，避免创建瞬间黑闪（`window.ts` 的 `new BrowserWindow` 选项）；该 alpha 仅在 `transparent: true` 时保证生效，本项目未开启，材质可见性以实机为准。
5. 标题栏 / 状态栏不落三栏作用域，控件改用 `--chrome-*` 七令牌：默认值逐项等同改前的不透明底（`--pill-bg-solid` / `--pill-bg-hover-solid` / `--soft-press-solid` / `--soft-hover-solid` / brand 18% / brand 12% / none），材质态由 `material.css` 覆写为 `--text` 5 / 8 / 11 / 7% 薄雾、brand 20% / 14% 与 `1px --text 8%` 描边环。薄雾必须用 `--text` 反向派生，不用 `--pane`（浅色云母上明度差 < 1.02，hover 等于没有）。
6. **云母的 DWM 档位由主进程按应用明暗决定**：浅色（light / sage / honey）下发 `tabbed`（Mica Alt，着色更强），深色下发标准 `mica`；渲染层始终只标记 `mica`。原先的暗色 8% 白提亮层 `--mica-alt-scrim-alpha` 已删除，暗色恢复系统默认渲染。
7. **壁纸贡献估算（面板 / 书架区域）**：亚克力 ≈ (1 − 25%) × (1 − 58%) ≈ **31.5%**；云母无 scrim，≈ **42%**。面板浮卡以 `--text` 10% 薄雾叠在 58% 面板 + 6% 软底上，复合不透明度约 64.5%，壁纸以约 26.6%（亚克力）/ 35.5%（云母）透出；只读正文块仍为 58% `--pane` 卡底（复合约 83.4%），边界更实。书架页没有面板底，书籍卡 58% 直接叠在 25% scrim / 云母上：亚克力复合约 **68.5%**（壁纸 31.5%），云母 **58%**（壁纸 42%），仍严格高于页面底。以上为近似值；栏缝仍按 scrim / 材质原值透出，chrome 薄雾只覆盖控件自身（5–11%），实际观感以实机为准。

选择顺序：默认（材质关闭）组件填充用 `--*-solid`，`--soft-solid` 容器上的输入类控件用 `--control-on-soft*`；材质态只有左右栏 / 悬浮活动栏与 `.act-pill` / 非纸面中栏用 `--surface-pane`、面板浮卡用 `--surface-pane-float`（文字 10% + 1px 文字 8% 环，复合约 64.5%）、书架卡、欢迎页引导卡与只读正文块用 `--surface-pane-card`（58%，叠页面底约 68.5%）、标题栏 / 状态栏与书架工具条控件用 `--chrome-*`，并且软底必须同域重派生；浮层、sage / honey 章节 / 大纲纸面与 `.tb-brand-mark` 始终不透明。

---

## 6. 系统强调色

只有 **light / dark** 消费系统强调色；`system` 解析后落在这两档，因此也间接受影响。**sage / honey 一律使用 `theme.css` 的静态品牌色**（`useSystemAccent.ts:12-14`）。

1. 主进程 `getAccentColor()`（`main/theme.ts:56-64`）读 `systemPreferences.getAccentColor()`，`normalizeAccent()` 归一为 `#rrggbb`（`main/theme.ts:27-48`）。Electron 44 / Windows 返回**无 `#` 的 8 位 RRGGBBAA**（如 `0078D4FF`），归一化丢弃 alpha。
2. 读取失败 / 值非法返回 `null`，**不设固定兜底色**，渲染层据此回退主题静态色。
3. 渲染层经 `window.api.systemTheme.getAccentColor()` 首取，并 `onAccentChange()` 订阅（`preload/index.ts:449-458`）。
4. `setupThemeWatchers()`（`main/theme.ts:148-165`）监听 `nativeTheme.on('updated')`——系统明暗、高对比、强调色改动通常伴随该事件——向所有窗口发 `theme:accent:changed`（通道常量 `ACCENT_CHANGED_CHANNEL`，`main/theme.ts:18`）；IPC 在 `main/ipc/theme.ts` 注册。
5. `useSystemAccent()` 用 `useLayoutEffect` 写 `<html>` 内联样式：`--brand` = 强调色，`--brand-2` = `deriveBrand2(强调色)`（`color.ts:72-77`：深色向白混 32%、亮色向黑混 28%）；非 light/dark 或强调色为空时 `removeProperty` 清除覆盖。

- 覆盖在内联样式上，**`--brand` 的实际值随系统变化**；文档里的 `#5b4de8`、`#8b7ff0` 只能当回退值。订阅常驻、不随主题重建：从 sage / honey 切回 light / dark 会立即用缓存的强调色重新覆盖。
- 必须用 `useLayoutEffect`：主题切换覆盖层 commit 时，内联覆盖要与 `data-theme` 在同一次 commit 落地，否则遮罩后的界面会先显示静态品牌色再硬跳。
- 主题面板缩略图（`theme-switcher.css:152-198`）用**静态** `--brand`，因此 light / dark 缩略图高亮色与运行时可能不同，属预期；`--selection-bg` 由 `--brand` 派生，强调色变化会同步改变选区色。

---

## 7. 主题切换与模糊覆盖层

### 7.1 主动切换

`ThemeProvider.setTheme()`（`ThemeProvider.tsx:75-129`）：

```
next === theme → 直接返回（不重复过渡）

显式档（light / dark / sage / honey）：
  本地 resolveTheme(next, systemDark)
  resolved === 当前 dataset.theme → cancelThemeReveal + flushSync 只提交状态（不启动覆盖层）
  否则 → runThemeReveal({
           resolve: await theme:apply(next)（只同步原生材质，不采用其 resolvedTheme）
           commit:  dataset.theme = resolved + flushSync(state)
         })

system 档：
  runThemeReveal({
    resolve: await theme:apply('system') → 用 shouldUseDarkColors 解析
    commit:  dataset.theme + flushSync(setSystemDark + theme)
  })
```

- 「dataset 相同只提交状态」分支处理「当前是 `system` 且系统为暗，用户改选 `dark`」：`data-theme` 前后都为 `dark`，播放动画只会空转成「没反应」，故只更新选中态（`cancelThemeReveal` 同时清掉可能仍在途的遮罩）。`system` 档必须在遮罩内 `await` 主进程的 `shouldUseDarkColors`，**不能**用被 `themeSource` 强制过的 `matchMedia` 预解析，否则从 sage 切回 system（OS 深色）会先算出 light 再硬切 dark。持久化 effect（`ThemeProvider.tsx:60-63`）保存用户选择（可为 `system`），`window.api` 缺失时静默跳过。

### 7.2 被动切换

`resolvedTheme` 变化 → `useEffect` 直接写 `dataset.theme`（`ThemeProvider.tsx:49-55`），**不经** `runThemeReveal`：用户没有主动操作，整窗动画反而突兀。这是有意设计。

### 7.3 覆盖层实现

`runThemeReveal()`（`themeReveal.ts`）不再使用 View Transitions，改为动态创建全屏覆盖层（`components/theme-reveal.css`），不含 IPC 总时长 **1.85s**（模糊 400 + 不透明遮罩 200 + 图标入场 300 + 停留 700 + 淡出 250；tint 交叉 400 与图标入场并行）：

1. **模糊**（400ms）：`__blur` 以 `backdrop-filter: blur(12px)` + 旧主题 `--desk-solid` 55% tint 淡入；tint 值在创建时固化，避免 commit 后 `data-theme` 变化把旧色一起换掉。
2. **不透明遮罩**（200ms）：`__veil` 用旧主题 `--desk-solid` 100% 纯色升到 `opacity: 1`。
3. **解析**：遮罩完全不透明后才调用 `theme:apply`（system 档 await 权威明暗），且到调用之间没有 await；等待期间遮罩拦截指针与键盘，超过 3s 未返回按本地解析强制提交。这是修复「底色先变、三栏后变」的关键。
4. **交叉 + 图标入场**（400ms / 300ms）：同一同步段写 `dataset.theme` + `flushSync` React 状态；随后读取新主题 `--desk-solid` 写入 `__tint`，tint 从 0 → 1；中心 `__badge` 插入目标主题图标（112px、stroke 1.35、品牌 18% 柔光）并按独立时长缩放淡入。
5. **图标停留**（700ms）：tint 交叉在停留开始后 100ms 内收尾；图标保持 opacity 1 / scale 1 完全静止 700ms。
6. **淡出**（250ms）：整层 opacity 1 → 0，图标同时放大淡出，两者同时结束；完成后移除 DOM、把 `__veil` / `__tint` 归零并解除键盘拦截。

- 只动 `opacity` / `transform`，不逐帧改 blur 半径；遮罩 / tint 读 `--dur-theme-reveal`、图标读 `--dur-theme-badge-in|hold|out`、缓动读 `--ease` / `--ease-out`，读失败回退常量。
- 覆盖层 `z-index: var(--z-theme-reveal)`（1105），仅在动画期间存在。
- 快速连切：模块级 `revealSequence` 丢弃过期解析；处于 `blurring` / `veiling` / `revealing` / `holding` 的覆盖层被复用，取消旧 WAAPI 动画与图标停留计时后把旧主题色对齐到当前 `data-theme`、目标层与图标归零，再按最新目标重放 tint / 图标，**不重新模糊**；进入 `fading` 后新建覆盖层。
- 降级（直接 resolve + commit，不显示遮罩）：`prefers-reduced-motion: reduce`、页面隐藏、覆盖层创建抛错、动画异常；已解析时补提交一次（幂等），保证主题永不因动画失败而不切。

### 7.4 旧方案已移除

`motion.css` 的 `::view-transition-*` 整块与 `themeReveal.ts` 的 `document.startViewTransition` / WAAPI 伪元素编排已删除；`motion.css` 仍保留通用的 `wf-enter-up` / `wf-exit-down` / `wf-enter-fade` / `wf-fade-out` / `wf-pop-out`，未被误删。

---

## 8. 样式导入顺序与层叠契约

`styles/index.css`（14-35）的顺序有语义，不得随意调整。现行入口另含 `card-grid` / `entity-card` / `place-line` / `row-actions` 四条通用组件样式（位于 motion 与 global 之间），不影响下表的层叠语义：

| 顺序 | 文件                                                   | 为什么必须在此位置                                                                                                                                                  |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `fonts.css`                                            | `@font-face` 先就位，避免首帧字体回退                                                                                                                               |
| 2    | `theme.css`                                            | **所有令牌定义必须先于消费者**，且 `:root` / 亮色块早于各主题块                                                                                                     |
| 3    | `entity-highlight-tokens.css` / `chip-pill-tokens.css` | 实体高亮令牌与胶囊模块色系；胶囊默认基色 `--chip-base` 依赖前者，不再隐式依赖写作域加载链                                                                           |
| 4    | `base.css`                                             | 重置、`body` 字体、`::selection`、滚动条、减动效兜底                                                                                                                |
| 5    | `components/motion.css`                                | 工具类为单类选择器且当前无挂载点，放业务样式前，任何业务规则都能「后加载者胜」                                                                                      |
| 6    | `components/theme-reveal.css`                          | 主题切换全屏覆盖层：选择器独立、仅在动画期间挂载，放业务样式前避免被既有规则意外覆盖                                                                                |
| 7    | `global.css`                                           | 既有布局 / 组件样式                                                                                                                                                 |
| 8    | `chip-pill.css`                                        | 胶囊基类，就地派生 `--chip-fg`                                                                                                                                      |
| 9    | `chip-preset-colors.css`                               | **必须最后**：`.chip-p-*` 与 `.chip-m-*` 同为 0,1,0，只有后加载才能覆盖模块基色；其配对文字色也必须压过 `chip-pill.css` 的派生色，否则首帧「实色底 + 低对比字」闪烁 |

`App.tsx:22-23` 另有顺序依赖：`shell.css` 定义 `.shell` 基础底与 `[data-theme='dark'] .shell`（0,2,0），`material.css` 随后导入；`[data-material='acrylic'] .shell` 与 `[data-material='mica'] .shell` 也同为 0,2,0，**只能靠源码顺序胜出**；提前加载会被 dark 色带盖掉。

契约：① 令牌块永远在消费者之前，页面 CSS 不得重声明 `:root` 令牌；② 同特异性冲突靠「后加载者胜」，不用 `!important`；③ 需要让位时用 `:where()` 把特异性压到 0；④ 新增样式文件先判断属于「令牌 → 基础 → 组件 → 预设覆盖」哪一层再插入。

---

## 9. 使用规约

1. **禁止硬编码颜色**。颜色、`box-shadow` 的 rgba、`::selection`、遮罩、渐变一律取令牌。现有例外（dark 色带、书籍封面 / 状态胶囊、主题预览镜像、品牌标、头像白字、滚动条、胶囊预设色板、固定态活动栏磨砂、材质态面板 / chrome 透明等）逐条登记在 `design-language.md` 的「例外登记表」；新增例外须同时登记并写 `/* 例外：… */` 注释。
2. **不得给主题令牌挂 `transition`**。`--dur-*` 只服务交互（hover / 展开 / 拖拽 / 显隐）与进出场；仅由 `data-theme` 引起的 `color` / `background` / `box-shadow` 过渡一律删除。主题整体由全屏模糊覆盖层过渡，CSS 再过渡会出现「一部分渐变、一部分硬跳」。
3. **新增令牌必须四套主题齐全**。主题相关令牌在 light / dark / sage / honey 四块**各自显式声明**（尤其 `--control-on-soft*`，注释明确要求不依赖 `:root` 继承）；主题无关才放 `:root`。只加一侧会让某主题悄悄沿用亮色值。
4. **不得跨主题推导**。dark 的 `--desk-2/3`、`--pane`、阴影、选区透明度与 light 语义不同（§4.6），复制 light 比例再调亮度必然出错。
5. **默认不透明，材质态按登记透明**：组件填充默认用 `--*-solid`；只有材质态（acrylic / mica）的左右栏 / 悬浮活动栏 / 非纸面中栏可用 `--surface-pane`，面板浮卡可用 `--surface-pane-float`，书架卡、欢迎页引导卡与只读正文块可用 `--surface-pane-card`，标题栏 / 状态栏与书架工具条控件可用 `--chrome-*`，且软底必须同域重派生（`design-language.md` §9 #31 / #32 / #34）。浮层与 sage / honey 章节 / 大纲纸面始终不透明。
6. **界面字号走 `--fs-*`，正文 / 行高 / 缩放走 `--doc-*`**，时长走 `--dur-*`，缓动走 `--ease` / `--ease-out`；层级优先走 `--z-*`（当前 970–972 与 1105 已令牌化，其余待收敛，新代码不得再写裸 `z-index`）。新增代码禁止裸 `0.2s`、`ease-in-out`、字面量 `z-index`，以及界面 `font-size` 数值字面量（封面首字 34 / 56 已登记例外）；存量时长字面量修改时沿用原值，不趁改动换成令牌（[`design-language.md`](./design-language.md) §7.2）。
7. **语义色不改语义**：`--ok` / `--warn` / `--danger` 只表达状态，不当品牌强调；`--brand` 会被系统强调色覆盖，不要当固定色画插画。
8. **兼容层已删除**：`--bg` / `--fg` 已从四套主题移除，`body` 改用 `--desk-1` / `--text`；同组原 `--accent` / `--border` 已随更早批次清理删除。
9. 改令牌后核对四套主题的正文 / 次要文字 / 控件描边 / 选区对比度，并在窗口材质（亚克力 / 云母）开、关两种状态下各看一遍；若涉及主题或外观描述，同步教学书种子（`seedGuideBook/`）。

最后核对：2026-12-18
