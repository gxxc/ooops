import { useEffect, useMemo, useState } from 'react'
import Mechanism from '../content/pod-lifecycle/mechanism.mdx'
import Operations from '../content/pod-lifecycle/operations.mdx'
import Cka from '../content/pod-lifecycle/cka.mdx'
import { knowledge } from '../content/knowledge'
import { generateSearchIndex } from '../lib/searchIndex'
import { LEARNING_STATE_STORAGE_KEY, LEARNING_STATE_VERSION, type LearningState, type Theme } from '../types/learningState'
import { SITE_VERSION, TOPIC_VIEWS, type TopicView } from '../types/knowledge'

const emptyState: LearningState = { version: LEARNING_STATE_VERSION, mastery: {}, ckaChecklist: {}, selfCheckAnswers: {}, notes: {}, commandHistory: [], theme: 'dark' }
const views = { mechanism: Mechanism, operations: Operations, cka: Cka }

export default function App() {
  const [learningState, setLearningState] = useState<LearningState>(() => {
    try {
      const saved = localStorage.getItem(LEARNING_STATE_STORAGE_KEY)
      if (!saved) return emptyState
      const parsed = JSON.parse(saved) as LearningState
      return parsed.version === LEARNING_STATE_VERSION ? parsed : emptyState
    } catch {
      return emptyState
    }
  })
  const [mode, setMode] = useState('学习模式')
  const [view, setView] = useState<TopicView>('mechanism')
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({})
  const [importMessage, setImportMessage] = useState('')
  const searchIndex = useMemo(() => generateSearchIndex(knowledge), [])
  const topic = knowledge.topics[0]
  const domain = knowledge.domains[0]
  const Content = views[view]
  const matchingEntries = searchIndex.filter(entry => `${entry.title} ${entry.subtitle} ${entry.keywords.join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0, 6)

  useEffect(() => {
    document.documentElement.dataset.theme = learningState.theme
    localStorage.setItem(LEARNING_STATE_STORAGE_KEY, JSON.stringify(learningState))
  }, [learningState])

  useEffect(() => {
    const handleKeydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(open => !open)
      }
      if (event.key === 'Escape') setSearchOpen(false)
    }
    window.addEventListener('keydown', handleKeydown)
    return () => window.removeEventListener('keydown', handleKeydown)
  }, [])

  const updateState = (update: (previous: LearningState) => LearningState) => setLearningState(previous => update(previous))
  const exportState = () => {
    const blob = new Blob([JSON.stringify(learningState, null, 2)], { type: 'application/json' })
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
      const parsed = JSON.parse(await file.text()) as LearningState
      if (parsed.version !== LEARNING_STATE_VERSION || typeof parsed.mastery !== 'object' || typeof parsed.notes !== 'object') throw new Error('Schema version mismatch')
      updateState(() => parsed)
      setImportMessage('学习状态已导入')
    } catch {
      setImportMessage('文件格式或版本不符合要求')
    }
  }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#workbench" aria-label="OOOPS 工作台">OOOPS<span>·</span></a>
      <a className="top-link active" href="#workbench">工作台</a>
      <a className="top-link" href="#topic/pod-lifecycle">专题</a>
      <span className="top-spacer" />
      <div className="mode-switcher" aria-label="学习模式">
        {['学习模式', '故障排查模式', 'CKA 冲刺模式'].map(item => <button key={item} className={mode === item ? 'mode-button selected' : 'mode-button'} aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}
      </div>
      <button className="icon-button search-button" onClick={() => setSearchOpen(true)} aria-label="搜索"><span>⌕</span><kbd>⌘ K</kbd></button>
      <label className="theme-switch" title="切换主题"><input type="checkbox" checked={learningState.theme === 'light'} onChange={event => updateState(state => ({ ...state, theme: event.target.checked ? 'light' : 'dark' }))} /><span className="theme-track"><span /></span><span>{learningState.theme === 'dark' ? '深色' : '浅色'}</span></label>
      <label className="button-quiet import-button">导入<input aria-label="导入学习状态" type="file" accept="application/json,.json" onChange={event => void importState(event.target.files?.[0])} /></label>
      <button className="button-accent" onClick={exportState}>导出状态</button>
    </header>

    <main id="workbench" className="page-content">
      <div className="eyebrow-row"><span className="eyebrow">CONTROL PLANE / KNOWLEDGE BASE</span><span className="version-chip">KUBERNETES {SITE_VERSION}</span></div>
      <section className="workbench-heading"><div><h1>工作台</h1><p>从端到端控制循环了解集群如何工作与定位。</p></div><div className="system-state"><span className="live-dot" />本地内容契约正常<span className="state-divider" />静态知识库</div></section>

      <div className="workbench-grid">
        <section className="panel domain-panel"><div className="panel-header"><div><span className="section-overline">CAPABILITY DOMAIN / 01</span><h2>{domain?.title}</h2></div><span className="icon-arrow">↗</span></div>
          <p className="domain-description">沿着对象声明、调度决策和节点执行的链路，理解工作负载从期望状态到运行状态的控制循环。</p>
          <div className="graph-canvas" aria-label="Kubernetes 控制循环关联图谱">
            <div className="graph-axis">CONTROL LOOP <span>OBJECT → NODE</span></div>
            <svg className="graph-lines" viewBox="0 0 600 194" preserveAspectRatio="none" aria-hidden="true"><path d="M208 99 H390"/><circle cx="390" cy="99" r="4"/></svg>
            {knowledge.nodes.map((node, index) => <a key={node.id} className={`graph-node node-${index + 1}`} href={`#topic/${node.topicId}`}><span className={`node-mark layer-${node.layer}`}><span>{index === 0 ? '⌘' : '◉'}</span></span><span><strong>{node.title}</strong><small>{index === 0 ? 'CONTROL PLANE' : 'NODE AGENT'}</small></span><span className="node-pin" /></a>)}
            <span className="graph-edge-label">WATCH / RECONCILE</span><span className="canvas-stamp">FIXED LAYOUT <i>·</i> NAMESPACE DEFAULT</span>
          </div>
          <div className="domain-footer"><span>{knowledge.nodes.length} GRAPH NODES</span><span>{knowledge.edges.length} RELATIONS</span><span>UPDATED FOR {SITE_VERSION.toUpperCase()}</span></div>
        </section>

        <aside id="topic/pod-lifecycle" className="panel topic-card"><div className="topic-card-top"><span className="section-overline">FEATURED TOPIC / 01</span><span className="topic-index">01 <span>/</span> 01</span></div><span className="topic-glyph">↗</span><div className="topic-copy"><span className="topic-domain">{domain?.title}</span><h2>{topic?.title}</h2><p>{topic?.summary}</p></div><div className="topic-card-meta"><span>三视图 · 情景自测</span><span>{topic?.selfChecks.length} 道自测</span></div><a className="topic-card-link" href="#topic-detail">阅读专题 <span>→</span></a></aside>

        <section className="panel matrix-panel"><div className="matrix-header"><div><span className="section-overline">KNOWLEDGE MAP / 01</span><h2>能力域节点</h2></div><button className="filter-button">全部节点 <span>⌄</span></button></div>
          <div className="matrix-scroll"><table><thead><tr><th>图谱节点</th><th>层</th><th>当前专题</th><th>CKA 频次</th><th>掌握状态</th><th></th></tr></thead><tbody>{knowledge.nodes.map(node => { const mastery = learningState.mastery[node.id] ?? 'unlearned'; return <tr key={node.id}><td><span className={`table-node-mark layer-${node.layer}`} /><span className="node-title">{node.title}</span></td><td><span className="layer-pill">{node.layer === 'control-plane' ? 'CONTROL PLANE' : 'WORKER NODE'}</span></td><td><a className="matrix-topic-link" href={`#topic/${node.topicId}`}>{topic?.title}</a></td><td><span className="frequency"><i className={node.ckaFrequency} />{node.ckaFrequency === 'high' ? '高频' : '一般'}</span></td><td><select className="mastery-select" aria-label={`${node.title} 掌握状态`} value={mastery} onChange={event => updateState(state => ({ ...state, mastery: { ...state.mastery, [node.id]: event.target.value as LearningState['mastery'][string] } }))}><option value="unlearned">未学</option><option value="learning">学习中</option><option value="mastered">已掌握</option></select></td><td><a className="row-arrow" href={`#topic/${node.topicId}`}>→</a></td></tr> })}</tbody></table></div>
        </section>

        <section id="topic-detail" className="panel reading-panel"><div className="reading-header"><div><span className="section-overline">TOPIC / {SITE_VERSION.toUpperCase()} SOURCE</span><h2>{topic?.title}</h2></div><a className="back-link" href="#workbench">← 返回工作台</a></div><div className="view-tabs" role="tablist">{(Object.keys(TOPIC_VIEWS) as TopicView[]).map(key => <button role="tab" aria-selected={view === key} key={key} onClick={() => setView(key)}>{TOPIC_VIEWS[key]}</button>)}<span className="source-anchor">ANCHOR VERSION <strong>{SITE_VERSION}</strong></span></div><div className="reading-copy"><div className="mdx-copy"><Content /></div><aside className="reading-aside"><span className="section-overline">UPSTREAM REFERENCE</span><p>{topic?.truthSources[0]?.path}</p><span className="source-tag">OFFICIAL ENGLISH SOURCE <b>{SITE_VERSION}</b></span></aside></div>
          <div className="self-check"><div className="self-check-heading"><span className="section-overline">KNOWLEDGE CHECK / SELF-ASSESSMENT</span><span>{topic?.selfChecks.filter(Boolean).length} SCENARIOS</span></div>{topic?.selfChecks.filter((check): check is NonNullable<typeof check> => Boolean(check)).map((check, index) => { const selected = selectedAnswers[check.id]; return <fieldset className="question-card" key={check.id}><legend><span>{String(index + 1).padStart(2, '0')}</span>{check.prompt}</legend><div className="answer-options">{check.options.map(option => <label key={option.id} className={selected === option.id ? 'answer-option selected' : 'answer-option'}><input type="radio" name={check.id} checked={selected === option.id} onChange={() => setSelectedAnswers(previous => ({ ...previous, [check.id]: option.id }))} />{option.text}</label>)}</div>{selected && <p className={selected === check.answerId ? 'answer-feedback correct' : 'answer-feedback'}>{selected === check.answerId ? '判断正确。' : '再检查一次链路阶段。'}{check.explanation}</p>}</fieldset> })}</div>
          <div className="personal-note"><label htmlFor="personal-note">PERSONAL NOTE</label><textarea id="personal-note" placeholder="为这个专题记下自己的观察。" value={learningState.notes['pod-lifecycle'] ?? ''} onChange={event => updateState(state => ({ ...state, notes: { ...state.notes, 'pod-lifecycle': event.target.value } }))} /></div>
        </section>
      </div>
      <footer className="page-footer"><span>OOOPS / KUBERNETES LEARNING PLATFORM</span><span>LOCAL LEARNING STATE <i /> AUTOSAVED</span></footer>
      {importMessage && <div role="status" className="import-status" onClick={() => setImportMessage('')}>{importMessage}</div>}
    </main>

    {searchOpen && <div className="search-backdrop" role="presentation" onClick={() => setSearchOpen(false)}><section role="dialog" aria-modal="true" aria-label="知识库搜索" className="search-dialog" onClick={event => event.stopPropagation()}><div className="search-field"><span>⌕</span><input autoFocus aria-label="搜索能力域、图谱节点、专题、命令和故障症状" placeholder="搜索节点、命令、专题或故障症状…" value={query} onChange={event => setQuery(event.target.value)} /><kbd>ESC</kbd></div><div className="search-results">{matchingEntries.map(entry => <a key={entry.id} href={entry.href} onClick={() => setSearchOpen(false)}><span className="search-entry-kind">{entry.kind}</span><span><strong>{entry.title}</strong><small>{entry.subtitle}</small></span><span className="search-shortcut">↵</span></a>)}{matchingEntries.length === 0 && <p>没有找到匹配的知识条目。</p>}</div><div className="search-footer">KNOWLEDGE BASE SEARCH <span>按 Enter 打开所选条目</span></div></section></div>}
  </div>
}
