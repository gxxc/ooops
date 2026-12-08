import { useMemo } from 'react'
import type { StateEdge, StateNode, WorkflowStateView } from '../../types/knowledge'
import { roundUpToFour, textWidth } from './diagramSkin'

const LABEL_SIZE = 12
const LABEL_MASK_HEIGHT = 16
const LABEL_MASK_PADDING = 8
const LABEL_GAP = 6
const TAG_SIZE = 7
const TAG_PADDING = 16
const SIDE_MARGIN = 40
const CORNER_RADIUS = 8
const START_RADIUS = 6
const END_OUTER_RADIUS = 8
const END_INNER_RADIUS = 5
const LEGEND_SWATCH = 28
const LEGEND_TEXT_GAP = 8
const LEGEND_ITEM_GAP = 40
const LEGEND_SEPARATOR_GAP = 28
const LEGEND_EYEBROW_GAP = 16
const LEGEND_ITEMS_GAP = 40
const LEGEND_BOTTOM = 24
const ANNOTATION_GAP = 44
const ANNOTATION_LINE = 20
const CONTENT_GAP = 20

const legendItems = [
  { kind: 'focal', label: '需要关注的状态' },
  { kind: 'solid', label: '必经转移' },
  { kind: 'dashed', label: '条件转移' },
] as const

function polylinePath(points: readonly (readonly [number, number])[]) {
  const first = points[0]
  const last = points[points.length - 1]
  if (points.length === 2) return `M ${first[0]} ${first[1]} L ${last[0]} ${last[1]}`
  const parts = [`M ${first[0]} ${first[1]}`]
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    const next = points[index + 1]
    const incomingLength = Math.abs(current[0] - previous[0]) + Math.abs(current[1] - previous[1])
    const outgoingLength = Math.abs(next[0] - current[0]) + Math.abs(next[1] - current[1])
    const radius = Math.min(CORNER_RADIUS, incomingLength / 2, outgoingLength / 2)
    const inX = Math.sign(current[0] - previous[0])
    const inY = Math.sign(current[1] - previous[1])
    const outX = Math.sign(next[0] - current[0])
    const outY = Math.sign(next[1] - current[1])
    parts.push(`L ${current[0] - inX * radius} ${current[1] - inY * radius}`)
    parts.push(`Q ${current[0]} ${current[1]} ${current[0] + outX * radius} ${current[1] + outY * radius}`)
  }
  parts.push(`L ${last[0]} ${last[1]}`)
  return parts.join(' ')
}

function straightEdge(from: StateNode, to: StateNode): readonly [number, number, number, number] {
  const fromCenterX = from.x + from.width / 2
  const fromCenterY = from.y + from.height / 2
  const toCenterX = to.x + to.width / 2
  const toCenterY = to.y + to.height / 2
  if (Math.abs(fromCenterX - toCenterX) < 1) {
    return fromCenterY < toCenterY
      ? [fromCenterX, from.y + from.height, toCenterX, to.y]
      : [fromCenterX, from.y, toCenterX, to.y + to.height]
  }
  return fromCenterX < toCenterX
    ? [from.x + from.width, fromCenterY, to.x, toCenterY]
    : [from.x, fromCenterY, to.x + to.width, toCenterY]
}

export function stateEdgePath(edge: StateEdge, states: ReadonlyMap<string, StateNode>) {
  if (edge.points && edge.points.length >= 2) return polylinePath(edge.points)
  const from = states.get(edge.from)
  const to = states.get(edge.to)
  if (!from || !to) return ''
  const [x1, y1, x2, y2] = straightEdge(from, to)
  return `M ${x1} ${y1} L ${x2} ${y2}`
}

export interface StateLabelBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly textX: number
  readonly baselineY: number
}

export function stateEdgeLabelBox(edge: StateEdge): StateLabelBox | null {
  if (!edge.label || !edge.labelAt) return null
  const width = textWidth(edge.label, LABEL_SIZE, 0.6) + LABEL_MASK_PADDING
  const [anchorX, anchorY] = edge.labelAt
  if (edge.labelSide === 'right') {
    const x = anchorX + LABEL_GAP
    const y = anchorY - LABEL_MASK_HEIGHT / 2
    return { x, y, width, height: LABEL_MASK_HEIGHT, textX: x + width / 2, baselineY: y + 12 }
  }
  const y = anchorY - LABEL_GAP - LABEL_MASK_HEIGHT
  return { x: anchorX - width / 2, y, width, height: LABEL_MASK_HEIGHT, textX: anchorX, baselineY: y + 12 }
}

export interface StateLayout {
  readonly width: number
  readonly height: number
  readonly annotationY: number
  readonly legendSeparatorY: number
  readonly legendEyebrowY: number
  readonly legendItemsY: number
  readonly legendPositions: readonly number[]
}

export function layoutState(view: WorkflowStateView): StateLayout {
  const stateBottoms = view.states.map(state => state.y + state.height)
  const endBottoms = view.ends.map(end => end[1] + END_OUTER_RADIUS)
  const contentBottom = Math.max(0, ...stateBottoms, ...endBottoms, view.start[1] + START_RADIUS)
  const annotationCount = view.annotations?.length ?? 0
  const annotationY = contentBottom + (annotationCount > 0 ? ANNOTATION_GAP : CONTENT_GAP)
  const legendSeparatorY = annotationY + (annotationCount > 0 ? LEGEND_SEPARATOR_GAP - CONTENT_GAP : 0) + (annotationCount > 1 ? (annotationCount - 1) * ANNOTATION_LINE : 0)
  const legendEyebrowY = legendSeparatorY + LEGEND_EYEBROW_GAP
  const legendItemsY = legendSeparatorY + LEGEND_ITEMS_GAP
  const legendPositions: number[] = []
  let cursor = SIDE_MARGIN
  for (const item of legendItems) {
    legendPositions.push(cursor)
    cursor += LEGEND_SWATCH + LEGEND_TEXT_GAP + textWidth(item.label, LABEL_SIZE, 0.6) + LEGEND_ITEM_GAP
  }
  return {
    width: view.width,
    height: roundUpToFour(Math.max(view.height, legendItemsY + LEGEND_BOTTOM)),
    annotationY,
    legendSeparatorY,
    legendEyebrowY,
    legendItemsY,
    legendPositions,
  }
}

