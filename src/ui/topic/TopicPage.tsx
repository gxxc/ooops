import { useState } from 'react'
import type { ComponentType } from 'react'
import { gradeSelfCheck } from '../../lib/selfCheck'
import { SITE_VERSION, TOPIC_VIEWS, type GraphNode, type Topic, type TopicView } from '../../types/knowledge'
import type { LearningState, MasteryState } from '../../types/learningState'
import { SimulatorPanel } from '../simulator/SimulatorPanel'

export interface TopicPageProps {
  readonly topic: Topic
  readonly nodes: readonly GraphNode[]
  readonly state: LearningState
  readonly onStateChange: (update: (state: LearningState) => LearningState) => void
  readonly initialView?: TopicView | 'terminal'
  readonly viewContent?: Partial<Record<TopicView, ComponentType>>
  readonly onViewChange?: (view: TopicView | 'terminal') => void
}

const masteryLabels: Record<MasteryState, string> = { unlearned: '未学', learning: '学习中', mastered: '已掌握' }
const viewOrder: Array<TopicView | 'terminal'> = ['mechanism', 'operations', 'cka', 'terminal']

export function TopicPage({ topic, nodes, state, onStateChange, initialView = 'mechanism', viewContent, onViewChange }: TopicPageProps) {
  const [view, setView] = useState<TopicView | 'terminal'>(initialView)
  const [copied, setCopied] = useState('')
  const [terminalInput, setTerminalInput] = useState('')
  const [terminalOutput, setTerminalOutput] = useState<string[]>(['专题终端已启动，当前为客户端模拟应答。'])
  const topicNodes = nodes.filter(node => node.topicId === topic.id)
  const mastery = topicNodes[0] ? state.mastery[topicNodes[0].id] ?? 'unlearned' : 'unlearned'
  const Content = view !== 'terminal' ? viewContent?.[view] : undefined
  const note = state.notes[topic.id] ?? ''
  const setCurrentView = (nextView: TopicView | 'terminal') => {
    setView(nextView)
    onViewChange?.(nextView)
  }
  const copy = async (text: string) => {
    await navigator.clipboard?.writeText(text)
    setCopied(text)
    window.setTimeout(() => setCopied(current => current === text ? '' : current), 1300)
  }
  const updateNote = (value: string) => onStateChange(previous => ({ ...previous, notes: { ...previous.notes, [topic.id]: value } }))
  const updateMastery = (value: MasteryState) => onStateChange(previous => ({ ...previous, mastery: Object.fromEntries(topicNodes.map(node => [node.id, value])) }))
  const updateAnswer = (checkId: string, answerId: string) => onStateChange(previous => ({ ...previous, selfCheckAnswers: { ...previous.selfCheckAnswers, [topic.id]: { ...(previous.selfCheckAnswers[topic.id] ?? {}), [checkId]: answerId } } }))
  const updateChecklist = (itemId: string, checked: boolean) => onStateChange(previous => ({ ...previous, ckaChecklist: { ...previous.ckaChecklist, [topic.id]: { ...(previous.ckaChecklist[topic.id] ?? {}), [itemId]: checked } } }))
  const runCommand = () => {
    const command = terminalInput.trim()
    if (!command) return
    const response = command.startsWith('kubectl') ? '模拟应答：未连接真实集群，命令未发送。' : '模拟应答：仅支持 kubectl 命令预览。'
    setTerminalOutput(previous => [...previous, `$ ${command}`, response])
    onStateChange(previous => ({ ...previous, commandHistory: [...previous.commandHistory, { topicId: topic.id, command, timestamp: new Date().toISOString() }] }))
    setTerminalInput('')
  }

  return <section className="topic-page" aria-label={`专题：${topic.title}`}>
    <header className="topic-page-header">
      <div><span className="section-overline">专题 / {SITE_VERSION}</span><h1>{topic.title}</h1><p>{topic.summary}</p></div>
      <label className="topic-mastery">掌握状态<select value={mastery} onChange={event => updateMastery(event.target.value as MasteryState)}>{Object.entries(masteryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </header>
    <nav className="topic-tabs" aria-label="三视图与专题终端">{viewOrder.map(item => <button key={item} className={view === item ? 'active' : ''} onClick={() => setCurrentView(item)}>{item === 'terminal' ? '专题终端' : TOPIC_VIEWS[item]}</button>)}</nav>
    {view === 'terminal' ? <div className="topic-terminal">
      <div className="terminal-console"><div className="terminal-banner">模拟环境 · <strong>未连接真实集群</strong></div><div className="terminal-lines" aria-live="polite">{terminalOutput.map((line, index) => <div key={`${line}-${index}`} className={line.startsWith('$') ? 'terminal-command' : ''}>{line}</div>)}</div><form className="terminal-prompt" onSubmit={event => { event.preventDefault(); runCommand() }}><span>$</span><input value={terminalInput} onChange={event => setTerminalInput(event.target.value)} placeholder="输入 kubectl 命令" aria-label="专题终端命令" /></form></div>
      <aside className="terminal-side"><h2>题目与速查卡</h2><p>先确认 Pod 是否已分配节点，再根据事件判断停在哪一段。</p>{(topic.commands ?? []).map(command => <button className="copy-command" key={command.command} onClick={() => void copy(command.command)}><span>{command.label}</span><code>{command.command}</code><small>{copied === command.command ? '已复制' : '复制'}</small></button>)}</aside>
    </div> : <div className="topic-layout"><article className="topic-article">
      {topic.versionDeltas?.map(delta => <div className="version-delta" key={`${delta.from}-${delta.to}`}><strong>版本差异标牌 · {delta.from} → {delta.to}</strong><span>{delta.summary}</span></div>)}
      <div className="truth-source"><strong>锚定版本 N = {SITE_VERSION}</strong><span>英文事实源</span>{topic.truthSources.map(source => <code key={`${source.version}-${source.path}`}>{source.version} / {source.path}{source.anchor ? `#${source.anchor}` : ''}</code>)}</div>
      <div id="topic-content">{Content ? <Content /> : <p>{topic.summary}</p>}</div>
      {topic.simulator && <SimulatorPanel defaultMode={topic.simulator} />}
      {view === 'cka' && <section id="topic-checklist" className="topic-checklist"><h2>CKA 实操清单</h2>{(topic.ckaChecklist ?? []).map(item => <label key={item.id}><input type="checkbox" checked={Boolean(state.ckaChecklist[topic.id]?.[item.id])} onChange={event => updateChecklist(item.id, event.target.checked)} />{item.label}</label>)}</section>}
      <section id="topic-checks" className="topic-self-checks"><h2>情景微自测</h2>{topic.selfChecks.filter((check): check is NonNullable<typeof check> => Boolean(check)).map(check => { const answer = state.selfCheckAnswers[topic.id]?.[check.id]; const result = gradeSelfCheck(check, answer); return <fieldset key={check.id}><legend>{check.prompt}</legend>{check.options.map(option => <label key={option.id}><input type="radio" name={`${topic.id}-${check.id}`} checked={answer === option.id} onChange={() => updateAnswer(check.id, option.id)} />{option.text}</label>)}{result && <p className={result.correct ? 'answer-correct' : 'answer-wrong'}>{result.correct ? '正确' : `再想想。正确答案：${result.correctOption}`} · {result.explanation}</p>}</fieldset> })}</section>
      {(topic.commands ?? []).map(command => <button className="copy-command article-command" key={command.command} onClick={() => void copy(command.command)}><span>{command.label}</span><code>{command.command}</code><small>{copied === command.command ? '已复制' : '复制'}</small></button>)}
    </article><aside className="topic-aside"><h2>本视图目录</h2><a href="#topic-content">专题内容</a>{view === 'cka' && <a href="#topic-checklist">CKA 实操清单</a>}<a href="#topic-checks">情景微自测</a><label>个人笔记<textarea value={note} onChange={event => updateNote(event.target.value)} placeholder="记录自己的判断路径" /></label></aside></div>}
  </section>
}
