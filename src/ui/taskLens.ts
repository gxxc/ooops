import type { EdgeType, GraphNode, TopicView } from '../types/knowledge'

export const MODE_LABELS = { learn: '学习模式', fault: '故障排查模式', cka: 'CKA 冲刺模式' } as const
export type ModeId = keyof typeof MODE_LABELS

export const MODE_VIEWS: Readonly<Record<ModeId, TopicView>> = { learn: 'mechanism', fault: 'operations', cka: 'cka' }

export const MODE_EDGE_TYPES: Readonly<Record<ModeId, EdgeType>> = { learn: 'prerequisite', fault: 'failure-propagation', cka: 'runtime-flow' }

export const EDGE_TYPE_LABELS: Readonly<Record<EdgeType, string>> = { prerequisite: '前置依赖', 'runtime-flow': '运行时链路', 'failure-propagation': '故障传导' }

export const manualTopicViews = new Map<string, TopicView | 'terminal'>()

export function resetManualTopicViews() {
  manualTopicViews.clear()
}

export function resolveTopicEntryView(node: GraphNode | undefined, mode: ModeId): TopicView {
  return node?.topicView ?? MODE_VIEWS[mode]
}

export function sortEdgesByMode<T extends { readonly type: EdgeType }>(edges: readonly T[], mode: ModeId): T[] {
  const current = MODE_EDGE_TYPES[mode]
  return [...edges.filter(edge => edge.type === current), ...edges.filter(edge => edge.type !== current)]
}