interface StateDiagramProps {
  readonly view: WorkflowStateView
  readonly activeStepIds: readonly string[]
  readonly onSelectStep: (stepId: string) => void
}

export default function StateDiagram({ view, activeStepIds, onSelectStep }: StateDiagramProps) {
  const layout = useMemo(() => layoutState(view), [view])
  const states = useMemo(() => new Map(view.states.map(state => [state.id, state])), [view.states])
  const active = new Set(activeStepIds)
  const slug = `state-${view.overline.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'view'}`

  return <svg className="sequence-svg state-svg dd-svg" viewBox={`0 0 ${layout.width} ${layout.height}`} style={{ minWidth: `${layout.width}px` }} role="img" aria-labelledby={`${slug}-title ${slug}-desc`}>
    <title id={`${slug}-title`}>{view.title}</title>
    <desc id={`${slug}-desc`}>{view.summary}</desc>
    <defs>
      <marker id={`${slug}-arrow`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" className="dd-marker-muted" />
      </marker>
      <marker id={`${slug}-arrow-accent`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" className="dd-marker-accent" />
      </marker>
    </defs>
    {view.edges.map(edge => <path key={`edge-${edge.id}`} className={`dd-edge kind-${edge.kind}`} d={stateEdgePath(edge, states)} markerEnd={`url(#${slug}-arrow)`} />)}
    {view.edges.map(edge => {
      const box = stateEdgeLabelBox(edge)
      if (!box) return null
      return <g key={`edge-label-${edge.id}`} className="dd-edge-label">
        <rect className="dd-mask" x={box.x} y={box.y} width={box.width} height={box.height} rx="2" />
        <text className="dd-label" x={box.textX} y={box.baselineY} textAnchor="middle">{edge.label}</text>
      </g>
    })}
    <circle className="dd-start" cx={view.start[0]} cy={view.start[1]} r={START_RADIUS} />
    {view.ends.map(end => <g key={`end-${end[0]}-${end[1]}`} className="dd-end">
      <circle className="dd-end-ring" cx={end[0]} cy={end[1]} r={END_OUTER_RADIUS} />
      <circle className="dd-end-dot" cx={end[0]} cy={end[1]} r={END_INNER_RADIUS} />
    </g>)}
    {view.states.map(state => {
      const centerX = state.x + state.width / 2
      const tagWidth = roundUpToFour(textWidth(state.tag, TAG_SIZE, 0.62) + TAG_PADDING)
      const selected = state.stepIds.some(stepId => active.has(stepId))
      return <g
        key={state.id}
        className={`dd-state sequence-message${selected ? ' hot' : ''}`}
        data-treatment={state.treatment}
        data-step-ids={state.stepIds.join(',')}
        role="button"
        tabIndex={0}
        aria-label={`${state.title}（步骤 ${state.stepIds.join('、')}）`}
        aria-pressed={selected}
        onClick={() => onSelectStep(state.stepIds[0] ?? '')}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onSelectStep(state.stepIds[0] ?? '') }}
      >
        <rect className="dd-box-mask" x={state.x} y={state.y} width={state.width} height={state.height} rx="8" />
        <rect className="dd-box" x={state.x} y={state.y} width={state.width} height={state.height} rx="8" />
        <rect className="dd-tag" x={state.x + 8} y={state.y + 8} width={tagWidth} height={12} rx="2" />
        <text className="dd-tag-text" x={state.x + 8 + tagWidth / 2} y={state.y + 17} textAnchor="middle">{state.tag}</text>
        <text className="dd-name sequence-head-title" x={centerX} y={state.y + 42} textAnchor="middle">{state.title}</text>
        <text className="dd-sublabel sequence-head-log" x={centerX} y={state.y + 58} textAnchor="middle">{state.sublabel}</text>
      </g>
    })}
    {(view.annotations ?? []).map((text, index) => <text key={text} className="dd-annotation" x={SIDE_MARGIN} y={layout.annotationY + index * ANNOTATION_LINE}>{text}</text>)}
    <g className="dd-legend">
      <line className="dd-legend-rule" x1={SIDE_MARGIN} y1={layout.legendSeparatorY} x2={layout.width - SIDE_MARGIN} y2={layout.legendSeparatorY} />
      <text className="dd-legend-eyebrow" x={SIDE_MARGIN} y={layout.legendEyebrowY}>LEGEND</text>
      {legendItems.map((item, index) => {
        const x = layout.legendPositions[index]
        const y = layout.legendItemsY
        return <g key={item.kind} className="dd-legend-item">
          {item.kind === 'focal' && <rect className="dd-box" data-treatment="focal" x={x} y={y - 10} width="14" height="10" rx="2" />}
          {item.kind === 'solid' && <line className="dd-edge kind-solid" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow)`} />}
          {item.kind === 'dashed' && <line className="dd-edge kind-dashed" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow)`} />}
          <text className="dd-legend-text" x={x + LEGEND_SWATCH} y={y}>{item.label}</text>
        </g>
      })}
    </g>
  </svg>
}
