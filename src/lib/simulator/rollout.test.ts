import { describe, expect, it } from 'vitest'
import { simulateRollout } from './rollout'

describe('滚动更新推演', () => {
  it('maxSurge=1、maxUnavailable=0 时先放量新 Pod，再回收旧 Pod，始终满足可用下限', () => {
    const result = simulateRollout({ replicas: 4, maxSurge: 1, maxUnavailable: 0 })

    expect(result.done).toBe(true)
    expect(result.stuck).toBe(false)
    expect(result.steps[0]).toEqual(expect.objectContaining({
      oldReplicas: 4,
      newReplicas: 0,
      newReadyReplicas: 0,
      availableReplicas: 4,
      surgeLimit: 5,
      minAvailable: 4,
      action: 'initial',
    }))
    expect(result.steps.every(step => step.totalReplicas <= 5)).toBe(true)
    expect(result.steps.every(step => step.availableReplicas >= 4)).toBe(true)
    expect(result.steps.at(-1)).toEqual(expect.objectContaining({
      oldReplicas: 0,
      newReadyReplicas: 4,
      availableReplicas: 4,
      action: 'complete',
      done: true,
    }))
  })

  it('maxSurge=0、maxUnavailable=1 时先缩旧 Pod 再建新 Pod，pod 总数不超过 replicas', () => {
    const result = simulateRollout({ replicas: 3, maxSurge: 0, maxUnavailable: 1 })

    expect(result.done).toBe(true)
    expect(result.steps.every(step => step.totalReplicas <= 3)).toBe(true)
    expect(result.steps.slice(1).some(step => step.action === 'scale-down-old')).toBe(true)
  })

  it('maxSurge=0 且 maxUnavailable=0 是无法推进的死锁', () => {
    const result = simulateRollout({ replicas: 2, maxSurge: 0, maxUnavailable: 0 })

    expect(result.done).toBe(false)
    expect(result.stuck).toBe(true)
    expect(result.steps.at(-1)).toEqual(expect.objectContaining({
      action: 'blocked',
      stuck: true,
      note: expect.stringContaining('无法同时满足'),
    }))
  })

  it('maxSurge 等于 replicas 时先建满新副本，再回收旧副本', () => {
    const result = simulateRollout({ replicas: 3, maxSurge: 3, maxUnavailable: 0 })
    const firstOldScaleDown = result.steps.find(step => step.action === 'scale-down-old')

    expect(firstOldScaleDown).toBeDefined()
    expect(firstOldScaleDown?.oldReplicas).toBe(2)
    expect(firstOldScaleDown?.newReadyReplicas).toBe(3)
    expect(result.steps.some(step => step.totalReplicas === 6)).toBe(true)
  })

  it('maxSurge 大于 replicas 时不额外创建超过期望副本数的 Pod', () => {
    const result = simulateRollout({ replicas: 2, maxSurge: 5, maxUnavailable: 0 })

    expect(result.done).toBe(true)
    expect(result.steps.every(step => step.newReplicas <= 2)).toBe(true)
    expect(result.steps.some(step => step.totalReplicas === 4)).toBe(true)
  })

  it('maxUnavailable 等于 replicas 时可用下限为 0，不会出现负数', () => {
    const result = simulateRollout({ replicas: 3, maxSurge: 0, maxUnavailable: 3 })

    expect(result.done).toBe(true)
    expect(result.steps.every(step => step.availableReplicas >= 0)).toBe(true)
    expect(result.steps.every(step => step.minAvailable === 0)).toBe(true)
  })

  it('maxUnavailable 大于 replicas 时可用下限仍钳制为 0', () => {
    const result = simulateRollout({ replicas: 2, maxSurge: 1, maxUnavailable: 9 })

    expect(result.done).toBe(true)
    expect(result.steps.every(step => step.availableReplicas >= 0)).toBe(true)
    expect(result.steps.every(step => step.minAvailable === 0)).toBe(true)
  })

  it('新 Pod 探针失败时停止放量，保留旧副本并报告卡住状态', () => {
    const result = simulateRollout({ replicas: 4, maxSurge: 1, maxUnavailable: 0, failNewPods: true })

    expect(result.done).toBe(false)
    expect(result.stuck).toBe(true)
    expect(result.steps.at(-1)).toEqual(expect.objectContaining({
      oldReplicas: 4,
      newReplicas: 1,
      newReadyReplicas: 0,
      action: 'blocked',
      stuck: true,
      note: expect.stringContaining('探针失败'),
    }))
  })
})
