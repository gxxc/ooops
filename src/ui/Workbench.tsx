import { useEffect, useMemo, useRef, useState } from 'react'
import { knowledge } from '../content/knowledge'
import { MASTERY_STATES, type MasteryState } from '../types/learningState'
import type { GraphEdge, GraphNode, NodeLayer, TopicView } from '../types/knowledge'
import { ARCHITECTURE_CARDS, ARCHITECTURE_LANES, ARCHITECTURE_VIEWBOX, ARCHITECTURE_WIRES, wirePath } from './architectureLayout'
import { EDGE_TYPE_LABELS, MODE_EDGE_TYPES, resolveTopicEntryView, type ModeId } from './taskLens'
import SequenceDiagram from './sequence/SequenceDiagram'
import StateDiagram from './sequence/StateDiagram'
import StepDetail from './sequence/StepDetail'

type DiagramViewMode = 'sequence' | 'boundary' | 'state'

const layerTitles: Record<NodeLayer, string> = { 'user-ops': '用户 / 运维', 'control-plane': '控制平面', worker: '工作节点', 'add-on': '附加组件' }

const edgeLegend = [
  { type: 'runtime-flow', definition: '请求或控制面命令沿调用链前进时经过的链路。' },
  { type: 'prerequisite', definition: '目标组件正常工作前必须满足的依赖关系。' },
  { type: 'failure-propagation', definition: '故障沿依赖方向扩散到其他组件的路径。' },
] as const

interface WorkbenchProps {
  readonly mastery: Readonly<Record<string, MasteryState>>
  readonly onMasteryChange: (nodeId: string, state: MasteryState) => void
  readonly topicId?: string
  readonly nodeId?: string
  readonly workflowId?: string
  readonly mode?: ModeId
  readonly onSelectionChange?: (selection: WorkbenchSelection) => void
}

export interface WorkbenchSelection {
  readonly topicId: string
  readonly nodeId: string
  readonly workflowId: string
  readonly mode: ModeId
}

function nodeColor(node: GraphNode) {
  return node.layer === 'control-plane' ? 'flow' : node.layer === 'worker' ? 'ok' : node.layer === 'add-on' ? 'cka' : 'warn'
}

