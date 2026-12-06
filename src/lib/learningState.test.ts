import { describe, expect, it } from 'vitest'
import { exportLearningState, importLearningState, loadLearningState, saveLearningState } from './learningState'
import { LEARNING_STATE_STORAGE_KEY, type LearningState } from '../types/learningState'

const snapshot = {
  version: 1,
  mastery: { kubelet: 'learning' },
  ckaChecklist: { 'pod-lifecycle': { 'read-pod-events': true } },
  selfCheckAnswers: { 'pod-lifecycle': { 'pending-without-node': 'events' } },
  notes: { 'pod-lifecycle': '调度绑定之后，再检查 kubelet。' },
  commandHistory: [{ topicId: 'pod-lifecycle', command: 'kubectl describe pod demo', timestamp: '2026-12-06T15:00:00.000Z' }],
  theme: 'light',
} as const satisfies LearningState

describe('本地学习状态', () => {
  it('持久化并重新读取完整的学习状态，也能导出并导入同一内容', () => {
    const stored = new Map<string, string>()
    const storage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    }

    expect(saveLearningState(storage, snapshot)).toBe(true)
    expect(JSON.parse(stored.get(LEARNING_STATE_STORAGE_KEY)!)).toEqual(snapshot)
    expect(loadLearningState(storage)).toEqual(snapshot)
    expect(importLearningState(exportLearningState(snapshot))).toEqual(snapshot)
  })

  it.each([
    { version: 2 },
    { mastery: { kubelet: 'done' } },
    { ckaChecklist: { 'pod-lifecycle': { checked: 'false' } } },
    { selfCheckAnswers: { 'pod-lifecycle': [] } },
    { notes: null },
    { commandHistory: [{ topicId: 'pod-lifecycle', command: 'kubectl get pod demo', timestamp: '昨天' }] },
    { commandHistory: [{ ...snapshot.commandHistory[0], credentials: 'not-allowed' }] },
    { mastery: JSON.parse('{"__proto__":"mastered"}') },
    { notes: { constructor: 'not-allowed' } },
    { theme: 'automatic' },
  ])('拒绝不符合 Schema 的数据 %o', (invalid) => {
    const text = JSON.stringify({ ...snapshot, ...invalid })
    expect(() => importLearningState(text)).toThrow('学习状态格式或版本不符合要求')
    expect(loadLearningState({ getItem: () => text })).toEqual({
      version: 1, mastery: {}, ckaChecklist: {}, selfCheckAnswers: {}, notes: {}, commandHistory: [], theme: 'dark',
    })
  })

  it('拒绝损坏的 JSON 和缺少字段的快照', () => {
    expect(() => importLearningState('{')).toThrow()
    expect(() => importLearningState('{"version":1}')).toThrow('学习状态格式或版本不符合要求')
  })

  it('本地存储不可用时返回失败，由调用方保留当前状态', () => {
    expect(saveLearningState({ setItem() { throw new Error('存储不可用') } }, snapshot)).toBe(false)
  })
})
