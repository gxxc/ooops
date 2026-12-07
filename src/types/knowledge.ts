export const SITE_VERSION = 'v1.37'
export const TRUTH_SOURCE_VERSIONS = ['v1.35', 'v1.36', SITE_VERSION] as const
export type TruthSourceVersion = typeof TRUTH_SOURCE_VERSIONS[number]

export const TOPIC_VIEWS = {
  mechanism: '机制原理',
  operations: '生产运维',
  cka: 'CKA 实战',
} as const
export type TopicView = keyof typeof TOPIC_VIEWS

export interface CapabilityDomain {
  readonly id: string
  readonly title: string
  readonly description: string
}

export interface TruthSourceRef {
  readonly version: TruthSourceVersion
  readonly path: `content/en/docs/${string}.md`
  readonly anchor?: string
}

export interface VersionDelta {
  readonly from: TruthSourceVersion
  readonly to: TruthSourceVersion
  readonly kind: 'api-deprecation' | 'default-change' | 'upgrade-constraint' | 'behavior-change'
  readonly summary: string
  readonly truthSources: readonly TruthSourceRef[]
}

export type NodeLayer = 'user-ops' | 'control-plane' | 'worker' | 'add-on'
export type CkaFrequency = 'low' | 'medium' | 'high'

export interface GraphNode {
  readonly id: string
  readonly domainId: string
  readonly topicId: string
  readonly topicView?: TopicView
  readonly title: string
  readonly description: string
  readonly layer: NodeLayer
  readonly blastRadius: string
  readonly symptoms?: readonly string[]
  readonly ckaFrequency: CkaFrequency
  readonly versionDeltas?: readonly VersionDelta[]
}

export const EDGE_TYPES = ['prerequisite', 'runtime-flow', 'failure-propagation'] as const
export type EdgeType = typeof EDGE_TYPES[number]

export interface GraphEdge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly type: EdgeType
  readonly label?: string
}

export interface SelfCheckOption {
  readonly id: string
  readonly text: string
}

export interface SelfCheck {
  readonly id: string
  readonly prompt: string
  readonly options: readonly [SelfCheckOption, SelfCheckOption, ...SelfCheckOption[]]
  readonly answerId: string
  readonly explanation: string
}

export interface TopicCommand {
  readonly label: string
  readonly command: string
}

export const SIMULATOR_MOUNTS = ['scheduler', 'rollout'] as const
export type SimulatorMount = typeof SIMULATOR_MOUNTS[number]

export interface ChecklistItem {
  readonly id: string
  readonly label: string
}

export interface Topic {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly version: typeof SITE_VERSION
  readonly views: Readonly<Record<TopicView, `${string}.mdx`>>
  readonly selfChecks: readonly [SelfCheck, SelfCheck?, SelfCheck?]
  readonly truthSources: readonly [TruthSourceRef, ...TruthSourceRef[]]
  readonly versionDeltas?: readonly VersionDelta[]
  readonly commands?: readonly TopicCommand[]
  readonly symptoms?: readonly string[]
  readonly ckaChecklist?: readonly ChecklistItem[]
  readonly simulator?: SimulatorMount
}

export interface Workflow {
  readonly id: string
  readonly title: string
  readonly nodeIds: readonly string[]
  readonly edgeIds: readonly string[]
  readonly steps: readonly string[]
}

export interface KnowledgeBase {
  readonly domains: readonly CapabilityDomain[]
  readonly nodes: readonly GraphNode[]
  readonly edges: readonly GraphEdge[]
  readonly topics: readonly Topic[]
  readonly workflows: readonly Workflow[]
}
