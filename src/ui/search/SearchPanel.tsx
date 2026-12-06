import { useEffect, useRef, useState } from 'react'
import { searchKnowledge, type SearchIndexEntry } from '../../lib/searchIndex'

export interface SearchPanelProps {
  readonly open: boolean
  readonly index: readonly SearchIndexEntry[]
  readonly onClose: () => void
  readonly onNavigate: (href: string) => void
}

export function SearchPanel({ open, index, onClose, onNavigate }: SearchPanelProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const matches = searchKnowledge(index, query).slice(0, 8)

  useEffect(() => {
    if (open) {
      setQuery('')
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  if (!open) return null
  return <div className="search-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><section className="search-dialog" role="dialog" aria-modal="true" aria-label="知识库搜索"><div className="search-field"><span>⌕</span><input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索能力域、图谱节点、专题、命令或故障症状" /></div><div className="search-results">{matches.length === 0 ? <p>没有匹配的知识入口</p> : matches.map(entry => <button key={entry.id} onClick={() => { onNavigate(entry.href); onClose() }}><span className="search-entry-kind">{entry.subtitle}</span><span><strong>{entry.title}</strong><small>{entry.kind} · {entry.href}</small></span></button>)}</div><footer className="search-footer"><span>↑↓ 选择 · Enter 打开 · Esc 关闭</span><kbd>Ctrl / ⌘ K</kbd></footer></section></div>
}
