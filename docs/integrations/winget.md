# winget 清单与发布

> 代码与清单是唯一真源。本文解释本仓库内 winget 清单的生成、校验与提交流程；
> 与脚本行为冲突时以 `scripts/winget-manifest.mjs` 为准。
>
> 最后核对：2026-12-10（v1.1.0）

## 1. 范围与边界

- 本仓库只维护**清单源文件**与生成脚本，不内置 winget、wingetcreate，也不复制
  `microsoft/winget-pkgs` 仓库。
- 清单最终通过 PR 提交到 [`microsoft/winget-pkgs`](https://github.com/microsoft/winget-pkgs)，
  由 winget 社区仓库的 CI 与维护者审核；本仓库的 `manifests/` 是提交前的工作副本。
- 只覆盖 Windows x64 的 NSIS 安装包（`writers-forge-<version>-setup.exe`）。
  无 MSI、无 arm64、无 portable / zip 条目。
- `dist/` 始终不入库；清单只记录 Release 资源的 URL 与 SHA256。

## 2. 目录与清单结构

路径遵循 winget-pkgs 约定：

```text
manifests/winget/m/Moon-AndBack/WritersForge/1.1.0/
├── Moon-AndBack.WritersForge.yaml               # version
├── Moon-AndBack.WritersForge.installer.yaml     # installer
├── Moon-AndBack.WritersForge.locale.en-US.yaml  # defaultLocale
└── Moon-AndBack.WritersForge.locale.zh-CN.yaml  # locale（可选，随附）
```

路径映射规则：

| 层级   | 取值               | 说明                                         |
| ------ | ------------------ | -------------------------------------------- |
| 根     | `manifests/winget` | 本仓库的镜像根，不是 winget-pkgs 仓库根      |
| 首字母 | `m`                | `PackageIdentifier` 首字母小写               |
| 发布者 | `Moon-AndBack`     | `PackageIdentifier` 发布者段，原样保留连字符 |
| 包名   | `WritersForge`     | `PackageIdentifier` 包名段，原样             |
| 版本   | `1.1.0`            | 与 `package.json`、Git tag `v1.1.0` 一致     |

目录路径段（首字母 / 发布者 / 包名 / 版本）与四个文件名都必须与
`PackageIdentifier` 原样对应（含连字符），winget-pkgs 按逐字匹配校验；不要做
去标点、大小写或其它归一化。脚本从标识推导路径与文件名，`--check` 会同时校验
目录路径与文件名是否一致。

四个文件的职责：

| 文件                  | `ManifestType`  | 关键内容                                                      |
| --------------------- | --------------- | ------------------------------------------------------------- |
| `*.yaml`              | `version`       | 包标识、版本、默认语言                                        |
| `*.installer.yaml`    | `installer`     | 安装器类型、Scope、架构、下载 URL、SHA256、静默开关、ARP 条目 |
| `*.locale.en-US.yaml` | `defaultLocale` | 发布者、主页、许可证、英文名称与描述、标签、发布说明链接      |
| `*.locale.zh-CN.yaml` | `defaultLocale` | 中文界面下的名称与描述；品牌名保持 `Writer's Forge` 不翻译    |

所有文件共用 `ManifestVersion: 1.6.0`；升级清单架构时必须四个文件同时改，
不能只改其中一个。

## 3. 1.1.0 的取值

| 字段                       | 值                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `PackageIdentifier`        | `Moon-AndBack.WritersForge`                                                                            |
| `PackageVersion`           | `1.1.0`                                                                                                |
| `InstallerType`            | `nullsoft`（winget 对 NSIS 的取值，不写 `nsis`）                                                       |
| `Architecture` / `Scope`   | `x64` / `user`                                                                                         |
| `InstallerUrl`             | `https://github.com/Moon-AndBack/writers-forge/releases/download/v1.1.0/writers-forge-1.1.0-setup.exe` |
| `InstallerSha256`          | `2E00E04F396E3A5BF7A6490975DB9D0B7281096FF0F00B9E4D7C1DD14CACAB78`                                     |
| `InstallerSwitches.Silent` | `/S`                                                                                                   |
| `AppsAndFeaturesEntries`   | `DisplayName: "Writer's Forge"`、`Publisher: Moon-AndBack`、`DisplayVersion: 1.1.0`                    |
| `License`                  | MIT（`LICENSE` 文件）                                                                                  |
| `Tags`                     | `writing` / `novel` / `worldbuilding` / `electron`                                                     |

`Scope: user` 对应 `electron-builder.yml` 的 `nsis.perMachine: false`：
winget 按用户级安装，默认落在当前用户目录，静默安装不请求管理员权限。

## 4. 生成与校验脚本

脚本为 Node ESM、零第三方依赖，只读本地文件，不访问网络：

```powershell
# 生成 / 覆盖当前 package.json 版本的清单
npm run winget:manifest

# 只校验，不写盘；不一致时退出码 1
node scripts/winget-manifest.mjs --check

# 查看帮助
node scripts/winget-manifest.mjs --help
```

执行逻辑：

1. 读取 `package.json` 的 `version`，校验其形如 `x.y.z`；
2. 定位 `dist/writers-forge-<version>-setup.exe`，不存在则报错并提示先构建；
3. 用 `node:crypto` 计算安装包 SHA256（大写十六进制）；
4. 按模板生成 4 个 YAML，写入
   `manifests/winget/m/Moon-AndBack/WritersForge/<version>/`；
5. 输出版本、安装包大小、哈希、目录，以及每个文件的
   `created` / `updated` / `unchanged` 状态。

`--check` 会核对：四个文件是否齐全、目录与文件名是否与 `PackageIdentifier`
原样对应、`PackageIdentifier` / `PackageVersion` / `ManifestType` /
`ManifestVersion` 是否一致、`InstallerUrl` 是否指向对应版本、
`InstallerSha256` 是否等于本地安装包的实际哈希，以及静默开关与 ARP 条目。
它**不能**代替 `winget validate`：前者只防本仓库清单与安装包脱节，后者才按
winget 官方 schema 做权威校验。

换版本时不要手改目录里的 YAML 后就地提交；先改 `package.json` 版本、重新打包，
再运行脚本生成，保证 URL、哈希、版本三者同步。

## 5. 本地验证

需要 Windows 10/11 的 App Installer（`winget`，建议 1.6 及以上）。验证只读取本地
清单并下载 Release 资源，**不需要**安装 wingetcreate。

```powershell
# 1. 结构校验（权威）
winget validate --manifest manifests\winget\m\Moon-AndBack\WritersForge\1.1.0

# 2. 查看清单解析结果
winget show --manifest manifests\winget\m\Moon-AndBack\WritersForge\1.1.0

# 3. 按本地清单安装（交互）
winget install --manifest manifests\winget\m\Moon-AndBack\WritersForge\1.1.0

# 4. 静默安装（模拟 winget 实际调用）
winget install --manifest manifests\winget\m\Moon-AndBack\WritersForge\1.1.0 --silent
```

行为说明：

- `--manifest` 接受版本目录或单个 YAML；传目录最接近真实消费方式。
- 本地清单安装会从 `InstallerUrl` 下载安装包，**不是**用 `dist/` 里的文件，
  因此必须先把安装包上传到对应 GitHub Release，否则验证会 404。
- 安装前 winget 会显示包信息并请求确认；未签名 / 未知发布者提示由 Windows 安装器
  或 SmartScreen 给出。
- 安装后用 `winget list --id Moon-AndBack.WritersForge` 检查是否被跟踪；
  本地清单安装有时不写入 winget 来源记录，此时到「设置 → 应用」卸载，
  或直接运行安装目录下的 `Uninstall Writer's Forge.exe`（路径含空格需加引号）。
- 卸载重装、覆盖升级各验证一次，确认 ARP 名称、发布者、版本与清单一致。

## 6. 提交到 winget-pkgs

前置条件：GitHub 账号、fork 的 `microsoft/winget-pkgs`、可公开访问的 Release
资源。首次提交建议用 `wingetcreate`（独立工具，**不**加入本项目依赖）：

```powershell
# 首次：从安装包 URL 生成初稿，交互确认 Publisher / PackageName / License 等
wingetcreate new https://github.com/Moon-AndBack/writers-forge/releases/download/v1.1.0/writers-forge-1.1.0-setup.exe

# 后续版本：更新已有包并直接提交 PR（示例为 1.2.0）
wingetcreate update Moon-AndBack.WritersForge `
  --version 1.2.0 `
  --urls https://github.com/Moon-AndBack/writers-forge/releases/download/v1.2.0/writers-forge-1.2.0-setup.exe `
  --submit
```

注意：

- `wingetcreate update` 要求该 `PackageIdentifier` **已在 winget-pkgs 中存在**；
  首次发布必须先走 `new` 或手工 PR。
- `wingetcreate` 会自行下载安装包并计算哈希，可能与本地清单产生字段差异。
  以本仓库 `manifests/` 的取值为准，提交前逐字段比对（尤其 `Scope`、
  `InstallerType`、`InstallerSwitches`、`AppsAndFeaturesEntries`）；
  差异较大时手工把 4 个 YAML 复制到 fork 的对应目录再开 PR。
- 一个 PR 只加一个版本；PR 标题用
  `New package: Moon-AndBack.WritersForge version 1.1.0`（新包）或
  `Update: Moon-AndBack.WritersForge to 1.1.0`（更新）。
- winget-pkgs CI 会校验 schema、URL 可访问性、哈希、安装器类型与 ARP 条目；
  失败会贴在 PR 评论里，按提示修清单后追加提交。
- 不要在本项目提交 `dist/`、`.exe`、`.blockmap`；清单只引用 Release URL。

## 7. 每次发版的流程

以发布 `1.2.0` 为例：

1. `npm version 1.2.0 --no-git-tag-version`，确认 `package.json` 版本；
2. 运行 `npm run typecheck`、`npm run lint`、`npm run build`、`npm run format:check`；
3. 运行 `npm run build:win`，确认 `dist/writers-forge-1.2.0-setup.exe`、
   `latest.yml`、`*.blockmap` 均生成；
4. 运行 `npm run winget:manifest`，生成
   `manifests/winget/m/Moon-AndBack/WritersForge/1.2.0/`；
5. 运行 `node scripts/winget-manifest.mjs --check`，确认退出码为 0；
6. 建 tag `v1.2.0` 与 GitHub Release，上传安装包、`latest.yml`、`*.blockmap`；
7. 确认 Release 资源 URL 可匿名下载，且下载后的 SHA256 与第 5 步一致；
8. 运行 `winget validate --manifest ...\1.2.0`，在干净用户账户或虚拟机上做一次
   静默安装 / 升级 / 卸载；
9. 把 4 个 YAML 复制到 winget-pkgs fork 的
   `manifests/m/Moon-AndBack/WritersForge/1.2.0/`，或运行
   `wingetcreate update ... --submit`，然后开 PR；
10. PR 合并后，用 `winget install --id Moon-AndBack.WritersForge -e` 与
    `winget upgrade --id Moon-AndBack.WritersForge` 各验证一次；
11. 在本仓库提交 `manifests/` 与版本变更（不提交 `dist/`）。

在 Release 资源上传**之前**生成的清单，其 URL 一定 404；顺序不能颠倒。
重新打包会改变 SHA256，必须重新运行脚本，不能沿用旧值。

## 8. 哈希、静默安装与自动更新

### 8.1 哈希

- `InstallerSha256` 是安装包**字节级**哈希；重新构建、替换图标、改版本号都会变化。
- 本地用 `Get-FileHash dist\writers-forge-1.2.0-setup.exe -Algorithm SHA256` 交叉核对，
  脚本输出的哈希应完全一致（大小写不敏感，本项目统一大写）。
- `.blockmap` 只服务 electron-updater 的差量下载，winget **不使用**；清单里不出现。
- 哈希只证明下载内容与清单一致，不证明发布者身份；它不能替代代码签名。

### 8.2 静默安装

- NSIS 安装器（`InstallerType: nullsoft`）静默参数为 `/S`，winget 通过
  `InstallerSwitches.Silent` / `SilentWithProgress` 传入；两个值都写 `/S`。
- 当前 `nsis` 配置为 `oneClick: false`、`perMachine: false`、
  `allowToChangeInstallationDirectory: true`。静默安装不会弹目录选择，直接装到
  当前用户目录；这是辅助式安装器，但 `/S` 仍可无人值守。
- `createDesktopShortcut: always`，静默安装也会创建桌面快捷方式；企业分发若不需要，
  需另评估安装器配置，不要只改清单。
- 不要声明 `Scope: machine`：该安装器不请求管理员权限，声明机器级会导致安装失败
  或 winget 判定不一致。
- 升级依赖 NSIS 的 `appId` / 卸载信息。若未来修改 `appId`、产品名或发布者，
  必须同步清单的 `AppsAndFeaturesEntries`，否则 winget 会装出第二份应用。

### 8.3 与内置自动更新的关系

应用自带 electron-updater，会在应用内检查并安装新版本；winget 是另一条独立通道。
两者都指向同一个 GitHub Release，并以安装后的 ARP 版本为准：应用内升级会直接替换
文件并更新 ARP，winget 随后通常只会看到同一版本。当前接受这种通道重叠（来源、日志
与回滚口径不同）：发版时保证 `latest.yml` 与 winget 清单指向同一版本、同一安装包即可。
若后续要统一，需产品层面决定停用其中一条通道，不能只改文档。

## 9. 未签名提示

当前 Windows 安装包**未做代码签名**，`latest.yml` 也不含签名文件：

- Windows SmartScreen 可能提示「Windows 已保护你的电脑」，用户需点「更多信息 →
  仍要运行」；winget 安装时也可能显示「未知发布者」。
- 企业环境可能通过 SmartScreen / AppLocker 策略直接阻止，winget 无法绕过。
- `InstallerSha256` 只能防篡改与下载损坏；如果 GitHub 账号或 Release 被替换，
  攻击者可以同时替换安装包与哈希。发布安全边界仍是 GitHub 账号与 2FA。
- 获得代码签名证书后，应在 `electron-builder.yml` 增加签名配置、重新发版并更新
  清单哈希；不要在文档或商店描述里声称「已验证发布者」。

## 10. `PackageIdentifier` 不可变

`Moon-AndBack.WritersForge` 一旦被 winget-pkgs 合并，就成为该包的永久标识：

- 不能改名、不能改发布者段大小写；重命名会被视为新包，旧包的所有升级链断裂，
  用户会看到重复条目，需要走弃用 / 替换流程。
- 目录与文件名必须与标识原样对应：`manifests/m/Moon-AndBack/WritersForge/`，
  发布者段保留连字符（`Moon-AndBack`，不是 `MoonAndBack`），首字母目录为 `m`；
  文件名同样以 `Moon-AndBack.WritersForge` 开头，不做任何标点改写。
- 默认语言 `en-US` 也保持稳定；新增 `zh-CN` 等 locale 不影响标识，但不要删除
  已被引用的默认语言文件。
- 版本目录按 `PackageVersion` 递增，不覆盖已合并的旧版本目录。
- 若未来 GitHub 组织改名，优先保留原标识与发布者字段，除非确认要走新包 + 弃用流程。

## 11. 提交前检查清单

- [ ] `package.json` 版本、Git tag、Release 文件名、清单版本四者一致；
- [ ] Release 安装包 URL 可匿名下载，大小与本地一致；
- [ ] `node scripts/winget-manifest.mjs --check` 退出码 0；
- [ ] `winget validate --manifest <版本目录>` 无错误；
- [ ] 干净账户静默安装成功，ARP 的 DisplayName / Publisher / DisplayVersion 匹配；
- [ ] 覆盖升级与卸载正常；
- [ ] 四个文件的 `ManifestVersion` 同为 `1.6.0`；
- [ ] 未把 `dist/`、`.exe`、`.blockmap` 加入提交；
- [ ] PR 只包含目标版本目录，标题与版本正确。

## 12. 参考

- winget 清单规范：<https://github.com/microsoft/winget-pkgs/tree/master/doc>
- 提交仓库：<https://github.com/microsoft/winget-pkgs>
- `wingetcreate`：<https://github.com/microsoft/winget-create>
- 安装器类型与开关：<https://learn.microsoft.com/windows/package-manager/>
- 本仓库应用内更新与发布清单：[`updates.md`](./updates.md)
