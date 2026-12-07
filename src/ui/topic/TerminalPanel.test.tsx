import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TerminalPanel } from './TerminalPanel'

afterEach(cleanup)

function offlineDeps() {
  return { fetchFn: vi.fn(async () => { throw new Error('refused') }) as unknown as typeof fetch }
}

describe('TerminalPanel offline degradation', () => {
  it('reports the simulated banner when the bridge is unreachable', async () => {
    render(<TerminalPanel topicId="pod-lifecycle" onCommand={() => {}} deps={offlineDeps()} />)
    await waitFor(() => expect(screen.getByText(/未连接真实集群/)).toBeTruthy())
  })

  it('answers a command locally and records it when not connected', async () => {
    const recorded: string[] = []
    render(<TerminalPanel topicId="pod-lifecycle" onCommand={entry => recorded.push(entry.command)} deps={offlineDeps()} initialLines={[]} />)
    await waitFor(() => expect(screen.getByText(/未连接真实集群/)).toBeTruthy())
    const input = screen.getByLabelText('专题终端命令')
    fireEvent.change(input, { target: { value: 'kubectl get pod' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    await waitFor(() => expect(screen.getByText(/模拟应答/)).toBeTruthy())
    expect(recorded).toEqual(['kubectl get pod'])
  })

  it('records the command verbatim so it can be replayed', async () => {
    const recorded: string[] = []
    render(<TerminalPanel topicId="pod-lifecycle" onCommand={entry => recorded.push(entry.command)} deps={offlineDeps()} />)
    await waitFor(() => expect(screen.getByText(/未连接真实集群/)).toBeTruthy())
    const input = screen.getByLabelText('专题终端命令')
    fireEvent.change(input, { target: { value: 'kubectl create secret generic db --from-literal=password=hunter2' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    await waitFor(() => expect(recorded).toHaveLength(1))
    expect(recorded[0]).toBe('kubectl create secret generic db --from-literal=password=hunter2')
  })

  it('keeps the connect button disabled without a token', async () => {
    render(<TerminalPanel topicId="pod-lifecycle" onCommand={() => {}} deps={offlineDeps()} />)
    await waitFor(() => expect(screen.getByText(/未连接真实集群/)).toBeTruthy())
    expect((screen.getByRole('button', { name: '连接' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
