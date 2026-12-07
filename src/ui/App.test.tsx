import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { resetManualTopicViews } from './taskLens'

let root: ReturnType<typeof createRoot>
let container: HTMLDivElement

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
  resetManualTopicViews()
  window.localStorage.clear()
  window.location.hash = ''
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<App />))
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

async function click(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

function modeButton(label: string) {
  const button = [...container.querySelectorAll('.topbar .mode-switcher button')].find(item => item.textContent === label)
  if (!button) throw new Error(`顶栏缺少模式按钮 ${label}`)
  return button
}

function activeTab() {
  return container.querySelector('.topic-tabs button.active')?.textContent
}

it('全页面只保留顶栏一个模式切换器', () => {
  expect(container.querySelectorAll('.mode-switcher').length).toBe(1)
  expect(container.querySelector('.workbench-toolbar .mode-switcher')).toBeNull()
})

it.each([
  ['学习模式', 'wire-prerequisite', '机制原理'],
  ['故障排查模式', 'wire-failure-propagation', '生产运维'],
  ['CKA 冲刺模式', 'wire-runtime-flow', 'CKA 实战'],
])('%s 同时决定图上高亮边类型与专题进入视图', async (label, wireClass, viewLabel) => {
  await click(modeButton(label))
  expect(container.querySelector('svg .architecture-wire.hot')?.classList.contains(wireClass)).toBe(true)
  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '专题')!)
  expect(activeTab()).toBe(viewLabel)
})

it('节点 topicView 优先于模式映射', async () => {
  window.location.hash = '#node/kubelet'
  await act(async () => window.dispatchEvent(new HashChangeEvent('hashchange')))
  expect(container.querySelector('svg .architecture-wire.hot')?.classList.contains('wire-prerequisite')).toBe(true)
  const topicLink = container.querySelector('[aria-label="专题摘要"] a')
  expect(topicLink?.getAttribute('href')).toContain('from=kubelet')
  await click(topicLink!)
  expect(activeTab()).toBe('生产运维')
})

it('手动切换专题视图后，后续模式切换不再覆盖', async () => {
  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '专题')!)
  const ckaTab = [...container.querySelectorAll('.topic-tabs button')].find(item => item.textContent === 'CKA 实战')
  await click(ckaTab!)
  expect(activeTab()).toBe('CKA 实战')

  await click(modeButton('故障排查模式'))
  expect(activeTab()).toBe('CKA 实战')
  await click(modeButton('学习模式'))
  expect(activeTab()).toBe('CKA 实战')
})

it('专题页手动切换视图会写进 hash，刷新后仍保持', async () => {
  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '专题')!)
  await click([...container.querySelectorAll('.topic-tabs button')].find(item => item.textContent === '生产运维')!)
  expect(window.location.hash).toContain('/operations')

  await act(async () => root.unmount())
  root = createRoot(container)
  await act(async () => root.render(<App />))
  expect(activeTab()).toBe('生产运维')
})

it('手动接管标记跨专题 key 重置保留', async () => {
  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '专题')!)
  const operationsTab = [...container.querySelectorAll('.topic-tabs button')].find(item => item.textContent === '生产运维')
  await click(operationsTab!)
  expect(activeTab()).toBe('生产运维')

  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '工作台')!)
  await click(modeButton('CKA 冲刺模式'))
  await click([...container.querySelectorAll('.topbar .top-link')].find(item => item.textContent === '专题')!)
  expect(activeTab()).toBe('生产运维')
})
