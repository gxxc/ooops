import { useMemo } from 'react'
import type { SequenceLifeline, WorkflowSequenceView } from '../../types/knowledge'
import { roundUpToFour, textWidth } from './diagramSkin'

const HEAD_TOP = 24
const HEAD_HEIGHT = 56
const FIRST_MESSAGE_OFFSET = 40
const ROW_PITCH = 48
const LIFELINE_TAIL = 24
const LEGEND_SEPARATOR_GAP = 16
const LEGEND_EYEBROW_GAP = 16
const LEGEND_ITEMS_GAP = 40
const LEGEND_BOTTOM = 24
const SIDE_MARGIN = 40
const ACTIVATION_WIDTH = 8
const SELF_REACH = 20
const SELF_DROP = 16
const NAME_SIZE = 12
const SUBLABEL_SIZE = 9
const TAG_SIZE = 7
const LABEL_SIZE = 12
const LABEL_MASK_HEIGHT = 16
const LABEL_MASK_PADDING = 8
const LABEL_GAP = 6
const LIFELINE_CLEARANCE = 6
const BOX_PADDING = 16
const TAG_PADDING = 16
const LEGEND_ITEM_GAP = 40
const LEGEND_SWATCH = 28
const LEGEND_TEXT_GAP = 8
const HIT_PADDING = 12
const HIT_TOP = 24
const HIT_HEIGHT = 44

const legendItems = [
  { kind: 'treatment', treatment: 'input', label: '客户端' },
  { kind: 'treatment', treatment: 'backend', label: '后端组件' },
  { kind: 'treatment', treatment: 'store', label: '存储' },
  { kind: 'treatment', treatment: 'focal', label: '焦点组件' },
  { kind: 'treatment', treatment: 'external', label: '外部进程' },
  { kind: 'link', label: 'REST 请求' },
  { kind: 'call', label: '同步调用' },
  { kind: 'async', label: 'watch 异步' },
  { kind: 'return', label: '返回' },
  { kind: 'headline', label: '关键结果' },
  { kind: 'activation', label: '激活条' },
] as const

export function lifelineBoxWidth(lifeline: SequenceLifeline) {
  const name = textWidth(lifeline.title, NAME_SIZE, 0.6)
  const sublabel = textWidth(lifeline.sublabel, SUBLABEL_SIZE, 0.62)
  const tag = roundUpToFour(textWidth(lifeline.tag, TAG_SIZE, 0.62) + TAG_PADDING)
  return roundUpToFour(Math.max(name, sublabel, tag) + BOX_PADDING)
}

export interface SequenceRow {
  readonly message: WorkflowSequenceView['messages'][number]
  readonly fromX: number
  readonly toX: number
  readonly y: number
  readonly sameLane: boolean
  readonly labelWidth: number
  readonly labelCenterX: number
  readonly labelMaskY: number
  readonly labelBaselineY: number
  readonly hitX: number
  readonly hitWidth: number
}

export interface SequenceActivation {
  readonly id: string
  readonly x: number
  readonly top: number
  readonly bottom: number
}

export interface SequenceLayout {
  readonly width: number
  readonly height: number
  readonly gap: number
  readonly boxWidths: readonly number[]
  readonly centers: readonly number[]
  readonly lifelineBottom: number
  readonly legendSeparatorY: number
  readonly legendEyebrowY: number
  readonly legendItemsY: number
  readonly legendPositions: readonly number[]
  readonly rows: readonly SequenceRow[]
  readonly activations: readonly SequenceActivation[]
}

