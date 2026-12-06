export type TaintEffect = 'NoSchedule' | 'PreferNoSchedule' | 'NoExecute'

export interface Taint {
  readonly key: string
  readonly value?: string
  readonly effect: TaintEffect
}

export interface Toleration {
  readonly key?: string
  readonly operator?: 'Equal' | 'Exists'
  readonly value?: string
  readonly effect?: TaintEffect
}

export type NodeAffinityOperator = 'In' | 'NotIn' | 'Exists' | 'DoesNotExist'

export interface NodeAffinityRequirement {
  readonly key: string
  readonly operator: NodeAffinityOperator
  readonly values?: readonly string[]
}

export interface SchedulingNode {
  readonly name: string
  readonly cpuMillis: number
  readonly memoryMi: number
  readonly usedCpuMillis?: number
  readonly usedMemoryMi?: number
  readonly labels?: Readonly<Record<string, string>>
  readonly taints?: readonly Taint[]
  readonly cachedImages?: readonly string[]
  readonly unschedulable?: boolean
}

export interface SchedulingPod {
  readonly name: string
  readonly cpuMillis: number
  readonly memoryMi: number
  readonly image: string
  readonly nodeSelector?: Readonly<Record<string, string>>
  readonly affinity?: {
    readonly required?: readonly NodeAffinityRequirement[]
  }
  readonly tolerations?: readonly Toleration[]
}

export interface SchedulingInput {
  readonly nodes: readonly SchedulingNode[]
  readonly pod: SchedulingPod
}

export type FilterPlugin = 'NodeUnschedulable' | 'NodeResourcesFit' | 'NodeAffinity' | 'TaintToleration'

export interface FilterResult {
  readonly plugin: FilterPlugin
  readonly passed: boolean
  readonly reason?: string
}

export type ScorePlugin = 'LeastAllocated' | 'ImageLocality' | 'TaintToleration'

export interface ScoreContribution {
  readonly plugin: ScorePlugin
  readonly score: number
  readonly weight: number
  readonly detail: string
}

export interface NodeEvaluation {
  readonly name: string
  readonly feasible: boolean
  readonly filterResults: readonly FilterResult[]
  readonly scores: readonly ScoreContribution[]
  readonly totalScore: number
  readonly projectedCpuPercent: number
  readonly projectedMemoryPercent: number
}

export type SchedulingPhase = 'Filter' | 'Bind'

export interface SchedulingResult {
  readonly phase: SchedulingPhase
  readonly boundNode: string | null
  readonly selectedNode: NodeEvaluation | null
  readonly nodes: readonly NodeEvaluation[]
  readonly feasibleNodes: readonly NodeEvaluation[]
  readonly event: string
}

function tolerates(taint: Taint, tolerations: readonly Toleration[]): boolean {
  return tolerations.some(toleration => {
    if (toleration.effect && toleration.effect !== taint.effect) return false
    if (toleration.operator === 'Exists' && !toleration.key) return true
    if (toleration.key !== taint.key) return false
    if (toleration.operator === 'Exists') return true
    return (toleration.value ?? '') === (taint.value ?? '')
  })
}

function matchesRequirement(labels: Readonly<Record<string, string>>, requirement: NodeAffinityRequirement): boolean {
  const value = labels[requirement.key]
  switch (requirement.operator) {
    case 'In': return value !== undefined && (requirement.values ?? []).includes(value)
    case 'NotIn': return value === undefined || !(requirement.values ?? []).includes(value)
    case 'Exists': return value !== undefined
    case 'DoesNotExist': return value === undefined
  }
}

function resourceFilter(node: SchedulingNode, pod: SchedulingPod): FilterResult {
  const freeCpu = node.cpuMillis - (node.usedCpuMillis ?? 0)
  const freeMemory = node.memoryMi - (node.usedMemoryMi ?? 0)
  const reasons: string[] = []
  if (pod.cpuMillis > freeCpu) reasons.push(`Insufficient cpu (requested ${pod.cpuMillis}m, free ${freeCpu}m)`)
  if (pod.memoryMi > freeMemory) reasons.push(`Insufficient memory (requested ${pod.memoryMi}Mi, free ${freeMemory}Mi)`)
  return reasons.length > 0
    ? { plugin: 'NodeResourcesFit', passed: false, reason: reasons.join('; ') }
    : { plugin: 'NodeResourcesFit', passed: true }
}

function affinityFilter(node: SchedulingNode, pod: SchedulingPod): FilterResult {
  const labels = node.labels ?? {}
  const mismatchedSelector = Object.entries(pod.nodeSelector ?? {})
    .filter(([key, value]) => labels[key] !== value)
    .map(([key, value]) => `${key}=${value}`)
  const mismatchedAffinity = (pod.affinity?.required ?? []).filter(requirement => !matchesRequirement(labels, requirement))
  if (mismatchedSelector.length === 0 && mismatchedAffinity.length === 0) return { plugin: 'NodeAffinity', passed: true }
  const details = [
    ...mismatchedSelector.map(item => `nodeSelector ${item}`),
    ...mismatchedAffinity.map(requirement => `${requirement.key} ${requirement.operator} ${(requirement.values ?? []).join(',')}`.trim()),
  ]
  return {
    plugin: 'NodeAffinity',
    passed: false,
    reason: `node(s) didn't match Pod's node affinity/selector: ${details.join('; ')}`,
  }
}

