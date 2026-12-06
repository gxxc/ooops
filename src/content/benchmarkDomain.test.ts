import { expect, it } from 'vitest'
import { knowledge } from './knowledge'
import { validateKnowledge } from '../lib/validateKnowledge'
import { TRUTH_SOURCE_VERSIONS, type EdgeType } from '../types/knowledge'

const benchmarkTopicIds = ['pod-lifecycle', 'deployment-rollout', 'scheduler-filter-score'] as const
const viewFiles = new Set(Object.keys(import.meta.glob('./**/*.mdx')).map(path => path.replace('./', '')))

const expectedTruthSources: Record<(typeof benchmarkTopicIds)[number], string[]> = {
  'pod-lifecycle': [
    'content/en/docs/concepts/workloads/pods/pod-lifecycle.md',
    'content/en/docs/concepts/workloads/pods/pod-termination.md',
    'content/en/docs/concepts/overview/components.md',
  ],
  'deployment-rollout': [
    'content/en/docs/concepts/workloads/controllers/deployment.md',
    'content/en/docs/concepts/workloads/controllers/replicaset.md',
    'content/en/docs/concepts/workloads/controllers/_index.md',
  ],
  'scheduler-filter-score': [
    'content/en/docs/concepts/scheduling-eviction/kube-scheduler.md',
    'content/en/docs/concepts/scheduling-eviction/assign-pod-node.md',
    'content/en/docs/concepts/scheduling-eviction/taint-and-toleration.md',
    'content/en/docs/concepts/scheduling-eviction/scheduler-perf-tuning.md',
  ],
}

it('交付标杆能力域的 3 个专题与固定三视图正文', () => {
  for (const topicId of benchmarkTopicIds) {
    const topic = knowledge.topics.find(candidate => candidate.id === topicId)
    if (!topic) throw new Error(`缺少专题 ${topicId}`)
    expect(Object.keys(topic.views)).toEqual(['mechanism', 'operations', 'cka'])
    for (const viewPath of Object.values(topic.views)) {
      expect(viewFiles.has(viewPath), `缺少三视图正文 ${viewPath}`).toBe(true)
    }
    expect(topic.version).toBe('v1.37')
    expect(topic.selfChecks.filter(Boolean).length).toBeGreaterThanOrEqual(2)
    expect(topic.commands?.length ?? 0).toBeGreaterThanOrEqual(2)
  }
})

it('每个专题关联至少一条覆盖其全部图谱节点的工作流', () => {
  for (const topicId of benchmarkTopicIds) {
    const topicNodeIds = knowledge.nodes.filter(node => node.topicId === topicId).map(node => node.id)
    expect(topicNodeIds.length).toBeGreaterThan(0)
    const workflows = knowledge.workflows.filter(workflow => topicNodeIds.every(nodeId => workflow.nodeIds.includes(nodeId)))
    expect(workflows.length, `专题 ${topicId} 缺少完整工作流`).toBeGreaterThan(0)
  }
})

it('每个专题声明 v1.37 英文事实源、跨版本差异标牌与可判定的情景自测', () => {
  for (const topicId of benchmarkTopicIds) {
    const topic = knowledge.topics.find(candidate => candidate.id === topicId)
    if (!topic) throw new Error(`缺少专题 ${topicId}`)
    const paths = topic.truthSources.map(source => source.path)
    expect(paths).toEqual(expect.arrayContaining(expectedTruthSources[topicId]))
    expect(topic.truthSources.every(source => source.version === 'v1.37')).toBe(true)
    expect(topic.versionDeltas?.length ?? 0).toBeGreaterThan(0)
    for (const delta of topic.versionDeltas ?? []) {
      expect(TRUTH_SOURCE_VERSIONS).toContain(delta.from)
      expect(TRUTH_SOURCE_VERSIONS).toContain(delta.to)
      expect(delta.from).not.toBe(delta.to)
      expect(delta.truthSources.length).toBeGreaterThan(0)
    }
    for (const check of topic.selfChecks.filter((item): item is NonNullable<typeof item> => Boolean(item))) {
      expect(check.options.some(option => option.id === check.answerId)).toBe(true)
      expect(check.explanation.length).toBeGreaterThan(0)
    }
  }
})

it('核心控制链路同时具备前置、运行时与故障传导三类有向边', () => {
  const edgeTypes: EdgeType[] = ['prerequisite', 'runtime-flow', 'failure-propagation']
  for (const edgeType of edgeTypes) {
    expect(knowledge.edges.filter(edge => edge.type === edgeType).length).toBeGreaterThanOrEqual(3)
  }
  const coreNodeIds = ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager', 'kubelet', 'container-runtime']
  for (const nodeId of coreNodeIds) {
    expect(knowledge.edges.some(edge => (edge.source === nodeId || edge.target === nodeId) && edge.type === 'runtime-flow')).toBe(true)
    expect(knowledge.edges.some(edge => (edge.source === nodeId || edge.target === nodeId) && edge.type === 'failure-propagation')).toBe(true)
  }
})

it('标杆能力域通过内容与图谱契约门禁', () => {
  expect(validateKnowledge(knowledge, viewFiles)).toEqual([])
})
