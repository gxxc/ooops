import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SimulatorPanel } from './SimulatorPanel'

afterEach(cleanup)

describe('SimulatorPanel', () => {
  it('binds a node by default and reports the scheduling event', () => {
    render(<SimulatorPanel />)
    expect(screen.getByText(/Successfully assigned web to/)).toBeTruthy()
  })

  it('recomputes scheduling when the pod resource request changes', () => {
    render(<SimulatorPanel />)
    expect(screen.getByText(/Successfully assigned web to/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('CPU 请求 (m)'), { target: { value: '8000' } })
    expect(screen.getByText(/0\/3 nodes are available/)).toBeTruthy()
  })

  it('blocks on untolerated taint until the toleration is enabled', () => {
    render(<SimulatorPanel />)
    const taintRow = screen.getByText('node-c').closest('tr')
    expect(taintRow?.className).toContain('infeasible')
    fireEvent.click(screen.getByLabelText(/容忍 dedicated=gpu:NoSchedule/))
    expect(screen.getByText('node-c').closest('tr')?.className).not.toContain('infeasible')
  })

  it('switches to rollout steps and reacts to probe failure', () => {
    render(<SimulatorPanel defaultMode="rollout" />)
    expect(screen.getByText('滚动更新收敛完成')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('新 Pod 探针失败'))
    expect(screen.getByText('滚动更新被阻塞')).toBeTruthy()
  })
})
