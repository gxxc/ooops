import { expect, it } from 'vitest'
import { startPodBoundaryView, startPodSequenceView, startPodStateView } from '../../content/workflows/start-pod-sequence'
import type { StateNode } from '../../types/knowledge'
import { layoutSequence } from './SequenceDiagram'
import { layoutState, stateEdgeLabelBox } from './StateDiagram'

const LABEL_MASK_HEIGHT = 16
const TOLERANCE = 0.5

function segmentCrossesBox(x1: number, y1: number, x2: number, y2: number, box: StateNode) {
  const left = box.x + TOLERANCE
  const right = box.x + box.width - TOLERANCE
  const top = box.y + TOLERANCE
  const bottom = box.y + box.height - TOLERANCE
  if (x1 === x2) return x1 > left && x1 < right && Math.max(y1, y2) > top && Math.min(y1, y2) < bottom
  return y1 > top && y1 < bottom && Math.max(x1, x2) > left && Math.min(x1, x2) < right
}

it.each([
  ['主干时序', startPodSequenceView],
  ['进程边界', startPodBoundaryView],
])('%s 遵守 AGENTS.md 放宽后的序列预算', (_name, view) => {
  expect(view.lifelines.length).toBeLessThanOrEqual(7)
  expect(view.messages.length).toBeLessThanOrEqual(20)
})

it.each([
  ['主干时序', startPodSequenceView],
  ['进程边界', startPodBoundaryView],
])('%s 的 lifeline 间距不小于 20px', (_name, view) => {
  expect(layoutSequence(view).gap).toBeGreaterThanOrEqual(20)
})

it.each([
  ['主干时序', startPodSequenceView],
  ['进程边界', startPodBoundaryView],
])('%s 的消息标签不压任何 lifeline，且不出画布', (_name, view) => {
  const layout = layoutSequence(view)
  for (const row of layout.rows) {
    const left = row.labelCenterX - row.labelWidth / 2
    const right = row.labelCenterX + row.labelWidth / 2
    expect(left).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(layout.width)
    for (const center of layout.centers) {
      expect(center <= left || center >= right, `${row.message.id} 的标签压住 lifeline x=${center}`).toBe(true)
    }
  }
})

it.each([
  ['主干时序', startPodSequenceView],
  ['进程边界', startPodBoundaryView],
])('%s 相邻消息的标签遮罩不重叠', (_name, view) => {
  const layout = layoutSequence(view)
  for (let index = 1; index < layout.rows.length; index += 1) {
    const previous = layout.rows[index - 1]
    const current = layout.rows[index]
    expect(current.labelMaskY, `${current.message.id} 与上一条标签重叠`).toBeGreaterThanOrEqual(previous.labelMaskY + LABEL_MASK_HEIGHT)
  }
})

it.each([
  ['主干时序', startPodSequenceView],
  ['进程边界', startPodBoundaryView],
])('%s 只用不超过 2 个焦点元素', (_name, view) => {
  const focalActors = view.lifelines.filter(lifeline => lifeline.treatment === 'focal').length
  const headlineMessages = view.messages.filter(message => message.kind === 'headline').length
  expect(focalActors + headlineMessages).toBeLessThanOrEqual(2)
})

it('状态图遵守节点、转移与焦点预算', () => {
  expect(startPodStateView.states.length).toBeLessThanOrEqual(9)
  expect(startPodStateView.edges.length).toBeLessThanOrEqual(12)
  expect(startPodStateView.states.filter(state => state.treatment === 'focal').length).toBeLessThanOrEqual(2)
})

it('状态框互不重叠', () => {
  const states = startPodStateView.states
  for (let left = 0; left < states.length; left += 1) {
    for (let right = left + 1; right < states.length; right += 1) {
      const first = states[left]
      const second = states[right]
      const separated = first.x + first.width <= second.x || second.x + second.width <= first.x || first.y + first.height <= second.y || second.y + second.height <= first.y
      expect(separated, `${first.id} 与 ${second.id} 重叠`).toBe(true)
    }
  }
})

it('状态转移的折线不穿过非端点状态框', () => {
  const states = new Map(startPodStateView.states.map(state => [state.id, state]))
  for (const edge of startPodStateView.edges) {
    if (!edge.points || edge.points.length < 2) continue
    for (let index = 1; index < edge.points.length; index += 1) {
      const [x1, y1] = edge.points[index - 1]
      const [x2, y2] = edge.points[index]
      for (const state of startPodStateView.states) {
        if (state.id === edge.from || state.id === edge.to) continue
        expect(segmentCrossesBox(x1, y1, x2, y2, state), `${edge.id} 穿过 ${state.id}`).toBe(false)
      }
    }
  }
  expect(states.size).toBe(startPodStateView.states.length)
})

it('状态转移标签不压任何状态框', () => {
  for (const edge of startPodStateView.edges) {
    const box = stateEdgeLabelBox(edge)
    if (!box) continue
    for (const state of startPodStateView.states) {
      const overlaps = box.x < state.x + state.width && state.x < box.x + box.width && box.y < state.y + state.height && state.y < box.y + box.height
      expect(overlaps, `${edge.id} 的标签压住 ${state.id}`).toBe(false)
    }
  }
})

it('状态图画布高度容纳标注与图例', () => {
  const layout = layoutState(startPodStateView)
  expect(layout.height).toBeGreaterThanOrEqual(startPodStateView.height)
  const lowestState = Math.max(...startPodStateView.states.map(state => state.y + state.height))
  expect(layout.annotationY).toBeGreaterThan(lowestState)
  expect(layout.legendItemsY + 8).toBeLessThanOrEqual(layout.height)
})
