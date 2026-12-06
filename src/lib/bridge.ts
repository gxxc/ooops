import { stripAnsi, type TerminalSize } from './terminal'

export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8787'
export const BRIDGE_TOKEN_STORAGE_KEY = 'ooops.bridge-token'
export const BRIDGE_URL_STORAGE_KEY = 'ooops.bridge-url'
export const BRIDGE_TOKEN_QUERY_PARAM = 'token'

export interface BridgeHost {
  readonly id: string
  readonly name: string
  readonly host: string
  readonly user: string
  readonly port: number
  readonly auth: string
  readonly hasPassword: boolean
  readonly hasKey: boolean
  readonly jumps: readonly string[]
  readonly description?: string
}

export interface BridgePing {
  readonly status: string
  readonly version: string
}

export type BridgeStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'probing' }
  | { readonly kind: 'online'; readonly version: string }
  | { readonly kind: 'offline'; readonly reason: string }

export interface BridgeDependencies {
  readonly fetchFn?: typeof fetch
  readonly webSocketFactory?: (url: string) => WebSocket
  readonly resolveUrl?: (url: string) => URL
}

export type TerminalState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'connecting'; readonly hostId: string }
  | { readonly kind: 'ready'; readonly hostId: string; readonly cols: number; readonly rows: number }
  | { readonly kind: 'closed'; readonly hostId: string; readonly code: number }
  | { readonly kind: 'error'; readonly hostId: string; readonly message: string }

export interface TerminalHandlers {
  readonly onOutput: (text: string) => void
  readonly onState: (state: TerminalState) => void
  readonly onNotice?: (message: string) => void
}

function resolveEndpoint(base: string, path: string, deps: BridgeDependencies): string {
  const raw = `${base.replace(/\/+$/, '')}${path}`
  try {
    const parsed = deps.resolveUrl ? deps.resolveUrl(raw) : new URL(raw)
    return parsed.toString()
  } catch {
    return raw
  }
}

function websocketUrl(base: string, path: string, deps: BridgeDependencies): string {
  const httpUrl = resolveEndpoint(base, path, deps)
  try {
    const parsed = deps.resolveUrl ? deps.resolveUrl(httpUrl) : new URL(httpUrl)
    parsed.protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:'
    return parsed.toString()
  } catch {
    return httpUrl.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:')
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string') {
      return (body as { error: string }).error
    }
  } catch {
  }
  return `HTTP ${response.status}`
}

export async function pingBridge(base: string, deps: BridgeDependencies = {}): Promise<BridgePing> {
  const fetchFn = deps.fetchFn ?? fetch
  const response = await fetchFn(resolveEndpoint(base, '/api/ping', deps), { method: 'GET' })
  if (!response.ok) throw new Error(await readError(response))
  const body: unknown = await response.json()
  if (!body || typeof body !== 'object' || typeof (body as BridgePing).status !== 'string') throw new Error('桥接响应格式不合法')
  const ping = body as BridgePing
  return { status: ping.status, version: typeof ping.version === 'string' ? ping.version : 'unknown' }
}