function taintFilter(node: SchedulingNode, pod: SchedulingPod): FilterResult {
  const blockingTaints = (node.taints ?? [])
    .filter(taint => taint.effect === 'NoSchedule' || taint.effect === 'NoExecute')
    .filter(taint => !tolerates(taint, pod.tolerations ?? []))
  if (blockingTaints.length === 0) return { plugin: 'TaintToleration', passed: true }
  return {
    plugin: 'TaintToleration',
    passed: false,
    reason: blockingTaints
      .map(taint => `had untolerated taint {${taint.key}${taint.value ? `=${taint.value}` : ''}:${taint.effect}}`)
      .join('; '),
  }
}

function percentage(used: number, capacity: number): number {
  if (capacity <= 0) return 100
  return Math.round((used / capacity) * 1000) / 10
}

function preferredTaints(node: SchedulingNode, pod: SchedulingPod): Taint[] {
  return (node.taints ?? [])
    .filter(taint => taint.effect === 'PreferNoSchedule')
    .filter(taint => !tolerates(taint, pod.tolerations ?? []))
}

function scoreNode(node: SchedulingNode, pod: SchedulingPod): { scores: ScoreContribution[]; totalScore: number; projectedCpuPercent: number; projectedMemoryPercent: number } {
  const projectedCpu = (node.usedCpuMillis ?? 0) + pod.cpuMillis
  const projectedMemory = (node.usedMemoryMi ?? 0) + pod.memoryMi
  const projectedCpuPercent = percentage(projectedCpu, node.cpuMillis)
  const projectedMemoryPercent = percentage(projectedMemory, node.memoryMi)
  const leastAllocated = Math.max(0, Math.round((200 - projectedCpuPercent - projectedMemoryPercent) / 2))
  const imageCached = (node.cachedImages ?? []).includes(pod.image)
  const imageLocality = imageCached ? 100 : 0
  const scores: ScoreContribution[] = [
    {
      plugin: 'LeastAllocated',
      score: leastAllocated,
      weight: 1,
      detail: `调度后 CPU ${projectedCpuPercent}% / 内存 ${projectedMemoryPercent}%，越空闲分越高`,
    },
    {
      plugin: 'ImageLocality',
      score: imageLocality,
      weight: 1,
      detail: imageCached ? `节点已缓存镜像 ${pod.image}` : `节点未缓存镜像 ${pod.image}`,
    },
  ]
  const preferred = preferredTaints(node, pod)
  if (preferred.length > 0) {
    scores.push({
      plugin: 'TaintToleration',
      score: -10,
      weight: 1,
      detail: `节点带有未被容忍的 PreferNoSchedule taint ${preferred
        .map(taint => `{${taint.key}${taint.value ? `=${taint.value}` : ''}:${taint.effect}}`)
        .join(' ')}`,
    })
  }
  const totalScore = Math.min(100, scores.reduce((sum, item) => sum + item.score * item.weight, 0))
  return { scores, totalScore, projectedCpuPercent, projectedMemoryPercent }
}

function failureHeadline(result: FilterResult): string {
  const reason = result.reason ?? result.plugin
  return reason.replace(/\s*\(requested [^)]*\)/g, '')
}

export function simulateScheduling(input: SchedulingInput): SchedulingResult {
  const nodes = input.nodes.map(node => {
    const filterResults: FilterResult[] = []
    if (node.unschedulable) {
      filterResults.push({ plugin: 'NodeUnschedulable', passed: false, reason: 'node(s) were unschedulable' })
    } else {
      filterResults.push({ plugin: 'NodeUnschedulable', passed: true })
    }
    filterResults.push(resourceFilter(node, input.pod))
    filterResults.push(affinityFilter(node, input.pod))
    filterResults.push(taintFilter(node, input.pod))
    const feasible = filterResults.every(result => result.passed)
    const scoring = feasible
      ? scoreNode(node, input.pod)
      : { scores: [], totalScore: 0, projectedCpuPercent: 0, projectedMemoryPercent: 0 }
    return { name: node.name, feasible, filterResults, ...scoring }
  })
  const feasibleNodes = nodes
    .filter(node => node.feasible)
    .sort((left, right) => right.totalScore - left.totalScore || left.name.localeCompare(right.name))
  const selectedNode = feasibleNodes[0] ?? null

  if (!selectedNode) {
    const failures = nodes.flatMap(node =>
      node.filterResults.filter(result => !result.passed).map(result => `${node.name} ${failureHeadline(result)}`))
    const detail = failures.length > 0 ? failures.join(', ') : 'no nodes matched the pod requirements'
    return {
      phase: 'Filter',
      boundNode: null,
      selectedNode: null,
      nodes,
      feasibleNodes,
      event: `0/${nodes.length} nodes are available: ${detail}.`,
    }
  }

  return {
    phase: 'Bind',
    boundNode: selectedNode.name,
    selectedNode,
    nodes,
    feasibleNodes,
    event: `Successfully assigned ${input.pod.name} to ${selectedNode.name}`,
  }
}
