import { describe, expect, it } from 'vitest'
import { simulateScheduling, type SchedulingInput } from './scheduler'

const nodes = [
  { name: 'node01', cpuMillis: 4000, memoryMi: 8192, usedCpuMillis: 0, usedMemoryMi: 0, labels: { disktype: 'ssd' }, taints: [], cachedImages: ['nginx:1.27'] },
  { name: 'node02', cpuMillis: 2000, memoryMi: 4096, usedCpuMillis: 0, usedMemoryMi: 0, labels: { disktype: 'hdd' }, taints: [], cachedImages: [] },
] as const satisfies readonly SchedulingInput['nodes'][number][]

const basePod = {
  name: 'demo',
  cpuMillis: 500,
  memoryMi: 512,
  image: 'nginx:1.27',
  nodeSelector: {},
  affinity: { required: [] },
  tolerations: [],
} as const satisfies SchedulingInput['pod']

describe('调度推演', () => {
  it('资源全部满足时绑定分数最高的节点，并给出每个节点的打分依据', () => {
    const result = simulateScheduling({ nodes, pod: basePod })

    expect(result.phase).toBe('Bind')
    expect(result.boundNode).toBe('node01')
    expect(result.event).toContain('Successfully assigned demo to node01')
    expect(result.nodes).toHaveLength(2)
    expect(result.nodes.every(node => node.feasible)).toBe(true)
    expect(result.nodes[0]?.scores).toEqual([
      expect.objectContaining({ plugin: 'LeastAllocated', score: expect.any(Number) }),
      expect.objectContaining({ plugin: 'ImageLocality', score: 100 }),
    ])
  })

  it('CPU 不足时给出逐节点拒因，并生成 0/N nodes are available 事件', () => {
    const result = simulateScheduling({
      nodes,
      pod: { ...basePod, cpuMillis: 5000 },
    })

    expect(result.phase).toBe('Filter')
    expect(result.boundNode).toBeNull()
    expect(result.event).toMatch(/^0\/2 nodes are available/)
    expect(result.event).toContain('node01 Insufficient cpu')
    expect(result.event).toContain('node02 Insufficient cpu')
    expect(result.nodes[0]?.filterResults).toContainEqual({
      plugin: 'NodeResourcesFit',
      passed: false,
      reason: expect.stringContaining('Insufficient cpu'),
    })
  })

  it('内存不足时单独报告 Insufficient memory 而不误报 CPU', () => {
    const result = simulateScheduling({
      nodes,
      pod: { ...basePod, memoryMi: 5000 },
    })

    expect(result.nodes[1]?.filterResults).toContainEqual({
      plugin: 'NodeResourcesFit',
      passed: false,
      reason: expect.stringContaining('Insufficient memory'),
    })
    expect(result.nodes[1]?.filterResults.find(item => item.plugin === 'NodeResourcesFit')?.reason).not.toContain('cpu')
    expect(result.event).toBe('Successfully assigned demo to node01')
    expect(result.nodes[1]?.filterResults.find(item => item.plugin === 'NodeResourcesFit')?.reason).toContain('Insufficient memory')
  })

  it('NoSchedule Taint 在缺少 Toleration 时淘汰节点，补充 Toleration 后可调度', () => {
    const taintedNodes = nodes.map(node => node.name === 'node02'
      ? { ...node, taints: [{ key: 'dedicated', value: 'infra', effect: 'NoSchedule' as const }] }
      : node)

    const rejected = simulateScheduling({ nodes: taintedNodes, pod: { ...basePod, nodeSelector: { disktype: 'hdd' } } })
    expect(rejected.phase).toBe('Filter')
    expect(rejected.nodes[1]?.filterResults).toContainEqual({
      plugin: 'TaintToleration',
      passed: false,
      reason: 'had untolerated taint {dedicated=infra:NoSchedule}',
    })
    expect(rejected.event).toContain('had untolerated taint')

    const tolerated = simulateScheduling({
      nodes: taintedNodes,
      pod: {
        ...basePod,
        nodeSelector: { disktype: 'hdd' },
        tolerations: [{ key: 'dedicated', operator: 'Equal', value: 'infra', effect: 'NoSchedule' }],
      },
    })
    expect(tolerated.phase).toBe('Bind')
    expect(tolerated.boundNode).toBe('node02')
  })

  it('PreferNoSchedule Taint 不淘汰节点，只把该节点的打分明细标为偏好降分', () => {
    const preferredNodes = [
      { ...nodes[0], cachedImages: [], taints: [{ key: 'dedicated', value: 'batch', effect: 'PreferNoSchedule' as const }] },
      { ...nodes[0], name: 'node02', cachedImages: [] },
    ]

    const result = simulateScheduling({ nodes: preferredNodes, pod: basePod })

    expect(result.phase).toBe('Bind')
    expect(result.nodes[0]?.feasible).toBe(true)
    expect(result.nodes[0]?.scores).toContainEqual({
      plugin: 'TaintToleration',
      score: -10,
      weight: 1,
      detail: '节点带有未被容忍的 PreferNoSchedule taint {dedicated=batch:PreferNoSchedule}',
    })
    expect(result.boundNode).toBe('node02')
  })

  it('NodeSelector 与 required affinity 不匹配时给出明确拒因', () => {
    const selectorMiss = simulateScheduling({
      nodes,
      pod: { ...basePod, nodeSelector: { disktype: 'nvme' } },
    })
    expect(selectorMiss.phase).toBe('Filter')
    expect(selectorMiss.event).toContain("node(s) didn't match Pod's node affinity/selector")
    expect(selectorMiss.event).toContain('nodeSelector disktype=nvme')

    const affinityMiss = simulateScheduling({
      nodes,
      pod: {
        ...basePod,
        affinity: { required: [{ key: 'zone', operator: 'In', values: ['zone-b'] }] },
      },
    })
    expect(affinityMiss.nodes[0]?.filterResults).toContainEqual({
      plugin: 'NodeAffinity',
      passed: false,
      reason: expect.stringContaining('zone In zone-b'),
    })
  })

  it('镜像已缓存节点获得 ImageLocality 满分，未缓存节点为 0', () => {
    const result = simulateScheduling({ nodes, pod: basePod })

    expect(result.nodes[0]?.scores).toContainEqual({
      plugin: 'ImageLocality',
      score: 100,
      weight: 1,
      detail: '节点已缓存镜像 nginx:1.27',
    })
    expect(result.nodes[1]?.scores).toContainEqual({
      plugin: 'ImageLocality',
      score: 0,
      weight: 1,
      detail: '节点未缓存镜像 nginx:1.27',
    })
  })

  it('不可调度节点在 Filter 阶段被淘汰', () => {
    const result = simulateScheduling({
      nodes: nodes.map(node => ({ ...node, unschedulable: node.name === 'node01' })),
      pod: basePod,
    })

    expect(result.nodes[0]?.filterResults).toContainEqual({
      plugin: 'NodeUnschedulable',
      passed: false,
      reason: 'node(s) were unschedulable',
    })
    expect(result.boundNode).toBe('node02')
  })
})