export async function fetchHosts(base: string, token: string, deps: BridgeDependencies = {}): Promise<BridgeHost[]> {
  const fetchFn = deps.fetchFn ?? fetch
  const response = await fetchFn(resolveEndpoint(base, '/api/hosts', deps), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (response.status === 401 || response.status === 403) throw new Error('Token 无效或来源被拒绝')
  if (!response.ok) throw new Error(await readError(response))
  const body: unknown = await response.json()
  const hosts = (body as { hosts?: unknown }).hosts
  if (!Array.isArray(hosts)) throw new Error('主机清单格式不合法')
  return hosts
    .filter((item): item is BridgeHost => Boolean(item) && typeof item === 'object' && typeof (item as BridgeHost).id === 'string')
    .map(item => ({
      id: item.id,
      name: typeof item.name === 'string' && item.name ? item.name : item.id,
      host: typeof item.host === 'string' ? item.host : '',
      user: typeof item.user === 'string' ? item.user : '',
      port: typeof item.port === 'number' ? item.port : 22,
      auth: typeof item.auth === 'string' ? item.auth : '',
      hasPassword: Boolean(item.hasPassword),
      hasKey: Boolean(item.hasKey),
      jumps: Array.isArray(item.jumps) ? item.jumps.filter((jump): jump is string => typeof jump === 'string') : [],
      description: typeof item.description === 'string' ? item.description : undefined,
    }))
}

export function storeBridgeToken(token: string, storage: Pick<Storage, 'setItem'> | undefined) {
  if (!storage) return
  try {
    if (token) storage.setItem(BRIDGE_TOKEN_STORAGE_KEY, token)
    else storage.setItem(BRIDGE_TOKEN_STORAGE_KEY, '')
  } catch {
  }
}

export function storeBridgeUrl(url: string, storage: Pick<Storage, 'setItem'> | undefined) {
  if (!storage) return
  try {
    storage.setItem(BRIDGE_URL_STORAGE_KEY, url)
  } catch {
  }
}

export interface TerminalSessionOptions {
  readonly baseUrl: string
  readonly token: string
  readonly hostId: string
  readonly size: TerminalSize
  readonly handlers: TerminalHandlers
  readonly deps?: BridgeDependencies
}

export interface TerminalSession {
  readonly sendInput: (data: string) => void
  readonly sendBinary: (data: Uint8Array) => void
  readonly sendCtrlC: () => void
  readonly resize: (size: TerminalSize) => void
  readonly close: () => void
  readonly isOpen: () => boolean
}

const CTRL_C = new Uint8Array([3])

export function openTerminalSession(options: TerminalSessionOptions): TerminalSession {
  const deps = options.deps ?? {}
  const factory = deps.webSocketFactory ?? ((url: string) => new WebSocket(url))
  const params = new URLSearchParams({
    host: options.hostId,
    cols: String(options.size.cols),
    rows: String(options.size.rows),
    [BRIDGE_TOKEN_QUERY_PARAM]: options.token,
  })
  const socket = factory(websocketUrl(options.baseUrl, `/ws/terminal?${params.toString()}`, deps))
  socket.binaryType = 'arraybuffer'
  const decoder = new TextDecoder()
  let opened = false
  let closed = false
  let pending = ''
  let lastSize = options.size

  const flush = (text: string) => {
    const combined = stripAnsi(pending + text)
    if (!combined) {
      pending = ''
      return
    }
    pending = ''
    options.handlers.onOutput(combined)
  }

  options.handlers.onState({ kind: 'connecting', hostId: options.hostId })

  socket.addEventListener('open', () => {
    opened = true
  })

  socket.addEventListener('message', event => {
    if (typeof event.data === 'string') {
      let message: { type?: unknown; message?: unknown; code?: unknown; cols?: unknown; rows?: unknown }
      try {
        message = JSON.parse(event.data)
      } catch {
        flush(event.data)
        return
      }
      switch (message.type) {
        case 'ready':
          options.handlers.onState({
            kind: 'ready',
            hostId: options.hostId,
            cols: typeof message.cols === 'number' ? message.cols : lastSize.cols,
            rows: typeof message.rows === 'number' ? message.rows : lastSize.rows,
          })
          return
        case 'error': {
          const text = typeof message.message === 'string' ? message.message : '桥接返回未知错误'
          options.handlers.onState({ kind: 'error', hostId: options.hostId, message: text })
          options.handlers.onOutput(`\n[错误] ${text}\n`)
          return
        }
        case 'exit': {
          const code = typeof message.code === 'number' ? message.code : 0
          options.handlers.onState({ kind: 'closed', hostId: options.hostId, code })
          options.handlers.onOutput(`\n[会话结束，退出码 ${code}]\n`)
          return
        }
        case 'pong':
          return
        default:
          flush(event.data)
      }
      return
    }
    if (event.data instanceof ArrayBuffer) {
      flush(decoder.decode(new Uint8Array(event.data), { stream: true }))
      return
    }
    if (event.data instanceof Uint8Array) flush(decoder.decode(event.data, { stream: true }))
  })

  socket.addEventListener('close', event => {
    closed = true
    pending = ''
    if (event.code === 1000) return
    options.handlers.onState({ kind: 'error', hostId: options.hostId, message: '连接已断开，可点击重连' })
    options.handlers.onNotice?.('终端连接已断开')
  })

  socket.addEventListener('error', () => {
    if (closed) return
    options.handlers.onState({ kind: 'error', hostId: options.hostId, message: '无法连接终端桥接' })
  })

  const sendText = (payload: unknown) => {
    if (socket.readyState !== 1) return
    socket.send(JSON.stringify(payload))
  }

  return {
    sendInput: (data: string) => {
      if (!data || socket.readyState !== 1) return
      socket.send(new TextEncoder().encode(data))
    },
    sendBinary: (data: Uint8Array) => {
      if (socket.readyState !== 1) return
      socket.send(data)
    },
    sendCtrlC: () => {
      if (socket.readyState !== 1) return
      socket.send(CTRL_C)
    },
    resize: (size: TerminalSize) => {
      lastSize = size
      sendText({ type: 'resize', cols: size.cols, rows: size.rows })
    },
    close: () => {
      closed = true
      try {
        socket.close(1000, 'client closed')
      } catch {
      }
    },
    isOpen: () => opened && !closed && socket.readyState === 1,
  }
}
