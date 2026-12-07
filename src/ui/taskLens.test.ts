import { expect, it } from 'vitest'
import type { GraphNode } from '../types/knowledge'
import { MODE_VIEWS, resolveTopicEntryView, sortEdgesByMode } from './taskLens'

const node = (topicView?: GraphNode['topicView']): GraphNode => ({
  id: 'sample',
  domainId: 'workload-scheduling',
  topicId: 'pod-lifecycle',
  topicView,
  title: 'sample',
  description: '',
  layer: 'worker',
  blastRadius: '',
  ckaFrequency: 'high',
})

it('把三种模式映射到任务视角对应的专题视图', () => {
  expect(MODE_VIEWS).toEqual({ learn: 'mechanism', fault: 'operations', cka: 'cka' })
})

it('节点声明 topicView 时优先于模式映射', () => {
  expect(resolveTopicEntryView(node('operations'), 'learn')).toBe('operations')
  expect(resolveTopicEntryView(node('cka'), 'learn')).toBe('cka')
  expect(resolveTopicEntryView(node('mechanism'), 'cka')).toBe('mechanism')
})

it('节点未声明 topicView 时用模式兜底', () => {
  expect(resolveTopicEntryView(node(), 'learn')).toBe('mechanism')
  expect(resolveTopicEntryView(node(), 'fault')).toBe('operations')
  expect(resolveTopicEntryView(node(), 'cka')).toBe('cka')
  expect(resolveTopicEntryView(undefined, 'fault')).toBe('operations')
})

it('按模式把当前类型的边排在前面且保持同组顺序', () => {
  const edges = [
    { id: 'a', type: 'runtime-flow' },
    { id: 'b', type: 'prerequisite' },
    { id: 'c', type: 'failure-propagation' },
    { id: 'd', type: 'prerequisite' },
  ] as const
  expect(sortEdgesByMode(edges, 'learn').map(edge => edge.id)).toEqual(['b', 'd', 'a', 'c'])
  expect(sortEdgesByMode(edges, 'fault').map(edge => edge.id)).toEqual(['c', 'a', 'b', 'd'])
  expect(sortEdgesByMode(edges, 'cka').map(edge => edge.id)).toEqual(['a', 'b', 'c', 'd'])
})
