import { expect, it } from 'vitest'
import { knowledge } from '../content/knowledge'
import { generateSearchIndex, searchKnowledge } from './searchIndex'

const index = generateSearchIndex(knowledge)

it.each([
  ['工作负载与调度', 'domain:workload-scheduling', '#domain/workload-scheduling'],
  ['KUBELET', 'node:kubelet', '#node/kubelet'],
  ['从 Pod 声明到容器启动', 'topic:pod-lifecycle', '#topic/pod-lifecycle'],
  ['检查 Pod 事件', 'command:pod-lifecycle:0', '#topic/pod-lifecycle/cka'],
  ['FailedScheduling', 'topic:pod-lifecycle', '#topic/pod-lifecycle'],
  ['  kubectl   describe demo  ', 'command:pod-lifecycle:0', '#topic/pod-lifecycle/cka'],
])('检索 %s 时命中对应入口', (query, id, href) => {
  expect(searchKnowledge(index, query)).toContainEqual(expect.objectContaining({ id, href }))
})

it('将名称匹配排在症状和描述匹配之前', () => {
  expect(searchKnowledge(index, 'kubelet')[0]?.id).toBe('node:kubelet')
  expect(searchKnowledge(index, '不存在的专题')).toEqual([])
})
