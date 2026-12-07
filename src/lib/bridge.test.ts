import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_BRIDGE_URL,
  fetchHosts,
  openTerminalSession,
  pingBridge,
  type TerminalState,
} from './bridge'
import { clampTerminalSize, sanitizeCommand, stripAnsi } from './terminal'

class FakeSocket {
  binaryType = ''
  readyState = 0
  sent: unknown[] = []
  private listeners: Record<string, Array<(event: unknown) => void>> = {}
  addEventListener(type: string, handler: (event: unknown) => void) {
    this.listeners[type] = [...(this.listeners[type] ?? []), handler]
  }
  emit(type: string, event: unknown) {
    for (const handler of this.listeners[type] ?? []) handler(event)
  }
  send(data: unknown) {
    this.sent.push(data)
  }
  close(code = 1000) {
    this.readyState = 3
    this.emit('close', { code })
  }
  open() {
    this.readyState = 1
    this.emit('open', {})
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('bridge probe and hosts', () => {
  it('pings without a token', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ status: 'ok', version: '0.1.0' }))
    const ping = await pingBridge(DEFAULT_BRIDGE_URL, { fetchFn: fetchFn as unknown as typeof fetch })
    expect(ping).toEqual({ status: 'ok', version: '0.1.0' })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/ping')
    expect((init.headers as Record<string, string> | undefined)?.Authorization).toBeUndefined()
  })

  it('reports offline when the bridge is unreachable', async () => {
    const fetchFn = vi.fn(async () => { throw new Error('refused') })
    await expect(pingBridge(DEFAULT_BRIDGE_URL, { fetchFn: fetchFn as unknown as typeof fetch })).rejects.toThrow()
  })

  it('sends a bearer token when listing hosts', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ hosts: [{ id: 'lab', name: 'lab', host: '10.0.0.2', user: 'root', port: 22, auth: 'key', hasPassword: false, hasKey: true, jumps: [] }] }))
    const hosts = await fetchHosts(DEFAULT_BRIDGE_URL, 'secret-token', { fetchFn: fetchFn as unknown as typeof fetch })
    expect(hosts).toHaveLength(1)
    expect(hosts[0].id).toBe('lab')
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token')
  })

  it('surfaces a readable error for a rejected token', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: 'unauthorized' }, 401))
    await expect(fetchHosts(DEFAULT_BRIDGE_URL, 'bad', { fetchFn: fetchFn as unknown as typeof fetch })).rejects.toThrow('Token 无效或来源被拒绝')
  })

})

describe('terminal session protocol', () => {
  const size = { cols: 80, rows: 24 }

  function setup() {
    const socket = new FakeSocket()
    const states: TerminalState[] = []
    const output: string[] = []
    const session = openTerminalSession({
      baseUrl: DEFAULT_BRIDGE_URL,
      token: 'tok',
      hostId: 'lab',
      size,
      handlers: { onOutput: text => output.push(text), onState: state => states.push(state) },
      deps: { webSocketFactory: () => socket as unknown as WebSocket },
    })
    return { socket, session, states, output }
  }

  it('opens a websocket carrying host, size and token', () => {
    const { socket, states } = setup()
    expect(socket.binaryType).toBe('arraybuffer')
    expect(states[0]).toEqual({ kind: 'connecting', hostId: 'lab' })
  })

  it('tracks ready, binary output and exit frames', () => {
    const { socket, states, output } = setup()
    socket.open()
    socket.emit('message', { data: JSON.stringify({ type: 'ready', host: 'lab', cols: 100, rows: 30 }) })
    expect(states.at(-1)).toEqual({ kind: 'ready', hostId: 'lab', cols: 100, rows: 30 })
    socket.emit('message', { data: new TextEncoder().encode('\u001B[32mok\u001B[0m\n').buffer })
    expect(output.join('')).toContain('ok')
    expect(output.join('')).not.toContain('\u001B')
    socket.emit('message', { data: JSON.stringify({ type: 'exit', code: 0 }) })
    expect(states.at(-1)).toEqual({ kind: 'closed', hostId: 'lab', code: 0 })
  })

  it('surfaces an error frame as state and output', () => {
    const { socket, states, output } = setup()
    socket.open()
    socket.emit('message', { data: JSON.stringify({ type: 'error', message: 'host not found' }) })
    expect(states.at(-1)).toEqual({ kind: 'error', hostId: 'lab', message: 'host not found' })
    expect(output.join('')).toContain('host not found')
  })

  it('sends stdin as binary, ctrl+c as 0x03 and resize as text', () => {
    const { socket, session } = setup()
    socket.open()
    session.sendInput('ls\n')
    session.sendCtrlC()
    session.resize({ cols: 120, rows: 40 })
    const bytes = socket.sent[0] as Uint8Array
    expect(new TextDecoder().decode(bytes)).toBe('ls\n')
    expect(Array.from(socket.sent[1] as Uint8Array)).toEqual([3])
    expect(socket.sent[2]).toBe(JSON.stringify({ type: 'resize', cols: 120, rows: 40 }))
  })

  it('does not send when the socket is not open', () => {
    const { socket, session } = setup()
    session.sendInput('ls')
    session.sendCtrlC()
    expect(socket.sent).toHaveLength(0)
    expect(session.isOpen()).toBe(false)
  })

  it('reports an abnormal close as a reconnectable error', () => {
    const { socket, states } = setup()
    socket.open()
    socket.close(1006)
    expect(states.at(-1)).toEqual({ kind: 'error', hostId: 'lab', message: '连接已断开，可点击重连' })
  })
})

describe('terminal helpers', () => {
  it('strips ansi sequences and control characters', () => {
    expect(stripAnsi('\u001B[1;31mred\u001B[0m\r\n')).toBe('red\n')
  })

  it('redacts secrets before they reach command history', () => {
    expect(sanitizeCommand('kubectl get pod --token=abc123')).toBe('kubectl get pod --token=***')
    expect(sanitizeCommand('sshpass -p hunter2 ssh root@host')).toBe('sshpass -p *** ssh root@host')
    expect(sanitizeCommand('curl -H "Authorization: Bearer eyJhbGci" https://x')).toBe('curl -H "Authorization: Bearer ***" https://x')
    expect(sanitizeCommand('export API_KEY=topsecret')).toBe('export API_KEY=***')
  })

  it('redacts secrets in real kubectl and helm forms', () => {
    expect(sanitizeCommand('kubectl create secret generic db --from-literal=password=hunter2')).toBe('kubectl create secret generic db --from-literal=password=***')
    expect(sanitizeCommand('kubectl create secret docker-registry x --docker-password=hunter2')).toBe('kubectl create secret docker-registry x --docker-password=***')
    expect(sanitizeCommand('helm upgrade db ./chart --set db.password=hunter2')).toBe('helm upgrade db ./chart --set db.password=***')
    expect(sanitizeCommand('kubectl create secret generic db --from-literal=username=admin')).toBe('kubectl create secret generic db --from-literal=username=admin')
  })

  it('drops commands that embed a private key', () => {
    expect(sanitizeCommand('echo "-----BEGIN PRIVATE KEY-----"')).toBeNull()
  })

  it('keeps plain kubectl commands untouched', () => {
    expect(sanitizeCommand('kubectl describe pod demo')).toBe('kubectl describe pod demo')
  })

  it('clamps terminal size into a sane range', () => {
    expect(clampTerminalSize(0, 0)).toEqual({ cols: 80, rows: 24 })
    expect(clampTerminalSize(10, 10)).toEqual({ cols: 20, rows: 5 })
  })
})
