import { ipcRenderer } from 'electron'
import type { CategoryRow } from '../../main/database/categories'
import type { Api } from '../types/window'

/**
 * preload · 分类域通道（`categories:*`）。
 *
 * 自 `index.ts` 拆出（§3 单文件 ≤500 行）。签名真源为 `types/window.d.ts` 的
 * `Api['categories']`，此处以 `satisfies` 结构校验。
 */
export const categoriesApi = {
  /** 读全树（含旧版自定义分类）；渲染层自行按 `parentId` 组装层级 */
  list: (): Promise<CategoryRow[]> => ipcRenderer.invoke('categories:list')
} satisfies Api['categories']
