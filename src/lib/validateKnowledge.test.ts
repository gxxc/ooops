import { expect, it } from 'vitest'
import { knowledge } from '../content/knowledge'
import { validateKnowledge } from './validateKnowledge'
import { generateSearchIndex } from './searchIndex'
import type { Topic } from '../types/knowledge'

it('接受当前完整的知识库与所有已注册的三视图正文', () => {
  const views = Object.keys(import.meta.glob('../content/**/*.mdx')).map(path => path.replace('../content/', ''))
  expect(validateKnowledge(knowledge, new Set(views))).toEqual([])
})

it('报告有向边缺失的来源和目标', () => {
  expect(validateKnowledge({
    ...knowledge,
    edges: [{ id: 'missing-endpoints', source: 'missing-source', target: 'missing-target', type: 'runtime-flow' }],
  })).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: 'unknown-node', path: 'edges.missing-endpoints.source' }),
    expect.objectContaining({ code: 'unknown-node', path: 'edges.missing-endpoints.target' }),
  ]))
})

it('无有效相邻节点时报告孤立节点', () => {
  expect(validateKnowledge({
    ...knowledge,
    edges: [{ id: 'loop', source: 'kube-apiserver', target: 'kube-apiserver', type: 'runtime-flow' }],
  })).toContainEqual(expect.objectContaining({ code: 'isolated-node', path: 'nodes.kube-apiserver' }))
})

it('报告缺失的专题引用、三视图正文和自测题', () => {
  const [topic] = knowledge.topics
  if (!topic) throw new Error('示例专题缺失')
  expect(validateKnowledge({
    ...knowledge,
    nodes: knowledge.nodes.map(node => node.id === 'kube-apiserver' ? { ...node, topicId: 'missing-topic' } : node),
    topics: [{ ...topic, views: { mechanism: topic.views.mechanism, operations: topic.views.operations } as Topic['views'], selfChecks: [topic.selfChecks[0]!] as const }],
  }, new Set(['pod-lifecycle/mechanism.mdx', 'pod-lifecycle/operations.mdx'])).map(issue => issue.code)).toEqual(expect.arrayContaining([
    'unknown-topic',
    'missing-self-check',
  ]))
})

it('拒绝不属于 Kubernetes 英文文档的事实源路径', () => {
  const [topic] = knowledge.topics
  if (!topic) throw new Error('示例专题缺失')
  expect(validateKnowledge({
    ...knowledge,
    topics: [{ ...topic, truthSources: [{ version: 'v1.37', path: 'docs/en/pods.md' as `content/en/docs/${string}.md` }] }],
  })).toContainEqual(expect.objectContaining({ code: 'invalid-truth-source', path: 'topics.pod-lifecycle.truthSources' }))
})

it('拒绝内容目录之外的 MDX 正文路径', () => {
  const [topic] = knowledge.topics
  if (!topic) throw new Error('示例专题缺失')
  expect(validateKnowledge({
    ...knowledge,
    topics: [{ ...topic, views: { ...topic.views, cka: '../outside.mdx' } }],
  })).toContainEqual(expect.objectContaining({ code: 'invalid-topic-view', path: 'topics.pod-lifecycle.views.cka' }))
})

it('将检索索引条目映射到节点与专题详情', () => {
  expect(generateSearchIndex(knowledge)).toContainEqual({
    id: 'topic:pod-lifecycle',
    kind: 'topic',
    title: '从 Pod 声明到容器启动',
    subtitle: '工作负载与调度控制循环',
    href: '#topic/pod-lifecycle',
    keywords: [
      'Pod Pending',
      'FailedScheduling',
      'ContainerCreating',
      'ImagePullBackOff',
      'CrashLoopBackOff',
      'kubectl describe pod demo',
      'kubectl get pod demo -o wide',
      'kubectl get events --sort-by=.lastTimestamp',
    ],
  })
})
