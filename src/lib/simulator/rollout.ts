export interface RolloutInput {
  readonly replicas: number
  readonly maxSurge: number
  readonly maxUnavailable: number
  readonly failNewPods?: boolean
}

export type RolloutAction = 'initial' | 'scale-up-new' | 'scale-down-old' | 'blocked' | 'complete'

export interface RolloutStep {
  readonly index: number
  readonly action: RolloutAction
  readonly oldReplicas: number
  readonly newReplicas: number
  readonly newReadyReplicas: number
  readonly totalReplicas: number
  readonly availableReplicas: number
  readonly surgeLimit: number
  readonly minAvailable: number
  readonly note: string
  readonly done: boolean
  readonly stuck: boolean
}

export interface RolloutResult {
  readonly steps: readonly RolloutStep[]
  readonly done: boolean
  readonly stuck: boolean
  readonly surgeLimit: number
  readonly minAvailable: number
}

function nonNegativeInteger(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

export function simulateRollout(input: RolloutInput): RolloutResult {
  const replicas = nonNegativeInteger(input.replicas)
  const maxSurge = nonNegativeInteger(input.maxSurge)
  const maxUnavailable = nonNegativeInteger(input.maxUnavailable)
  const surgeLimit = replicas + maxSurge
  const minAvailable = Math.max(0, replicas - maxUnavailable)
  const steps: RolloutStep[] = []
  let oldReplicas = replicas
  let newReplicas = 0
  let newReadyReplicas = 0
  let done = false
  let stuck = false

  const push = (action: RolloutAction, note: string, stepDone = false, stepStuck = false) => {
    steps.push({
      index: steps.length,
      action,
      oldReplicas,
      newReplicas,
      newReadyReplicas,
      totalReplicas: oldReplicas + newReplicas,
      availableReplicas: oldReplicas + newReadyReplicas,
      surgeLimit,
      minAvailable,
      note,
      done: stepDone,
      stuck: stepStuck,
    })
  }

  push('initial', `初始：旧 RS ${replicas} 个 Ready，新 RS 为 0`)
  if (replicas === 0) {
    done = true
    push('complete', '期望副本为 0，无需滚动')
    return { steps, done, stuck, surgeLimit, minAvailable }
  }

  if (oldReplicas + newReplicas >= surgeLimit && maxUnavailable === 0) {
    stuck = true
    push('blocked', `无法同时满足 ${surgeLimit} 的 surge 上限与 ${minAvailable} 的可用下限`, false, true)
    return { steps, done, stuck, surgeLimit, minAvailable }
  }

  for (let guard = 0; guard < 500; guard++) {
    if (newReadyReplicas === replicas && oldReplicas === 0) {
      done = true
      push('complete', `收敛完成：旧 RS 归零，新 RS ${replicas} 个 Ready`, true)
      break
    }

    if (newReplicas < replicas && oldReplicas + newReplicas < surgeLimit) {
      newReplicas += 1
      if (input.failNewPods) {
        stuck = true
        push('blocked', '新 Pod 已创建但未 Ready（探针失败）→ 控制器停止放量，旧副本保持服务', false, true)
        break
      }
      newReadyReplicas += 1
      push('scale-up-new', `新建 1 个新 Pod 并 Ready（总 Pod ${oldReplicas + newReplicas}，surge 上限 ${surgeLimit}）`)
      continue
    }

    if (oldReplicas > 0 && oldReplicas + newReadyReplicas - 1 >= minAvailable) {
      oldReplicas -= 1
      push('scale-down-old', `回收 1 个旧 Pod（可用 ${oldReplicas + newReadyReplicas}，下限 ${minAvailable}）`)
      continue
    }

    if (oldReplicas > 0) {
      stuck = true
      push('blocked', `无法同时满足 ${surgeLimit} 的 surge 上限与 ${minAvailable} 的可用下限`, false, true)
    } else {
      done = true
      push('complete', `收敛完成：旧 RS 归零，新 RS ${newReadyReplicas} 个 Ready`, true)
    }
    break
  }

  if (!done && !stuck) {
    stuck = true
    push('blocked', '推演步数超过保护上限，未能收敛', false, true)
  }

  return { steps, done, stuck, surgeLimit, minAvailable }
}
