import { useCallback, useSyncExternalStore } from 'react'
import type { Editor } from '@tiptap/core'

/** 订阅编辑器 create / update，返回当前是否可编辑。 */
export function useProofreadEditorEditable(editor: Editor | null): boolean {
  const subscribeEditor = useCallback(
    (onChange: () => void): (() => void) => {
      if (editor === null) return () => undefined
      editor.on('create', onChange)
      editor.on('update', onChange)
      return () => {
        editor.off('create', onChange)
        editor.off('update', onChange)
      }
    },
    [editor]
  )
  const getEditorEditable = useCallback((): boolean => editor?.isEditable ?? false, [editor])
  return useSyncExternalStore(subscribeEditor, getEditorEditable, () => false)
}
