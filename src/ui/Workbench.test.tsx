import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Workbench from './Workbench'

let root: ReturnType<typeof createRoot>
let container: HTMLDivElement

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<Workbench mastery={{}} onMasteryChange={() => undefined} />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

function nodeButton(surface: string, title: string) {
  const surfaceElement = container.querySelector(`[aria-label="${surface}"]`)
  const button = surfaceElement?.querySelector(`[aria-label="${title}"]`)
  if (!button) throw new Error(`${surface}缺少图谱节点 ${title}`)
  return button
}

async function click(element: Element) {
  await act(async () => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

it('架构图和能力矩阵双向共享选中态，右侧打开所选图谱节点的专题', async () => {
  await click(nodeButton('架构图', 'kubelet'))
  expect(nodeButton('能力矩阵', 'kubelet').getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('[aria-label="专题摘要"] a')?.getAttribute('href')).toBe('#topic/pod-lifecycle/operations?from=kubelet')

  await click(nodeButton('能力矩阵', 'CoreDNS'))
  expect(nodeButton('架构图', 'kubelet').getAttribute('aria-pressed')).toBe('false')
  expect(nodeButton('架构图', 'CoreDNS').getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('[aria-label="专题摘要"] a')?.getAttribute('href')).toBe('#topic/service-networking?from=coredns')
})

async function pickWorkflow(id: string) {
  const picker = container.querySelector('[aria-label="选择流程"]')
  if (!(picker instanceof HTMLSelectElement)) throw new Error('流程下拉框缺失')
  await act(async () => {
    picker.value = id
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

it('选中流程后自动跳转到该流程的架构时序图，并在侧栏显示对应步骤', async () => {
  await pickWorkflow('start-pod')

  expect(container.querySelector('.sequence-svg')).not.toBeNull()
  expect(container.querySelector('svg g[aria-label="kubelet"]')).toBeNull()
  expect(container.querySelector('.side-section ol')?.textContent).toContain('kube-scheduler watch 到未绑定 Pod，执行 Filter/Score 后通过 API Server 写入绑定结果')
  const lifelines = [...container.querySelectorAll('.sequence-head-title')].map(item => item.textContent)
  expect(lifelines).toContain('shim + runc')
  expect(lifelines).toContain('etcd')
})

it('主干时序图提供 5% 步进的缩放控制', async () => {
  await pickWorkflow('start-pod')
  const zoom = container.querySelector('[aria-label="时序图缩放"]')
  const value = () => zoom?.querySelector('.sequence-zoom-value')?.textContent
  if (!zoom) throw new Error('缩放控件缺失')
  expect(value()).toBe('100%')
  const shrink = zoom.querySelector('button[aria-label="缩小时序图"]')
  if (!shrink) throw new Error('缩小按钮缺失')
  await click(shrink)
  expect(value()).toBe('95%')
  await click(shrink)
  expect(value()).toBe('90%')
})

it('未选流程时仍显示固定架构图', () => {
  expect(container.querySelector('.architecture-svg')).not.toBeNull()
  expect(container.querySelector('.sequence-svg')).toBeNull()
  expect(container.querySelector('svg g[aria-label="kubelet"]')).not.toBeNull()
})

it('点时序图箭头展开该步的动作、依据、失败表现与日志定位', async () => {
  await pickWorkflow('start-pod')
  const message = [...container.querySelectorAll('.sequence-message')].find(item => item.getAttribute('aria-label')?.includes('步骤 12b'))
  if (!message) throw new Error('缺少 12b 对应的时序箭头')
  await click(message)

  const detail = container.querySelector('[aria-label="步骤详情"]')
  if (!detail) throw new Error('步骤详情缺失')
  expect(detail.textContent).toContain('拉起 shim 进程')
  expect(detail.textContent).toContain('journalctl -u containerd')
  expect(detail.querySelector('.step-fold')?.hasAttribute('open')).toBe(false)
})

it('有进程边界视图的流程可在主干时序与进程边界之间切换', async () => {
  await pickWorkflow('start-pod')
  const toggle = [...container.querySelectorAll('.view-toggle button')].find(item => item.textContent === '进程边界')
  if (!toggle) throw new Error('进程边界切换按钮缺失')
  await click(toggle)

  const lifelines = [...container.querySelectorAll('.sequence-head-title')].map(item => item.textContent)
  expect(lifelines).toEqual(['kubelet', 'containerd', 'containerd-shim-runc-v2', 'runc'])
  expect([...container.querySelectorAll('.dd-actor')].map(item => item.getAttribute('data-treatment'))).toEqual(['input', 'backend', 'focal', 'external'])
})

it('有状态图的流程可切到状态图，并渲染状态节点与转移标签', async () => {
  await pickWorkflow('start-pod')
  const toggle = [...container.querySelectorAll('.view-toggle button')].find(item => item.textContent === '状态图')
  if (!toggle) throw new Error('状态图切换按钮缺失')
  await click(toggle)

  expect(container.querySelector('.state-svg')).not.toBeNull()
  const states = [...container.querySelectorAll('.dd-state')].map(item => item.querySelector('.dd-name')?.textContent)
  expect(states).toContain('沙箱与网络就绪')
  expect(states).toContain('拒绝 / 失败')
  expect(container.querySelector('.dd-start')).not.toBeNull()
  expect(container.querySelectorAll('.dd-end').length).toBe(2)
  expect([...container.querySelectorAll('.dd-edge-label .dd-label')].map(item => item.textContent)).toContain('探针通过')
})

it('点状态图节点展开对应步骤详情', async () => {
  await pickWorkflow('start-pod')
  const toggle = [...container.querySelectorAll('.view-toggle button')].find(item => item.textContent === '状态图')
  if (!toggle) throw new Error('状态图切换按钮缺失')
  await click(toggle)

  const state = [...container.querySelectorAll('.dd-state')].find(item => item.getAttribute('data-step-ids')?.includes('12b'))
  if (!state) throw new Error('缺少 12b 对应的状态节点')
  await click(state)

  const detail = container.querySelector('[aria-label="步骤详情"]')
  if (!detail) throw new Error('步骤详情缺失')
  expect(state.getAttribute('aria-pressed')).toBe('true')
  expect(detail.textContent).toContain('拉取镜像并铺好 rootfs 与 bundle')
  expect(detail.textContent).toContain('journalctl -u containerd')
})

it.each([
  ['学习视角', 'learn', 'wire-prerequisite'],
  ['故障排查视角', 'fault', 'wire-failure-propagation'],
  ['CKA 冲刺视角', 'cka', 'wire-runtime-flow'],
])('%s 突出其对应有向边类型', async (_title, mode, className) => {
  await act(async () => root.render(<Workbench mastery={{}} onMasteryChange={() => undefined} mode={mode as 'learn' | 'fault' | 'cka'} />))
  expect(container.querySelector('svg .architecture-wire.hot')?.classList.contains(className)).toBe(true)
})

it('工作台工具条不再渲染模式切换器', () => {
  expect(container.querySelector('.workbench-toolbar .mode-switcher')).toBeNull()
})

it('按能力域聚焦矩阵节点，并向 App 回传掌握状态', async () => {
  const onMasteryChange = vi.fn()
  await act(async () => {
    root.unmount()
    root = createRoot(container)
    root.render(<Workbench mastery={{}} onMasteryChange={onMasteryChange} />)
  })
  const domainFilter = container.querySelector('.domain-filter select')
  if (!(domainFilter instanceof HTMLSelectElement)) throw new Error('能力域聚焦选择器缺失')
  await act(async () => {
    domainFilter.value = 'networking'
    domainFilter.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(container.querySelectorAll('[aria-label="能力矩阵"] button[aria-pressed]').length).toBe(5)
  expect(container.querySelector('[aria-label="kube-apiserver掌握状态"]')).toBeNull()

  const masteryControl = container.querySelector('[aria-label="CoreDNS掌握状态"]')
  if (!(masteryControl instanceof HTMLSelectElement)) throw new Error('CoreDNS 掌握状态选择器缺失')
  await act(async () => {
    masteryControl.value = 'mastered'
    masteryControl.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(onMasteryChange).toHaveBeenCalledWith('coredns', 'mastered')
})

it('每张架构图卡片都有显式 card-bg，避免 SVG 默认黑色填充', () => {
  const cards = [...container.querySelectorAll('svg g.architecture-card')]
  expect(cards.length).toBeGreaterThan(0)
  for (const card of cards) {
    const background = card.querySelector('rect.card-bg')
    if (!background) throw new Error(`卡片 ${card.getAttribute('aria-label')} 缺少 rect.card-bg`)
  }
})

it('架构图卡片的底板不依赖 first-child，因为 defs 会抢占首位', () => {
  const card = container.querySelector('svg g.architecture-card')
  if (!card) throw new Error('架构图卡片缺失')
  expect(card.firstElementChild?.tagName.toLowerCase()).toBe('defs')
  expect(card.querySelector('rect.card-bg')).not.toBeNull()
})

it('架构图卡片只渲染标题，不再渲染副标题', () => {
  const cards = [...container.querySelectorAll('svg g.architecture-card')]
  expect(cards.length).toBeGreaterThan(0)
  for (const card of cards) {
    expect(card.querySelector('text.card-title')).not.toBeNull()
    expect(card.querySelector('text.card-subtitle')).toBeNull()
  }
  expect(container.querySelector('.card-subtitle')).toBeNull()
})

it('边类型说明位于架构图面板头部，并标出当前模式对应的类型', async () => {
  await act(async () => root.render(<Workbench mastery={{}} onMasteryChange={() => undefined} mode="fault" />))
  const header = container.querySelector('.architecture-panel .panel-header')
  const legends = header?.querySelectorAll('.edge-type-legend')
  if (!legends) throw new Error('面板头部缺少边类型说明')
  expect(legends.length).toBe(1)
  const items = [...legends[0].querySelectorAll('[data-edge-type]')]
  expect(items.map(item => item.textContent)).toEqual(['运行时链路', '前置依赖', '故障传导'])
  expect(items.filter(item => item.getAttribute('aria-current') === 'true').map(item => item.textContent)).toEqual(['故障传导'])
  expect(container.querySelector('.architecture-legend')).toBeNull()
})

it('边类型说明悬停时显示该类型的定义', () => {
  const items = [...container.querySelectorAll('.edge-type-legend [data-edge-type]')]
  expect(items).toHaveLength(3)
  for (const item of items) {
    expect(item.getAttribute('title')?.length).toBeGreaterThan(0)
  }
})

function sidePanel() {
  const panel = container.querySelector('[aria-label="专题摘要"]')
  if (!panel) throw new Error('专题摘要侧栏缺失')
  return panel
}

it('侧栏上半展示选中组件的描述、层、能力域与按模式排序的边清单', async () => {
  await click(nodeButton('架构图', 'kubelet'))
  const overview = sidePanel().querySelector('.side-overview')
  if (!overview) throw new Error('侧栏缺少「是什么」段')
  expect(overview.querySelector('.side-description')?.textContent).toBe('在节点上调谐分配给该节点的 Pod。')
  expect(overview.querySelector('dl')?.textContent).toContain('工作节点')
  expect(overview.querySelector('dl')?.textContent).toContain('工作负载与调度控制循环')

  const primary = overview.querySelectorAll('.mode-edges > .mode-edge')
  expect(primary.length).toBe(1)
  expect(primary[0].textContent).toContain('前置依赖')
  expect(primary[0].textContent).toContain('依赖 CNI 建网')
  expect(primary[0].textContent).toContain('CNI 网络插件')
  expect(primary[0].querySelector('.edge-type-mark')?.classList.contains('legend-prerequisite')).toBe(true)
})

it('边清单只展开当前模式类型的边，其他类型折进「其他 N 条边」', async () => {
  await click(nodeButton('架构图', 'kubelet'))
  const details = sidePanel().querySelector('.mode-edges details')
  if (!details) throw new Error('其他类型的边未折叠')
  expect(details.querySelector('summary')?.textContent).toBe('其他 3 条边')
  expect(details.querySelectorAll('.mode-edge').length).toBe(3)

  await act(async () => root.render(<Workbench mastery={{}} onMasteryChange={() => undefined} nodeId="kubelet" mode="fault" />))
  const faultPrimary = sidePanel().querySelectorAll('.mode-edges > .mode-edge')
  expect(faultPrimary.length).toBe(1)
  expect(faultPrimary[0].textContent).toContain('故障传导')
  expect(faultPrimary[0].textContent).toContain('调谐中断')
  expect(faultPrimary[0].querySelector('.edge-type-mark')?.classList.contains('legend-failure')).toBe(true)
})

it('侧栏下半展示爆炸半径、症状、CKA 频次与可改的掌握状态', async () => {
  const onMasteryChange = vi.fn()
  await act(async () => root.render(<Workbench mastery={{ kubelet: 'learning' }} onMasteryChange={onMasteryChange} nodeId="kubelet" />))
  const usage = sidePanel().querySelector('.side-usage')
  if (!usage) throw new Error('侧栏缺少「怎么用」段')
  expect(usage.textContent).toContain('单节点的 Pod 调谐及状态上报受影响。')
  expect(usage.textContent).toContain('ContainerCreating')
  expect(usage.textContent).toContain('ImagePullBackOff')
  expect(usage.textContent).toContain('高频')

  const masteryControl = usage.querySelector('[aria-label="侧栏 kubelet 掌握状态"]')
  if (!(masteryControl instanceof HTMLSelectElement)) throw new Error('侧栏掌握状态选择器缺失')
  expect(masteryControl.value).toBe('learning')
  await act(async () => {
    masteryControl.value = 'mastered'
    masteryControl.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(onMasteryChange).toHaveBeenCalledWith('kubelet', 'mastered')
})

it('节点未填症状时隐藏症状段，无版本差异时隐藏版本差异段', async () => {
  await click(nodeButton('能力矩阵', 'Deployment'))
  const usage = sidePanel().querySelector('.side-usage')
  if (!usage) throw new Error('侧栏缺少「怎么用」段')
  expect(usage.querySelector('.side-symptoms')).toBeNull()
  expect(usage.textContent).not.toContain('Pod Pending')
  expect(usage.querySelector('.side-version-deltas')).toBeNull()
})

it('触发流程时列出该流程中无架构图卡片的阶段节点，并直链到各自视图', async () => {
  expect(sidePanel().querySelector('.stage-nodes')).toBeNull()
  await pickWorkflow('deployment-rollout')

  const links = [...sidePanel().querySelectorAll('.stage-nodes a')]
  expect(links.map(link => link.querySelector('.stage-node-title')?.textContent)).toEqual(['Deployment', '滚动更新状态推进', 'ReplicaSet'])
  expect(links.map(link => link.getAttribute('href'))).toEqual([
    '#topic/deployment-rollout?from=deployment',
    '#topic/deployment-rollout?from=rolling-update',
    '#topic/deployment-rollout?from=replicaset',
  ])
})

it('未触发工作流时不显示阶段节点段', async () => {
  await click(nodeButton('架构图', 'kubelet'))
  expect(sidePanel().querySelector('.stage-nodes')).toBeNull()
})
