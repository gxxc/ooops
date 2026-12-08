import type { DerivedConclusion, ProcessBoundary, WorkflowStep } from '../../types/knowledge'

interface StepDetailProps {
  readonly step: WorkflowStep
  readonly boundaries: readonly ProcessBoundary[]
  readonly conclusions: readonly DerivedConclusion[]
}

const evidenceLabels: Record<string, string> = { doc: '官方文档', src: 'K8s 源码', ctd: 'containerd', runc: 'runc', calico: 'Calico' }

export default function StepDetail({ step, boundaries, conclusions }: StepDetailProps) {
  const boundary = boundaries.find(item => step.actor.includes(item.process.split('（')[0]) || item.process.includes(step.actor.split('（')[0]))
  return <div className="step-detail" aria-label="步骤详情">
    <div className="step-detail-head">
      <span className="step-badge">{step.id}</span>
      <h3>{step.title}</h3>
      <span className={`step-weight ${step.weight === '主干' ? 'trunk' : 'branch'}`}>{step.weight}</span>
    </div>
    <dl className="step-facts">
      <div><dt>执行进程</dt><dd>{step.actor}</dd></div>
      <div><dt>入口</dt><dd>{step.entry}</dd></div>
      <div><dt>可观察状态</dt><dd>{step.observedState}</dd></div>
    </dl>
    {step.branchCondition && <p className="step-branch"><b>触发条件</b>{step.branchCondition}</p>}
    <p className="step-failure"><b>失败表现</b>{step.failure}</p>
    <div className="step-logs">
      <span className="side-label">日志定位</span>
      <ul>{step.logLocations.map(location => <li key={location}>{location}</li>)}</ul>
    </div>
    {boundary && <p className="step-boundary"><b>进程边界</b>{boundary.process} · 日志 {boundary.logLocation}</p>}
    {step.changeImpact && <p className="step-impact"><b>变更影响</b>{step.changeImpact}</p>}
    <details className="step-fold">
      <summary>动作与依据</summary>
      <p>{step.action}</p>
      <ul className="step-evidence">{step.evidence.map(item => <li key={`${item.kind}:${item.path}:${item.symbol ?? item.anchor ?? ''}`}><span>{evidenceLabels[item.kind] ?? item.kind}</span><code>{item.path}{item.symbol ? ` · ${item.symbol}` : ''}</code></li>)}</ul>
      {conclusions.length > 0 && <ul className="step-conclusions">{conclusions.map(item => <li key={item.id}><b>{item.statement}</b>{item.value}</li>)}</ul>}
    </details>
  </div>
}
