import { describe, expect, it } from 'vitest'
import { knowledge } from '../content/knowledge'
import { ARCHITECTURE_WIRES } from './architectureLayout'

const WORKFLOW_EDGES_WITHOUT_WIRE = new Set([
  'apiserver-to-scheduler',
  'runtime-to-cni',
  'apiserver-to-controller',
  'controller-to-deployment',
  'deployment-to-rollout',
  'deployment-to-replicaset',
  'rollout-to-replicaset',
  'replicaset-to-pod',
  'taint-to-scheduler',
  'affinity-to-scheduler',
  'scheduler-to-score',
  'score-to-scheduler',
  'score-to-pod',
])

describe('architecture wire contract', () => {
  const edgeById = new Map(knowledge.edges.map(edge => [edge.id, edge]))
  const wireIds = new Set(ARCHITECTURE_WIRES.map(wire => wire.id))

  it('每条架构图连线都能在 knowledge 中找到同 id 的边', () => {
    expect(ARCHITECTURE_WIRES.filter(wire => !edgeById.has(wire.id)).map(wire => wire.id)).toEqual([])
  })

  it('架构图连线的 id 唯一，且类型与 knowledge 边一致', () => {
    expect(wireIds.size).toBe(ARCHITECTURE_WIRES.length)
    expect(ARCHITECTURE_WIRES.filter(wire => edgeById.get(wire.id)?.type !== wire.type).map(wire => wire.id)).toEqual([])
  })

  it('连线标签只存在于 knowledge 边，layout 不携带文案', () => {
    expect(ARCHITECTURE_WIRES.filter(wire => 'label' in wire).map(wire => wire.id)).toEqual([])
    expect(ARCHITECTURE_WIRES.filter(wire => !edgeById.get(wire.id)?.label).map(wire => wire.id)).toEqual([])
  })

  it('proxy-to-pod 连线与 Service 流量工作流对齐', () => {
    expect(wireIds.has('proxy-to-pod')).toBe(true)
    expect(wireIds.has('kube-proxy-to-pod')).toBe(false)
    expect(knowledge.workflows.find(workflow => workflow.id === 'service-traffic')?.edgeIds).toContain('proxy-to-pod')
  })

  it('工作流引用的边全部存在，且每条边要么有连线要么在无坐标清单中', () => {
    const workflowEdgeIds = new Set(knowledge.workflows.flatMap(workflow => workflow.edgeIds))
    expect([...workflowEdgeIds].filter(edgeId => !edgeById.has(edgeId))).toEqual([])
    expect([...workflowEdgeIds].filter(edgeId => !wireIds.has(edgeId) && !WORKFLOW_EDGES_WITHOUT_WIRE.has(edgeId))).toEqual([])
    expect([...WORKFLOW_EDGES_WITHOUT_WIRE].filter(edgeId => !workflowEdgeIds.has(edgeId))).toEqual([])
    expect([...WORKFLOW_EDGES_WITHOUT_WIRE].filter(edgeId => wireIds.has(edgeId))).toEqual([])
  })
})