export function layoutSequence(view: WorkflowSequenceView): SequenceLayout {
  const laneCount = view.lifelines.length
  const boxWidths = view.lifelines.map(lifelineBoxWidth)
  const total = boxWidths.reduce((sum, value) => sum + value, 0)
  const gap = laneCount > 1 ? (view.width - SIDE_MARGIN * 2 - total) / (laneCount - 1) : 0
  const centers: number[] = []
  let cursor = SIDE_MARGIN
  for (const width of boxWidths) {
    centers.push(cursor + width / 2)
    cursor += width + gap
  }
  const indexOf = (id: string) => view.lifelines.findIndex(lifeline => lifeline.id === id)
  const firstY = HEAD_TOP + HEAD_HEIGHT + FIRST_MESSAGE_OFFSET
  const rows: SequenceRow[] = view.messages.map((message, index) => {
    const fromIndex = indexOf(message.from)
    const toIndex = indexOf(message.to)
    const fromX = centers[fromIndex] ?? SIDE_MARGIN
    const toX = centers[toIndex] ?? SIDE_MARGIN
    const sameLane = fromIndex === toIndex
    const y = firstY + index * ROW_PITCH
    const rawGap = sameLane ? fromIndex : toIndex > fromIndex ? fromIndex : fromIndex - 1
    const gapIndex = Math.min(Math.max(rawGap, 0), Math.max(laneCount - 2, 0))
    const labelWidth = textWidth(message.label, LABEL_SIZE, 0.6) + LABEL_MASK_PADDING
    const labelCenterX = sameLane
      ? (centers[gapIndex + 1] ?? view.width - SIDE_MARGIN) - LIFELINE_CLEARANCE - labelWidth / 2
      : ((centers[gapIndex] ?? fromX) + (centers[gapIndex + 1] ?? toX)) / 2
    const labelMaskY = sameLane ? y + SELF_DROP / 2 - LABEL_MASK_HEIGHT / 2 : y - LABEL_GAP - LABEL_MASK_HEIGHT
    const hitLeft = sameLane ? fromX - HIT_PADDING : Math.min(fromX, toX, labelCenterX - labelWidth / 2) - HIT_PADDING
    const hitRight = sameLane ? labelCenterX + labelWidth / 2 + HIT_PADDING : Math.max(fromX, toX, labelCenterX + labelWidth / 2) + HIT_PADDING
    return {
      message,
      fromX,
      toX,
      y,
      sameLane,
      labelWidth,
      labelCenterX,
      labelMaskY,
      labelBaselineY: labelMaskY + 12,
      hitX: hitLeft,
      hitWidth: hitRight - hitLeft,
    }
  })
  const activations: SequenceActivation[] = view.lifelines.flatMap((lifeline, index) => {
    const touching = rows.filter(row => row.message.from === lifeline.id || row.message.to === lifeline.id)
    if (touching.length < 2) return []
    const first = touching[0]
    const last = touching[touching.length - 1]
    return [{
      id: lifeline.id,
      x: centers[index] ?? SIDE_MARGIN,
      top: first.y - 6,
      bottom: last.y + (last.sameLane ? SELF_DROP + 6 : 6),
    }]
  })
  const lastY = firstY + Math.max(view.messages.length - 1, 0) * ROW_PITCH
  const lifelineBottom = lastY + LIFELINE_TAIL
  const legendSeparatorY = lifelineBottom + LEGEND_SEPARATOR_GAP
  const legendEyebrowY = legendSeparatorY + LEGEND_EYEBROW_GAP
  const legendItemsY = legendSeparatorY + LEGEND_ITEMS_GAP
  const legendPositions: number[] = []
  let legendCursor = SIDE_MARGIN
  for (const item of legendItems) {
    legendPositions.push(legendCursor)
    legendCursor += LEGEND_SWATCH + LEGEND_TEXT_GAP + textWidth(item.label, LABEL_SIZE, 0.6) + LEGEND_ITEM_GAP
  }
  return {
    width: view.width,
    height: roundUpToFour(legendItemsY + LEGEND_BOTTOM),
    gap,
    boxWidths,
    centers,
    lifelineBottom,
    legendSeparatorY,
    legendEyebrowY,
    legendItemsY,
    legendPositions,
    rows,
    activations,
  }
}

interface SequenceDiagramProps {
  readonly view: WorkflowSequenceView
  readonly activeStepIds: readonly string[]
  readonly onSelectStep: (stepId: string) => void
  readonly scale?: number
}

