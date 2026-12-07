import { expect, it } from 'vitest'
import { ARCHITECTURE_CARDS } from '../ui/architectureLayout'
import { TOPIC_VIEWS } from '../types/knowledge'
import { knowledge } from './knowledge'

const componentIds = [
  'kubectl',
  'kube-apiserver',
  'kube-scheduler',
  'kube-controller-manager',
  'etcd',
  'cloud-controller-manager',
  'kubelet',
  'pod',
  'kube-proxy',
  'container-runtime',
  'external-traffic',
  'coredns',
  'cni',
  'ingress-controller',
  'metrics-server',
] as const

const stageNodeIds = ['deployment', 'replicaset', 'rolling-update', 'taint-toleration', 'node-affinity', 'scheduler-score'] as const

const viewFiles = new Set(Object.keys(import.meta.glob('./**/*.mdx')).map(path => path.replace('./', '')))

it('15 张架构图卡片对应的组件都声明了非空的故障症状', () => {
  expect(ARCHITECTURE_CARDS.map(card => card.id).sort()).toEqual([...componentIds].sort())

  for (const componentId of componentIds) {
    const node = knowledge.nodes.find(candidate => candidate.id === componentId)
    if (!node) throw new Error(`缺少组件节点 ${componentId}`)
    expect(node.symptoms?.length, `${componentId} 缺少症状`).toBeGreaterThan(0)
    for (const symptom of node.symptoms ?? []) {
      expect(symptom.trim().length, `${componentId} 的症状不能为空`).toBeGreaterThan(0)
    }
  }
})

it('6 个阶段节点指向各自专题的机制原理视图且视图正文存在', () => {
  for (const nodeId of stageNodeIds) {
    const node = knowledge.nodes.find(candidate => candidate.id === nodeId)
    if (!node) throw new Error(`缺少阶段节点 ${nodeId}`)
    expect(node.topicView).toBe('mechanism')
    expect(Object.keys(TOPIC_VIEWS)).toContain(node.topicView)
    const topic = knowledge.topics.find(candidate => candidate.id === node.topicId)
    if (!topic) throw new Error(`阶段节点 ${nodeId} 指向的专题 ${node.topicId} 不存在`)
    expect(topic.views.mechanism.endsWith('.mdx')).toBe(true)
    expect(viewFiles.has(topic.views.mechanism), `缺少视图正文 ${topic.views.mechanism}`).toBe(true)
  }
})