export default function Workbench({ mastery, onMasteryChange, topicId, nodeId, workflowId: routedWorkflowId, mode: routedMode, onSelectionChange }: WorkbenchProps) {
  const [internalNodeId, setInternalNodeId] = useState(knowledge.nodes[0]?.id ?? '')
  const [internalWorkflowId, setInternalWorkflowId] = useState('')
  const [domainId, setDomainId] = useState('all')
  const [selectedStepId, setSelectedStepId] = useState('')
  const [viewMode, setViewMode] = useState<DiagramViewMode>('sequence')
  const canvasRef = useRef<HTMLDivElement>(null)
  const [autoScale, setAutoScale] = useState(1)
  const [scaleOverride, setScaleOverride] = useState<number | null>(null)
  const selectedNode = knowledge.nodes.find(node => node.id === (nodeId ?? knowledge.nodes.find(node => node.topicId === topicId)?.id ?? internalNodeId)) ?? knowledge.nodes[0]
  const selectedNodeId = selectedNode?.id ?? ''
  const workflowId = routedWorkflowId ?? internalWorkflowId
  const modeId = routedMode ?? 'learn'
  const selectedTopic = knowledge.topics.find(topic => topic.id === selectedNode?.topicId)
  const selectedWorkflow = knowledge.workflows.find(workflow => workflow.id === workflowId)
  const activeView = viewMode === 'state' ? selectedWorkflow?.stateView : viewMode === 'boundary' ? selectedWorkflow?.boundaryView : selectedWorkflow?.sequenceView
  const selectedStep = selectedWorkflow?.detailedSteps?.find(step => step.id === selectedStepId)
  const stepConclusions = (selectedWorkflow?.derivedConclusions ?? []).filter(item => selectedStep?.evidence.some(ref => item.evidence.some(other => other.kind === ref.kind && other.path === ref.path)))
  const modeEdge = MODE_EDGE_TYPES[modeId]
  const visibleNodes = knowledge.nodes.filter(node => domainId === 'all' || node.domainId === domainId)
  const selectedNodeIds = new Set(selectedWorkflow?.nodeIds ?? [])
  const selectedEdgeIds = new Set(selectedWorkflow?.edgeIds ?? [])
  const domainCount = useMemo(() => new Map(knowledge.domains.map(domain => [domain.id, knowledge.nodes.filter(node => node.domainId === domain.id).length])), [])
  const upstream = knowledge.edges.filter(edge => edge.target === selectedNode?.id).map(edge => knowledge.nodes.find(node => node.id === edge.source)?.title).filter(Boolean)
  const downstream = knowledge.edges.filter(edge => edge.source === selectedNode?.id).map(edge => knowledge.nodes.find(node => node.id === edge.target)?.title).filter(Boolean)
  const modeNodeIds = new Set(knowledge.edges.filter(edge => edge.type === modeEdge).flatMap(edge => [edge.source, edge.target]))
  const nodeEdges = knowledge.edges.filter(edge => edge.source === selectedNode?.id || edge.target === selectedNode?.id)
  const primaryEdges = nodeEdges.filter(edge => edge.type === modeEdge)
  const secondaryEdges = nodeEdges.filter(edge => edge.type !== modeEdge)
  const entryView = resolveTopicEntryView(selectedNode, modeId)
  const selectedDomain = knowledge.domains.find(domain => domain.id === selectedNode?.domainId)
  const stageNodes = (selectedWorkflow?.nodeIds ?? []).map(id => knowledge.nodes.find(node => node.id === id)).filter((node): node is GraphNode => Boolean(node) && !ARCHITECTURE_CARDS.some(card => card.id === node?.id))
  const buildTopicHref = (topicId: string | undefined, fromNodeId: string, view: TopicView) => {
    const params = new URLSearchParams()
    if (modeId !== 'learn') params.set('mode', modeId)
    params.set('from', fromNodeId)
    return `#topic/${topicId}${view !== 'mechanism' ? `/${view}` : ''}?${params.toString()}`
  }
  const topicHref = buildTopicHref(selectedNode?.topicId, selectedNodeId, entryView)
  const edgeTypeClass = (type: GraphEdge['type']) => type === 'runtime-flow' ? 'legend-flow' : type === 'prerequisite' ? 'legend-prerequisite' : 'legend-failure'
  const renderEdge = (edge: GraphEdge) => {
    const outgoing = edge.source === selectedNodeId
    const peer = knowledge.nodes.find(node => node.id === (outgoing ? edge.target : edge.source))
    return <div key={edge.id} className={`mode-edge edge-${edge.type}`}>
      <span className={`edge-type-mark ${edgeTypeClass(edge.type)}`} aria-hidden="true" />
      <span className="edge-type-label">{EDGE_TYPE_LABELS[edge.type]}</span>
      <span className="edge-direction" aria-label={outgoing ? '指向' : '来自'}>{outgoing ? '→' : '←'}</span>
      <span className="edge-peer">{peer?.title}</span>
      {edge.label && <span className="edge-label">{edge.label}</span>}
    </div>
  }

  const chooseNode = (id: string) => {
    setInternalNodeId(id)
    setInternalWorkflowId('')
    setSelectedStepId('')
    onSelectionChange?.({ topicId: knowledge.nodes.find(node => node.id === id)?.topicId ?? '', nodeId: id, workflowId: '', mode: modeId })
  }
  const chooseWorkflow = (id: string) => {
    setInternalWorkflowId(id)
    setSelectedStepId('')
    setViewMode('sequence')
    onSelectionChange?.({ topicId: selectedNode?.topicId ?? '', nodeId: selectedNodeId, workflowId: id, mode: modeId })
  }
  const zoomPercent = Math.round((scaleOverride ?? autoScale) * 100)
  const stepScale = (delta: number) => setScaleOverride(current => {
    const base = current ?? autoScale
    return Math.min(1.2, Math.max(0.5, Math.round((base + delta) * 100) / 100))
  })
  useEffect(() => {
    setScaleOverride(null)
  }, [workflowId, viewMode])
  useEffect(() => {
    const node = canvasRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const update = () => {
      const available = node.clientWidth - 18
      setAutoScale(available > 0 && activeView && activeView.width > available ? 0.8 : 1)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [activeView])
  return <div className="platform-workbench">
    <header className="workbench-toolbar"><div><span className="workbench-brand">OOOPS<span>·</span></span><span className="workbench-title">架构图工作台</span></div></header>
    <main className={`workbench-main${activeView ? ' sequence-active' : ''}`}>
      <section className="architecture-panel panel">
        <div className="panel-header architecture-header">
          <div>
            <span className="section-overline">{activeView ? activeView.overline : `FIXED ARCHITECTURE / ${ARCHITECTURE_CARDS.length} COMPONENTS`}</span>
            <h1>{activeView ? activeView.title : '架构图'}</h1>
          </div>
          <div className="panel-header-tools">
            {!activeView && <div className="edge-type-legend" aria-label="边类型说明">{edgeLegend.map(item => <span key={item.type} className={`edge-type-item edge-type-${item.type}`} data-edge-type={item.type} aria-current={modeEdge === item.type} title={item.definition}><i />{EDGE_TYPE_LABELS[item.type]}</span>)}</div>}
            <label className="workflow-picker">
              <span className="side-label">流程</span>
              <select aria-label="选择流程" value={workflowId} onChange={event => chooseWorkflow(event.target.value)}>
                <option value="">固定架构图 · {ARCHITECTURE_CARDS.length} 组件</option>
                {knowledge.workflows.map(workflow => <option key={workflow.id} value={workflow.id}>{workflow.title}{workflow.sequenceView ? '' : '（待重写）'}</option>)}
              </select>
            </label>
            {selectedWorkflow && (selectedWorkflow.sequenceView || selectedWorkflow.boundaryView || selectedWorkflow.stateView) && <div className="view-toggle" role="group" aria-label="时序图层级">
              {selectedWorkflow.sequenceView && <button className={viewMode === 'sequence' ? 'button-accent' : 'button-quiet'} aria-pressed={viewMode === 'sequence'} onClick={() => { setViewMode('sequence'); setSelectedStepId('') }}>主干时序</button>}
              {selectedWorkflow.boundaryView && <button className={viewMode === 'boundary' ? 'button-accent' : 'button-quiet'} aria-pressed={viewMode === 'boundary'} onClick={() => { setViewMode('boundary'); setSelectedStepId('') }}>进程边界</button>}
              {selectedWorkflow.stateView && <button className={viewMode === 'state' ? 'button-accent' : 'button-quiet'} aria-pressed={viewMode === 'state'} onClick={() => { setViewMode('state'); setSelectedStepId('') }}>状态图</button>}
            </div>}
          </div>
        </div>
        {activeView
          ? <div className="sequence-stage">
              <div className="sequence-stage-head">
                <p className="sequence-summary">{activeView.summary}</p>
                {'messages' in activeView && <div className="sequence-zoom" role="group" aria-label="时序图缩放">
                  <button className="button-quiet" aria-label="缩小时序图" disabled={zoomPercent <= 50} onClick={() => stepScale(-0.05)}>−</button>
                  <span className="sequence-zoom-value">{zoomPercent}%</span>
                  <button className="button-quiet" aria-label="放大时序图" disabled={zoomPercent >= 120} onClick={() => stepScale(0.05)}>+</button>
                </div>}
              </div>
              <div className="sequence-canvas" ref={canvasRef}>
                {viewMode === 'state' && activeView && 'states' in activeView
                  ? <StateDiagram view={activeView} activeStepIds={selectedStepId ? [selectedStepId] : []} onSelectStep={setSelectedStepId} />
                  : activeView && 'messages' in activeView && <SequenceDiagram view={activeView} scale={scaleOverride ?? autoScale} activeStepIds={selectedStepId ? [selectedStepId] : []} onSelectStep={setSelectedStepId} />}
              </div>
              {selectedStep && <StepDetail step={selectedStep} boundaries={selectedWorkflow?.processView ?? []} conclusions={stepConclusions} />}
            </div>
          : <div className="architecture-stage" aria-label="架构图"><svg className="architecture-svg" viewBox={`0 0 ${ARCHITECTURE_VIEWBOX.width} ${ARCHITECTURE_VIEWBOX.height}`} role="img" aria-label="Kubernetes 固定架构图">
            {ARCHITECTURE_LANES.map(lane => <g key={lane.id} className="architecture-lane"><rect x={lane.x} y={lane.y} width={lane.width} height={lane.height} rx="8" /><text x={lane.x + 14} y={lane.y + 22}>{lane.title}</text></g>)}
            {ARCHITECTURE_WIRES.map(wire => { const active = selectedWorkflow ? selectedEdgeIds.has(wire.id) : wire.type === modeEdge; const dim = !active; const label = knowledge.edges.find(edge => edge.id === wire.id)?.label; return <g key={wire.id} data-edge-id={wire.id} className={`architecture-wire wire-${wire.type} ${active ? 'hot' : ''} ${dim ? 'dim' : ''}`}><path d={wirePath(wire.points)} />{label && wire.labelAt && <text x={wire.labelAt[0]} y={wire.labelAt[1]} className="wire-label">{label}</text>}</g> })}
            {ARCHITECTURE_CARDS.map(card => { const node = knowledge.nodes.find(item => item.id === card.id); if (!node) return null; const active = selectedWorkflow ? selectedNodeIds.has(node.id) : modeNodeIds.has(node.id) || node.id === selectedNodeId; const dim = !active; const clipId = `card-clip-${node.id}`; return <g key={card.id} className={`architecture-card card-${nodeColor(node)} ${active ? 'hot' : ''} ${dim ? 'dim' : ''}`} role="button" tabIndex={0} aria-label={node.title} aria-pressed={node.id === selectedNodeId} onClick={() => chooseNode(node.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') chooseNode(node.id) }}><defs><clipPath id={clipId}><rect x={card.x + 12} y={card.y + 8} width={card.width - 20} height={card.height - 16} /></clipPath></defs><rect className="card-bg" x={card.x} y={card.y} width={card.width} height={card.height} rx="6" /><rect className="card-bar" x={card.x} y={card.y} width="4" height={card.height} rx="2" /><text className="card-title" clipPath={`url(#${clipId})`} x={card.x + 13} y={card.y + card.height / 2 + 5}>{node.title}</text></g> })}
          </svg></div>}
      </section>
      <aside className="workbench-side panel" aria-label="专题摘要">
        <div className="side-section"><span className="section-overline">WORKFLOW</span>{selectedWorkflow ? <><h2>{selectedWorkflow.title}</h2><ol>{selectedWorkflow.steps.map(step => <li key={step}>{step}</li>)}</ol><button className="button-quiet" onClick={() => chooseWorkflow('')}>回到固定架构图</button></> : <p className="empty-state">选择流程，查看该流程的架构时序图。</p>}</div>
        <div className="side-section side-overview"><span className="section-overline">是什么</span><h2>{selectedNode?.title}</h2><p className="side-description">{selectedNode?.description}</p><dl><div><dt>层</dt><dd>{selectedNode ? layerTitles[selectedNode.layer] : ''}</dd></div><div><dt>能力域</dt><dd>{selectedDomain?.title ?? '暂无'}</dd></div><div><dt>专题</dt><dd>{selectedTopic?.title}</dd></div><div><dt>上游</dt><dd>{upstream.join('、') || '暂无'}</dd></div><div><dt>下游</dt><dd>{downstream.join('、') || '暂无'}</dd></div></dl><div className="mode-edges" aria-label="按任务视角排列的边清单">{primaryEdges.map(renderEdge)}{secondaryEdges.length > 0 && <details><summary>其他 {secondaryEdges.length} 条边</summary>{secondaryEdges.map(renderEdge)}</details>}</div><a className="button-accent" href={topicHref}>打开专题</a></div>
        <div className="side-section side-usage">
          <span className="section-overline">怎么用</span>
          <div className="side-blast"><span className="side-label">爆炸半径</span><p>{selectedNode?.blastRadius}</p></div>
          {selectedNode?.symptoms && selectedNode.symptoms.length > 0 && <div className="side-symptoms"><span className="side-label">故障症状</span><ul>{selectedNode.symptoms.map(symptom => <li key={symptom}>{symptom}</li>)}</ul></div>}
          <div className="side-cka"><span className="side-label">CKA 频次</span><span className={`frequency ${selectedNode?.ckaFrequency}`}><i />{selectedNode?.ckaFrequency === 'high' ? '高频' : selectedNode?.ckaFrequency === 'medium' ? '一般' : '低频'}</span></div>
          <label className="side-mastery"><span className="side-label">掌握状态</span><select aria-label={`侧栏 ${selectedNode?.title} 掌握状态`} value={mastery[selectedNodeId] ?? 'unlearned'} onChange={event => onMasteryChange(selectedNodeId, event.target.value as MasteryState)}>{MASTERY_STATES.map(state => <option key={state} value={state}>{state === 'unlearned' ? '未学' : state === 'learning' ? '学习中' : '已掌握'}</option>)}</select></label>
          {selectedNode?.versionDeltas && selectedNode.versionDeltas.length > 0 && <div className="side-version-deltas"><span className="side-label">版本差异</span><ul>{selectedNode.versionDeltas.map(delta => <li key={`${delta.from}-${delta.to}-${delta.summary}`}><b>{delta.from} → {delta.to}</b>{delta.summary}</li>)}</ul></div>}
        </div>
        {selectedWorkflow && stageNodes.length > 0 && <div className="side-section stage-nodes"><span className="section-overline">阶段节点</span><h2>无架构图卡片的参与节点</h2><ul>{stageNodes.map(node => <li key={node.id}><a className="stage-node-link" href={buildTopicHref(node.topicId, node.id, node.topicView ?? 'mechanism')}><span className="stage-node-title">{node.title}</span><span className="stage-node-arrow">→</span></a><p>{node.description}</p></li>)}</ul></div>}
      </aside>
      <section className="matrix-panel panel"><div className="matrix-header"><div><span className="section-overline">CAPABILITY MATRIX</span><h2>能力矩阵</h2></div><label className="domain-filter">聚焦能力域<select value={domainId} onChange={event => setDomainId(event.target.value)}><option value="all">全部能力域</option>{knowledge.domains.map(domain => <option key={domain.id} value={domain.id}>{domain.title} · {domainCount.get(domain.id)}</option>)}</select></label></div><div className="matrix-scroll"><table><thead><tr><th>图谱节点</th><th>层</th><th>上游 / 下游邻居</th><th>故障爆炸半径</th><th>CKA 频次</th><th>掌握状态</th></tr></thead><tbody aria-label="能力矩阵">{visibleNodes.map(node => { const upstreamNodes = knowledge.edges.filter(edge => edge.target === node.id).map(edge => knowledge.nodes.find(candidate => candidate.id === edge.source)?.title).filter(Boolean); const downstreamNodes = knowledge.edges.filter(edge => edge.source === node.id).map(edge => knowledge.nodes.find(candidate => candidate.id === edge.target)?.title).filter(Boolean); return <tr key={node.id} className={selectedNodeId === node.id ? 'selected-row' : ''}><td><button className="matrix-node-button" aria-label={node.title} aria-pressed={selectedNodeId === node.id} onClick={() => chooseNode(node.id)}><span className={`table-node-mark layer-${node.layer}`} />{node.title}</button></td><td>{layerTitles[node.layer]}</td><td><div>↑ {upstreamNodes.join('、') || '无'}</div><div>↓ {downstreamNodes.join('、') || '无'}</div></td><td className="blast-cell">{node.blastRadius}</td><td><span className={`frequency ${node.ckaFrequency}`}><i />{node.ckaFrequency === 'high' ? '高频' : node.ckaFrequency === 'medium' ? '一般' : '低频'}</span></td><td><select aria-label={`${node.title}掌握状态`} value={mastery[node.id] ?? 'unlearned'} onChange={event => onMasteryChange(node.id, event.target.value as MasteryState)}>{MASTERY_STATES.map(state => <option key={state} value={state}>{state === 'unlearned' ? '未学' : state === 'learning' ? '学习中' : '已掌握'}</option>)}</select></td></tr> })}</tbody></table></div></section>
    </main>
  </div>
}