export default function SequenceDiagram({ view, activeStepIds, onSelectStep, scale = 1 }: SequenceDiagramProps) {
  const layout = useMemo(() => layoutSequence(view), [view])
  const active = new Set(activeStepIds)
  const slug = `seq-${view.overline.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'view'}`
  const markerFor = (kind: WorkflowSequenceView['messages'][number]['kind']) => kind === 'headline' ? `${slug}-arrow-accent` : kind === 'link' ? `${slug}-arrow-link` : kind === 'async' ? `${slug}-arrow-open` : `${slug}-arrow`

  return <svg className="sequence-svg dd-svg" viewBox={`0 0 ${layout.width} ${layout.height}`} style={{ minWidth: `${layout.width}px`, zoom: scale }} role="img" aria-labelledby={`${slug}-title ${slug}-desc`}>
    <title id={`${slug}-title`}>{view.title}</title>
    <desc id={`${slug}-desc`}>{view.summary}</desc>
    <defs>
      <marker id={`${slug}-arrow`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" className="dd-marker-muted" />
      </marker>
      <marker id={`${slug}-arrow-accent`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" className="dd-marker-accent" />
      </marker>
      <marker id={`${slug}-arrow-open`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polyline points="0 0, 8 3, 0 6" className="dd-marker-open" />
      </marker>
      <marker id={`${slug}-arrow-link`} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" className="dd-marker-link" />
      </marker>
    </defs>
    {view.lifelines.map((lifeline, index) => <line key={`line-${lifeline.id}`} className="dd-lifeline" x1={layout.centers[index]} y1={HEAD_TOP + HEAD_HEIGHT} x2={layout.centers[index]} y2={layout.lifelineBottom} />)}
    {layout.activations.map(bar => <rect key={`bar-${bar.id}`} className="dd-activation" x={bar.x - ACTIVATION_WIDTH / 2} y={bar.top} width={ACTIVATION_WIDTH} height={bar.bottom - bar.top} />)}
    {layout.rows.map(row => {
      const selected = row.message.stepIds.some(stepId => active.has(stepId))
      return <g
        key={row.message.id}
        className={`sequence-message dd-message${selected ? ' hot' : ''}`}
        data-step-ids={row.message.stepIds.join(',')}
        data-kind={row.message.kind}
        role="button"
        tabIndex={0}
        aria-label={`${row.message.label}（步骤 ${row.message.stepIds.join('、')}）`}
        aria-pressed={selected}
        onClick={() => onSelectStep(row.message.stepIds[0] ?? '')}
        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') onSelectStep(row.message.stepIds[0] ?? '') }}
      >
        <rect className="sequence-hit dd-hit" x={row.hitX} y={row.y - HIT_TOP} width={row.hitWidth} height={HIT_HEIGHT} />
        <path
          className={`dd-arrow kind-${row.message.kind}`}
          d={row.sameLane ? `M ${row.fromX} ${row.y} L ${row.fromX + SELF_REACH} ${row.y} L ${row.fromX + SELF_REACH} ${row.y + SELF_DROP} L ${row.fromX} ${row.y + SELF_DROP}` : `M ${row.fromX} ${row.y} L ${row.toX} ${row.y}`}
          markerEnd={`url(#${markerFor(row.message.kind)})`}
        />
        <rect className="dd-mask" x={row.labelCenterX - row.labelWidth / 2} y={row.labelMaskY} width={row.labelWidth} height={LABEL_MASK_HEIGHT} rx="2" />
        <text className={`dd-label kind-${row.message.kind}`} x={row.labelCenterX} y={row.labelBaselineY} textAnchor="middle">{row.message.label}</text>
      </g>
    })}
    {view.lifelines.map((lifeline, index) => {
      const center = layout.centers[index]
      const width = layout.boxWidths[index]
      const left = center - width / 2
      const tagWidth = roundUpToFour(textWidth(lifeline.tag, TAG_SIZE, 0.62) + TAG_PADDING)
      return <g key={lifeline.id} className="dd-actor" data-treatment={lifeline.treatment}>
        <rect className="dd-box-mask" x={left} y={HEAD_TOP} width={width} height={HEAD_HEIGHT} rx="6" />
        <rect className="dd-box" x={left} y={HEAD_TOP} width={width} height={HEAD_HEIGHT} rx="6" />
        <rect className="dd-tag" x={left + 8} y={HEAD_TOP + 8} width={tagWidth} height={12} rx="2" />
        <text className="dd-tag-text" x={left + 8 + tagWidth / 2} y={HEAD_TOP + 17} textAnchor="middle">{lifeline.tag}</text>
        <text className="dd-name sequence-head-title" x={center} y={HEAD_TOP + 34} textAnchor="middle">{lifeline.title}</text>
        <text className="dd-sublabel sequence-head-log" x={center} y={HEAD_TOP + 48} textAnchor="middle">{lifeline.sublabel}</text>
      </g>
    })}
    <g className="dd-legend">
      <line className="dd-legend-rule" x1={SIDE_MARGIN} y1={layout.legendSeparatorY} x2={layout.width - SIDE_MARGIN} y2={layout.legendSeparatorY} />
      <text className="dd-legend-eyebrow" x={SIDE_MARGIN} y={layout.legendEyebrowY}>LEGEND</text>
      {legendItems.map((item, index) => {
        const x = layout.legendPositions[index]
        const y = layout.legendItemsY
        return <g key={`${item.kind}-${'treatment' in item ? item.treatment : item.label}`} className="dd-legend-item">
          {item.kind === 'treatment' && <rect className="dd-box" data-treatment={item.treatment} x={x} y={y - 10} width="14" height="10" rx="2" />}
          {item.kind === 'activation' && <rect className="dd-activation" x={x + 5} y={y - 14} width="4" height="18" />}
          {item.kind === 'link' && <line className="dd-arrow kind-link" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow-link)`} />}
          {item.kind === 'call' && <line className="dd-arrow kind-call" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow)`} />}
          {item.kind === 'async' && <line className="dd-arrow kind-async" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow-open)`} />}
          {item.kind === 'return' && <line className="dd-arrow kind-return" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow)`} />}
          {item.kind === 'headline' && <line className="dd-arrow kind-headline" x1={x} y1={y - 4} x2={x + 24} y2={y - 4} markerEnd={`url(#${slug}-arrow-accent)`} />}
          <text className="dd-legend-text" x={x + LEGEND_SWATCH} y={y}>{item.label}</text>
        </g>
      })}
    </g>
  </svg>
}
