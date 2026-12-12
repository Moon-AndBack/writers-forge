#!/usr/bin/env node
/**
 * 生成 / 校验 Writer's Forge 的 winget 多文件清单。
 *
 * 用法：
 *   node scripts/winget-manifest.mjs           生成（覆盖）当前 package.json 版本的清单
 *   node scripts/winget-manifest.mjs --check   只校验，不写盘；不一致时退出码 1
 *   node scripts/winget-manifest.mjs --help    查看帮助
 *
 * 零第三方依赖；清单输出到 manifests/winget/m/Moon-AndBack/WritersForge/<version>/。
 * 目录路径段与文件名均按 PackageIdentifier 原样推导（保留连字符，不做去标点）。
 */
import { createHash } from 'node:crypto'
import { readdir, readFile, stat, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const PACKAGE_IDENTIFIER = 'Moon-AndBack.WritersForge'
const MANIFEST_VERSION = '1.6.0'
const [PUBLISHER, PACKAGE_NAME, ...IDENTIFIER_TAIL] = PACKAGE_IDENTIFIER.split('.')
if (!PUBLISHER || !PACKAGE_NAME || IDENTIFIER_TAIL.length > 0) {
  throw new Error(`PackageIdentifier 必须形如 <Publisher>.<PackageName>：${PACKAGE_IDENTIFIER}`)
}

const FILES = {
  version: `${PACKAGE_IDENTIFIER}.yaml`,
  installer: `${PACKAGE_IDENTIFIER}.installer.yaml`,
  enUs: `${PACKAGE_IDENTIFIER}.locale.en-US.yaml`,
  zhCn: `${PACKAGE_IDENTIFIER}.locale.zh-CN.yaml`
}

const PRODUCT_NAME = "Writer's Forge"
const REPO_URL = 'https://github.com/Moon-AndBack/writers-forge'
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`
const PUBLISHER_URL = 'https://github.com/Moon-AndBack'
const SUPPORT_URL = `${REPO_URL}/issues`

/** YAML 双引号标量：反斜杠与双引号转义；撇号无需处理。 */
const q = (value) => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

const header = (type) =>
  `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${MANIFEST_VERSION}.schema.json`

/** winget-pkgs 路径段：首字母小写 / 发布者 / 包名 / 版本；发布者原样保留连字符。 */
function manifestPathSegments(version) {
  return [PUBLISHER[0].toLowerCase(), PUBLISHER, PACKAGE_NAME, version]
}

function manifestDir(version) {
  return path.join(ROOT, 'manifests', 'winget', ...manifestPathSegments(version))
}

function installerFile(version) {
  return path.join(ROOT, 'dist', `writers-forge-${version}-setup.exe`)
}

function installerUrl(version) {
  return `${REPO_URL}/releases/download/v${version}/writers-forge-${version}-setup.exe`
}

function releaseNotesUrl(version) {
  return `${REPO_URL}/releases/tag/v${version}`
}

function buildVersionManifest(version) {
  return `${header('version')}
PackageIdentifier: ${PACKAGE_IDENTIFIER}
PackageVersion: ${version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${MANIFEST_VERSION}
`
}

function buildInstallerManifest(version, sha256) {
  return `${header('installer')}
PackageIdentifier: ${PACKAGE_IDENTIFIER}
PackageVersion: ${version}
InstallerType: nullsoft
Scope: user
InstallModes:
  - interactive
  - silent
  - silentWithProgress
UpgradeBehavior: install
Installers:
  - Architecture: x64
    InstallerUrl: ${installerUrl(version)}
    InstallerSha256: ${sha256}
    InstallerSwitches:
      Silent: /S
      SilentWithProgress: /S
    AppsAndFeaturesEntries:
      - DisplayName: ${q(PRODUCT_NAME)}
        Publisher: ${PUBLISHER}
        DisplayVersion: ${version}
ManifestType: installer
ManifestVersion: ${MANIFEST_VERSION}
`
}

function buildEnUsLocale(version) {
  return `${header('defaultLocale')}
PackageIdentifier: ${PACKAGE_IDENTIFIER}
PackageVersion: ${version}
PackageLocale: en-US
Publisher: ${PUBLISHER}
PublisherUrl: ${PUBLISHER_URL}
PublisherSupportUrl: ${SUPPORT_URL}
Author: ${PUBLISHER}
PackageName: ${q(PRODUCT_NAME)}
PackageUrl: ${REPO_URL}
License: MIT
LicenseUrl: ${LICENSE_URL}
Copyright: Copyright (c) ${PUBLISHER}
ShortDescription: Offline-first desktop writing app for long-form fiction, with chapters, outline, worldbuilding and AI proofreading.
Description: |
  Writer's Forge is a desktop writing application for long-form fiction. It combines
  chapter-based manuscript editing, outline planning, a worldbuilding library with
  relationships, AI proofreading and local SQLite storage in a single offline-first app.

  Manuscripts, settings and worldbuilding notes are stored locally by default. Content
  leaves the device only when AI services or OneDrive backup are enabled by the user.
Tags:
  - writing
  - novel
  - worldbuilding
  - electron
ReleaseNotesUrl: ${releaseNotesUrl(version)}
ManifestType: defaultLocale
ManifestVersion: ${MANIFEST_VERSION}
`
}

function buildZhCnLocale(version) {
  return `${header('locale')}
PackageIdentifier: ${PACKAGE_IDENTIFIER}
PackageVersion: ${version}
PackageLocale: zh-CN
Publisher: ${PUBLISHER}
PublisherUrl: ${PUBLISHER_URL}
PublisherSupportUrl: ${SUPPORT_URL}
Author: ${PUBLISHER}
PackageName: ${q(PRODUCT_NAME)}
PackageUrl: ${REPO_URL}
License: MIT
LicenseUrl: ${LICENSE_URL}
Copyright: Copyright (c) ${PUBLISHER}
ShortDescription: 离线优先的长篇写作桌面应用：章节编辑、大纲、设定库与 AI 校对。
Description: |
  Writer's Forge 是一款面向长篇小说的桌面写作应用，把章节正文、大纲、设定库、
  关系图、AI 校对与本地 SQLite 存储整合在同一个离线优先的工作区中。

  书稿、设置与设定资料默认只保存在本机；仅在用户主动启用 AI 服务或 OneDrive
  备份时，相关内容才会离开设备。
Tags:
  - writing
  - novel
  - worldbuilding
  - electron
ReleaseNotesUrl: ${releaseNotesUrl(version)}
ManifestType: locale
ManifestVersion: ${MANIFEST_VERSION}
`
}

function buildManifests(version, sha256) {
  return new Map([
    [FILES.version, buildVersionManifest(version)],
    [FILES.installer, buildInstallerManifest(version, sha256)],
    [FILES.enUs, buildEnUsLocale(version)],
    [FILES.zhCn, buildZhCnLocale(version)]
  ])
}

async function readJson(file) {
  const text = await readFile(file, 'utf8')
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`无法解析 ${path.relative(ROOT, file)}：${error.message}`, { cause: error })
  }
}

async function sha256File(file) {
  const buffer = await readFile(file)
  return createHash('sha256').update(buffer).digest('hex').toUpperCase()
}

async function loadContext() {
  const pkg = await readJson(path.join(ROOT, 'package.json'))
  const version = String(pkg.version ?? '').trim()
  if (!/^\d+\.\d+\.\d+([.-][0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`package.json 的 version 不是有效版本号：${JSON.stringify(version)}`)
  }

  const installer = installerFile(version)
  let info
  try {
    info = await stat(installer)
  } catch {
    throw new Error(`找不到安装包 ${path.relative(ROOT, installer)}。请先运行 npm run build:win。`)
  }
  if (!info.isFile() || info.size === 0) {
    throw new Error(`安装包不可用：${path.relative(ROOT, installer)}`)
  }

  return {
    version,
    installer,
    installerSize: info.size,
    sha256: await sha256File(installer)
  }
}

/** 读取 `key: value` 标量（允许缩进与数组短横）；跳过块标量。格式受控，不追求通用 YAML 解析。 */
function readScalar(text, key) {
  const match = text.match(new RegExp(`^[ \\t]*(?:-[ \\t]+)?${key}:[ \\t]*(.*)$`, 'm'))
  if (!match) return undefined
  const raw = match[1].trim()
  if (!raw || raw === '|' || raw === '>') return undefined
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'")
  }
  if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
    return raw.slice(1, -1).replace(/\\"/g, '"')
  }
  return raw
}

async function checkManifests(context) {
  const { version, installer, installerSize, sha256 } = context
  const dir = manifestDir(version)
  const expected = buildManifests(version, sha256)
  const errors = []
  const notes = []

  let entries
  try {
    entries = await readdir(dir)
  } catch {
    console.error(`[FAIL] 清单目录不存在：${path.relative(ROOT, dir)}`)
    console.error('       先运行 npm run winget:manifest 生成。')
    return 1
  }

  const actualSegments = path.relative(path.join(ROOT, 'manifests', 'winget'), dir).split(path.sep)
  const expectedSegments = manifestPathSegments(version)
  if (actualSegments.join('/') !== expectedSegments.join('/')) {
    errors.push(
      `清单目录必须与 PackageIdentifier 原样对应：${actualSegments.join('/')}（应为 ${expectedSegments.join('/')}）`
    )
  }

  const actualYaml = new Set(entries.filter((name) => name.endsWith('.yaml')))
  const expectedPrefix = `${PACKAGE_IDENTIFIER}.`
  for (const name of expected.keys()) {
    if (!actualYaml.has(name)) errors.push(`缺少清单文件 ${name}`)
  }
  for (const name of actualYaml) {
    if (!name.startsWith(expectedPrefix)) {
      errors.push(
        `清单文件名必须与 PackageIdentifier 原样对应：${name}（应形如 ${expectedPrefix}<type>.yaml）`
      )
    } else if (!expected.has(name)) {
      notes.push(`存在未预期的清单文件 ${name}`)
    }
  }

  const contents = new Map()
  for (const name of expected.keys()) {
    if (!actualYaml.has(name)) continue
    try {
      contents.set(name, await readFile(path.join(dir, name), 'utf8'))
    } catch (error) {
      errors.push(`无法读取 ${name}：${error.message}`)
    }
  }

  const requireEqual = (file, key, expectedValue) => {
    const text = contents.get(file)
    if (text === undefined) return
    const actual = readScalar(text, key)
    if (actual !== expectedValue) {
      errors.push(
        `${file} 的 ${key} 应为 ${JSON.stringify(expectedValue)}，实际为 ${JSON.stringify(actual)}`
      )
    }
  }

  const versionFile = FILES.version
  requireEqual(versionFile, 'PackageIdentifier', PACKAGE_IDENTIFIER)
  requireEqual(versionFile, 'PackageVersion', version)
  requireEqual(versionFile, 'DefaultLocale', 'en-US')
  requireEqual(versionFile, 'ManifestType', 'version')
  requireEqual(versionFile, 'ManifestVersion', MANIFEST_VERSION)

  const installerManifest = FILES.installer
  const installerText = contents.get(installerManifest)
  requireEqual(installerManifest, 'PackageIdentifier', PACKAGE_IDENTIFIER)
  requireEqual(installerManifest, 'PackageVersion', version)
  requireEqual(installerManifest, 'InstallerType', 'nullsoft')
  requireEqual(installerManifest, 'Scope', 'user')
  requireEqual(installerManifest, 'Architecture', 'x64')
  requireEqual(installerManifest, 'InstallerUrl', installerUrl(version))
  requireEqual(installerManifest, 'InstallerSha256', sha256)
  requireEqual(installerManifest, 'Silent', '/S')
  requireEqual(installerManifest, 'ManifestType', 'installer')
  requireEqual(installerManifest, 'ManifestVersion', MANIFEST_VERSION)
  if (installerText !== undefined) {
    const displayName = readScalar(installerText, 'DisplayName')
    if (displayName !== PRODUCT_NAME) {
      errors.push(
        `${installerManifest} 的 DisplayName 应为 ${JSON.stringify(PRODUCT_NAME)}，实际为 ${JSON.stringify(displayName)}`
      )
    }
    const publisher = readScalar(installerText, 'Publisher')
    if (publisher !== PUBLISHER) {
      errors.push(
        `${installerManifest} 的 Publisher 应为 ${PUBLISHER}，实际为 ${JSON.stringify(publisher)}`
      )
    }
  }

  for (const [file, locale, manifestType] of [
    [FILES.enUs, 'en-US', 'defaultLocale'],
    [FILES.zhCn, 'zh-CN', 'locale']
  ]) {
    requireEqual(file, 'PackageIdentifier', PACKAGE_IDENTIFIER)
    requireEqual(file, 'PackageVersion', version)
    requireEqual(file, 'PackageLocale', locale)
    requireEqual(file, 'ManifestType', manifestType)
    requireEqual(file, 'ManifestVersion', MANIFEST_VERSION)
    requireEqual(file, 'License', 'MIT')
  }

  console.log(`校验 ${PACKAGE_IDENTIFIER} ${version}`)
  console.log(`  安装包 : ${path.relative(ROOT, installer)} (${installerSize} B)`)
  console.log(`  SHA256 : ${sha256}`)
  console.log(`  清单   : ${path.relative(ROOT, dir)}`)

  if (notes.length > 0) {
    for (const note of notes) console.log(`[warn] ${note}`)
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(`[FAIL] ${error}`)
    console.error(`校验失败：${errors.length} 项不一致。`)
    return 1
  }

  console.log(`[ok] ${expected.size} 个清单文件齐全，目录与文件名均与标识原样对应`)
  console.log('[ok] InstallerSha256 与本地安装包一致')
  console.log('校验通过（结构 + 哈希；权威校验仍以 winget validate 为准）。')
  return 0
}

async function generateManifests(context) {
  const { version, installer, installerSize, sha256 } = context
  const dir = manifestDir(version)
  await mkdir(dir, { recursive: true })

  const manifests = buildManifests(version, sha256)
  const results = []
  for (const [name, content] of manifests) {
    const file = path.join(dir, name)
    let previous
    try {
      previous = await readFile(file, 'utf8')
    } catch {
      previous = undefined
    }
    await writeFile(file, content, 'utf8')
    const status =
      previous === undefined ? 'created' : previous === content ? 'unchanged' : 'updated'
    results.push([name, status])
  }

  console.log(`生成 ${PACKAGE_IDENTIFIER} ${version} 的 winget 清单`)
  console.log(`  安装包 : ${path.relative(ROOT, installer)} (${installerSize} B)`)
  console.log(`  SHA256 : ${sha256}`)
  console.log(`  目录   : ${path.relative(ROOT, dir)}`)
  for (const [name, status] of results) {
    console.log(`  [${status}] ${name}`)
  }
  console.log('')
  console.log('提示：本地可运行 winget validate --manifest <目录> 做权威校验；')
  console.log('      提交到 winget-pkgs 前先确认对应 GitHub Release 资源已上传。')
  return 0
}

function printHelp() {
  console.log(`用法: node scripts/winget-manifest.mjs [选项]

  （无选项）   读取 package.json version 与 dist 安装包，生成 / 覆盖 4 个 YAML 清单
  --check      只校验现有清单与安装包哈希是否一致，不写盘；不一致时退出码 1
  --help       显示本帮助

清单路径: manifests/winget/m/Moon-AndBack/WritersForge/<version>/
依赖: Node.js >= 22，零第三方依赖。`)
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    return 0
  }
  const unknown = args.filter((arg) => arg !== '--check')
  if (unknown.length > 0) {
    console.error(`未知参数：${unknown.join(' ')}`)
    printHelp()
    return 2
  }

  const context = await loadContext()
  return args.includes('--check') ? checkManifests(context) : generateManifests(context)
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error) => {
    console.error(`[FAIL] ${error.message}`)
    process.exitCode = 1
  })
