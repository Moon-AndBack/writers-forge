/**
 * preload 类型域 · **窗口全局 `Api`**（渲染层经 `window.api` 取类型的**唯一入口**）。
 *
 * 属 `src/preload/types/` 按域拆分产物（`index.d.ts` 原 611 行，超 §3 的 500 行上限）。
 *
 * 🔴 **硬闸门**：`declare global { interface Window { api: Api } }` 是渲染层取 preload 类型
 * 的**唯一通道**。本文件被 `index.d.ts` 以 `import type { Api }` 引用并由其转发到全局——
 * **切错此处会导致整层渲染类型失联**，任何调整都须以 `npm run typecheck:web` 通过为准。
 *
 * 本文件**只组装通道签名**（各域签名拆在 `./api*.d.ts`，入参 / 出参类型仍由各域经
 * `import type` 从 `./database` / `./outline` / `./entities` / `./plot` 取用），与
 * `index.ts` 的 `api` 对象**逐一对应**：该对象以 `satisfies Api` 声明，任一通道签名漂移
 * 都会在 `npm run typecheck` 报错。
 */

import type { CoreApi } from './apiCore'
import type { BooksApi } from './apiBooks'
import type { ChaptersApi } from './apiChapters'
import type { EntitiesApi } from './apiEntities'
import type { WorldApi } from './apiWorld'
import type { OutlineContentApi } from './apiOutline'
import type { StoryApi } from './apiStory'
import type { IntegrationsApi } from './apiIntegrations'
import type { WindowChannelsApi } from './apiWindow'

/**
 * preload 暴露给渲染层的全部 IPC 通道（`contextBridge.exposeInMainWorld('api', …)`）。
 * `index.ts` 的 `api` 对象以 `satisfies Api` 声明，签名漂移在编译期暴露。
 *
 * 各域签名自本文件按域拆至 `api*.d.ts`（§3 单文件 ≤500 行），此处组合为单一入口。
 */
export interface Api
  extends
    CoreApi,
    BooksApi,
    ChaptersApi,
    EntitiesApi,
    WorldApi,
    OutlineContentApi,
    StoryApi,
    IntegrationsApi,
    WindowChannelsApi {}
