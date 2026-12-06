import { useMemo, useState } from 'react'
import { simulateRollout, simulateScheduling, type SchedulingNode, type SchedulingResult } from '../../lib/simulator'

export type SimulatorMode = 'scheduler' | 'rollout'

export interface SimulatorPanelProps {
  readonly defaultMode?: SimulatorMode
}

const defaultNodes: readonly SchedulingNode[] = [
  { name: 'node-a', cpuMillis: 4000, memoryMi: 8192, usedCpuMillis: 1200, usedMemoryMi: 2048, labels: { disktype: 'ssd' }, cachedImages: ['nginx:1.27'] },
  { name: 'node-b', cpuMillis: 2000, memoryMi: 4096, usedCpuMillis: 1500, usedMemoryMi: 3072, labels: { disktype: 'hdd' } },
  { name: 'node-c', cpuMillis: 4000, memoryMi: 8192, usedCpuMillis: 500, usedMemoryMi: 1024, labels: { disktype: 'ssd' }, taints: [{ key: 'dedicated', value: 'gpu', effect: 'NoSchedule' }] },
]

export function SimulatorPanel({ defaultMode = 'scheduler' }: SimulatorPanelProps) {
  const [mode, setMode] = useState<SimulatorMode>(defaultMode)
  const [podCpu, setPodCpu] = useState(500)
  const [podMemory, setPodMemory] = useState(512)
  const [nodeSelector, setNodeSelector] = useState('')
  const [tolerateGpu, setTolerateGpu] = useState(false)
  const [replicas, setReplicas] = useState(4)
  const [maxSurge, setMaxSurge] = useState(1)
  const [maxUnavailable, setMaxUnavailable] = useState(0)
  const [failNewPods, setFailNewPods] = useState(false)

  const scheduling: SchedulingResult = useMemo(() => {
    const selector: Record<string, string> = {}
    for (const pair of nodeSelector.split(',').map(item => item.trim()).filter(Boolean)) {
      const [key, value] = pair.split('=')
      if (key && value) selector[key.trim()] = value.trim()
    }
    return simulateScheduling({
      nodes: defaultNodes,
      pod: {
        name: 'web',
        cpuMillis: podCpu,
        memoryMi: podMemory,
        image: 'nginx:1.27',
        nodeSelector: selector,
        tolerations: tolerateGpu ? [{ key: 'dedicated', value: 'gpu', effect: 'NoSchedule' }] : [],
      },
    })
  }, [podCpu, podMemory, nodeSelector, tolerateGpu])

  const rollout = useMemo(() => simulateRollout({ replicas, maxSurge, maxUnavailable, failNewPods }), [replicas, maxSurge, maxUnavailable, failNewPods])

  return <section className="simulator-panel" aria-label="机制模拟器">
    <header className="simulator-header">
      <div><span className="section-overline">MECHANISM SIMULATOR</span><h2>机制模拟器</h2></div>
      <div className="simulator-modes" role="tablist">
        <button role="tab" aria-selected={mode === 'scheduler'} className={mode === 'scheduler' ? 'active' : ''} onClick={() => setMode('scheduler')}>调度过滤与打分</button>
        <button role="tab" aria-selected={mode === 'rollout'} className={mode === 'rollout' ? 'active' : ''} onClick={() => setMode('rollout')}>滚动更新步进</button>
      </div>
    </header>

    {mode === 'scheduler' ? <div className="simulator-body">
      <div className="simulator-controls">
        <label>CPU 请求 (m)<input type="number" min={0} step={100} value={podCpu} onChange={event => setPodCpu(Number(event.target.value))} /></label>
        <label>内存请求 (Mi)<input type="number" min={0} step={128} value={podMemory} onChange={event => setPodMemory(Number(event.target.value))} /></label>
        <label>nodeSelector<input value={nodeSelector} placeholder="disktype=ssd" onChange={event => setNodeSelector(event.target.value)} /></label>
        <label className="simulator-check"><input type="checkbox" checked={tolerateGpu} onChange={event => setTolerateGpu(event.target.checked)} />容忍 dedicated=gpu:NoSchedule</label>
      </div>
      <p className={scheduling.boundNode ? 'simulator-event ok' : 'simulator-event blocked'}>{scheduling.event}</p>
      <table className="simulator-table"><thead><tr><th>节点</th><th>Filter</th><th>打分</th><th>总分</th></tr></thead><tbody>{scheduling.nodes.map(node => <tr key={node.name} className={node.feasible ? '' : 'infeasible'}>
        <td>{node.name}</td>
        <td>{node.filterResults.filter(result => !result.passed).length === 0 ? '全部通过' : node.filterResults.filter(result => !result.passed).map(result => result.reason).join('；')}</td>
        <td>{node.scores.length === 0 ? '—' : node.scores.map(score => `${score.plugin} ${score.score}`).join(' / ')}</td>
        <td>{node.feasible ? node.totalScore : '—'}</td>
      </tr>)}</tbody></table>
    </div> : <div className="simulator-body">
      <div className="simulator-controls">
        <label>replicas<input type="number" min={0} value={replicas} onChange={event => setReplicas(Number(event.target.value))} /></label>
        <label>maxSurge<input type="number" min={0} value={maxSurge} onChange={event => setMaxSurge(Number(event.target.value))} /></label>
        <label>maxUnavailable<input type="number" min={0} value={maxUnavailable} onChange={event => setMaxUnavailable(Number(event.target.value))} /></label>
        <label className="simulator-check"><input type="checkbox" checked={failNewPods} onChange={event => setFailNewPods(event.target.checked)} />新 Pod 探针失败</label>
      </div>
      <p className={rollout.done ? 'simulator-event ok' : 'simulator-event blocked'}>{rollout.done ? '滚动更新收敛完成' : rollout.stuck ? '滚动更新被阻塞' : '滚动更新进行中'}</p>
      <ol className="simulator-steps">{rollout.steps.map(step => <li key={step.index} className={step.stuck ? 'stuck' : step.done ? 'done' : ''}><span>旧 RS {step.oldReplicas} · 新 RS {step.newReplicas}（Ready {step.newReadyReplicas}）· 可用 {step.availableReplicas}/{step.minAvailable}</span><em>{step.note}</em></li>)}</ol>
    </div>}
  </section>
}
