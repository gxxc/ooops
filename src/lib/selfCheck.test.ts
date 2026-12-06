import { expect, it } from 'vitest'
import { gradeSelfCheck } from './selfCheck'
import { knowledge } from '../content/knowledge'

it('对调度情景即时反馈对错、正确选项及解析，忽略已不存在的选项', () => {
  const [check] = knowledge.topics.find(topic => topic.id === 'pod-lifecycle')!.selfChecks
  expect(gradeSelfCheck(check, 'events')).toMatchObject({ correct: true })
  expect(gradeSelfCheck(check, 'logs')).toEqual({
    correct: false,
    correctOption: 'Pod 事件中的调度结果',
    explanation: '没有节点分配时，调度事件会提供可用节点和限制条件的线索。',
  })
  expect(gradeSelfCheck(check, undefined)).toBeNull()
  expect(gradeSelfCheck(check, 'removed-option')).toBeNull()
})
