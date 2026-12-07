import { useEffect, useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import { knowledge } from '../content/knowledge'
import { loadSearchIndex, type SearchIndexEntry } from '../lib/searchIndex'
import { useLearningState } from '../lib/learningState'
import { SITE_VERSION, TOPIC_VIEWS, type TopicView } from '../types/knowledge'
import type { MasteryState } from '../types/learningState'
import Workbench, { type WorkbenchSelection } from './Workbench'
import { TopicPage } from './topic/TopicPage'
import { SearchPanel } from './search/SearchPanel'
import { MODE_LABELS, manualTopicViews, resolveTopicEntryView, type ModeId } from './taskLens'

const mdxModules = import.meta.glob<{ default: ComponentType }>('../content/**/*.mdx', { eager: true })

function resolveViewContent(views: Readonly<Record<TopicView, string>>): Partial<Record<TopicView, ComponentType>> {
  const resolved: Partial<Record<TopicView, ComponentType>> = {}
  for (const [view, path] of Object.entries(views) as [TopicView, string][]) {
    const module = mdxModules[`../content/${path}`]
    if (module) resolved[view] = module.default
  }
  return resolved
}

interface Route {
  readonly page: 'workbench' | 'topic'
  readonly topicId?: string
  readonly view?: TopicView | 'terminal'
  readonly nodeId?: string
  readonly domainId?: string
  readonly workflowId?: string
  readonly mode?: ModeId
  readonly from?: string
}

function parseRoute(hash: string): Route {
  const [pathPart, queryPart = ''] = hash.replace(/^#\/?/, '').split('?')
  const segments = pathPart.split('/').filter(Boolean)
  const params = new URLSearchParams(queryPart)
  const modeParam = params.get('mode')
  const mode = modeParam && modeParam in MODE_LABELS ? (modeParam as ModeId) : undefined
  const from = params.get('from') ?? undefined
  if (segments[0] === 'topic' && segments[1]) {
    const view = segments[2]
    const viewId = view && (view in TOPIC_VIEWS || view === 'terminal') ? (view as TopicView | 'terminal') : undefined
    return { page: 'topic', topicId: segments[1], view: viewId, mode, from }
  }
  if (segments[0] === 'node' && segments[1]) return { page: 'workbench', nodeId: segments[1], mode }
  if (segments[0] === 'domain' && segments[1]) return { page: 'workbench', domainId: segments[1], mode }
  if (segments[0] === 'workflow' && segments[1]) return { page: 'workbench', workflowId: segments[1], mode }
  return { page: 'workbench', mode }
}

function buildHash(route: Route): string {
  const params = new URLSearchParams()
  if (route.mode && route.mode !== 'learn') params.set('mode', route.mode)
  if (route.page === 'topic' && route.from) params.set('from', route.from)
  const query = params.toString()
  const suffix = query ? `?${query}` : ''
  if (route.page === 'topic' && route.topicId) {
    const view = route.view && route.view !== 'mechanism' ? `/${route.view}` : ''
    return `#topic/${route.topicId}${view}${suffix}`
  }
  if (route.nodeId) return `#node/${route.nodeId}${suffix}`
  if (route.domainId) return `#domain/${route.domainId}${suffix}`
  if (route.workflowId) return `#workflow/${route.workflowId}${suffix}`
  return `#workbench${suffix}`
}

export default function App() {
  const { state, updateState, importText, exportText, persistenceError } = useLearningState()
  const [hash, setHash] = useState(() => window.location.hash)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchIndex, setSearchIndex] = useState<readonly SearchIndexEntry[]>([])
  const [importMessage, setImportMessage] = useState('')
  const route = useMemo(() => parseRoute(hash), [hash])
  const mode = route.mode ?? 'learn'
  const topic = knowledge.topics.find(item => item.id === route.topicId)
  const topicNodes = useMemo(() => (topic ? knowledge.nodes.filter(node => node.topicId === topic.id) : []), [topic])
  const viewContent = useMemo(() => (topic ? resolveViewContent(topic.views) : {}), [topic])

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    let active = true
    void loadSearchIndex().then(index => { if (active) setSearchIndex(index) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(open => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const navigate = (next: Route) => { window.location.hash = buildHash(next) }

  const onMasteryChange = (nodeId: string, mastery: MasteryState) =>
    updateState(previous => ({ ...previous, mastery: { ...previous.mastery, [nodeId]: mastery } }))

  const onSelectionChange = (selection: WorkbenchSelection) =>
    navigate({ page: 'workbench', nodeId: selection.nodeId || undefined, workflowId: selection.workflowId || undefined, mode: selection.mode })

  const exportState = () => {
    const blob = new Blob([exportText()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'ooops-learning-state.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const importState = async (file?: File) => {
    if (!file) return
    try {
      importText(await file.text())
      setImportMessage('学习状态已导入')
    } catch {
      setImportMessage('文件格式或版本不符合要求')
    }
  }

  const entryNode = route.from ? knowledge.nodes.find(node => node.id === route.from) : undefined
  const entryView = resolveTopicEntryView(entryNode, mode)

  const topicHref = (topicId: string) => buildHash({
    page: 'topic',
    topicId,
    view: route.page === 'topic' && route.topicId === topicId ? route.view : manualTopicViews.get(topicId),
    from: route.page === 'topic' && route.topicId === topicId ? route.from : route.nodeId,
    mode: route.mode,
  })

  const onViewChange = (view: TopicView | 'terminal') => {
    if (topic) manualTopicViews.set(topic.id, view)
    navigate({ page: 'topic', topicId: topic?.id, view, mode: route.mode, from: route.from })
  }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#workbench" aria-label="OOOPS 工作台">OOOPS<span>·</span></a>
      <a className={route.page === 'workbench' ? 'top-link active' : 'top-link'} href={buildHash({ page: 'workbench', mode: route.mode })}>工作台</a>
      <a className={route.page === 'topic' ? 'top-link active' : 'top-link'} href={topicHref(topic?.id ?? knowledge.topics[0]?.id ?? '')}>专题</a>
      <span className="top-spacer" />
      <div className="mode-switcher" aria-label="视图模式">
        {(Object.keys(MODE_LABELS) as ModeId[]).map(id => <button key={id} className={mode === id ? 'mode-button selected' : 'mode-button'} aria-pressed={mode === id} onClick={() => navigate({ ...route, mode: id })}>{MODE_LABELS[id]}</button>)}
      </div>
      <button className="icon-button search-button" onClick={() => setSearchOpen(true)} aria-label="搜索"><span>⌕</span><kbd>⌘ K</kbd></button>
      <label className="theme-switch" title="切换主题"><input type="checkbox" checked={state.theme === 'light'} onChange={event => updateState(previous => ({ ...previous, theme: event.target.checked ? 'light' : 'dark' }))} /><span className="theme-track"><span /></span><span>{state.theme === 'dark' ? '深色' : '浅色'}</span></label>
      <label className="button-quiet import-button">导入<input aria-label="导入学习状态" type="file" accept="application/json,.json" onChange={event => void importState(event.target.files?.[0])} /></label>
      <button className="button-accent" onClick={exportState}>导出状态</button>
    </header>

    {route.page === 'topic' && topic
      ? <TopicPage key={topic.id} mode={mode} entryNodeId={entryNode?.id} topic={topic} nodes={topicNodes} state={state} onStateChange={updateState} initialView={route.view ?? manualTopicViews.get(topic.id) ?? entryView} viewContent={viewContent} onViewChange={onViewChange} />
      : <Workbench mastery={state.mastery} onMasteryChange={onMasteryChange} topicId={route.topicId} nodeId={route.nodeId} workflowId={route.workflowId} mode={mode} onSelectionChange={onSelectionChange} />}

    {(importMessage || persistenceError) && <div role="status" className="import-status" onClick={() => setImportMessage('')}>{persistenceError ? '本地存储写入失败，状态可能未保存' : importMessage}</div>}

    <SearchPanel open={searchOpen} index={searchIndex} onClose={() => setSearchOpen(false)} onNavigate={href => { window.location.hash = href.startsWith('#') ? href.slice(1) : href }} />
    <footer className="page-footer"><span>OOOPS / KUBERNETES LEARNING PLATFORM · {SITE_VERSION}</span><span>LOCAL LEARNING STATE <i /> AUTOSAVED</span></footer>
  </div>
}
