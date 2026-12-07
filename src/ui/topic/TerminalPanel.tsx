import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_BRIDGE_URL,
  fetchHosts,
  openTerminalSession,
  pingBridge,
  type BridgeDependencies,
  type BridgeHost,
  type BridgeStatus,
  type TerminalSession,
  type TerminalState,
} from '../../lib/bridge'
import { clampTerminalSize, sanitizeCommand, type TerminalSize } from '../../lib/terminal'
import type { CommandHistoryEntry } from '../../types/learningState'

export interface TerminalPanelProps {
  readonly topicId: string
  readonly onCommand: (entry: CommandHistoryEntry) => void
  readonly deps?: BridgeDependencies
  readonly initialLines?: readonly string[]
}

const FALLBACK_LINES = ['专题终端已启动，当前为客户端模拟应答。']

export function TerminalPanel({ topicId, onCommand, deps, initialLines = FALLBACK_LINES }: TerminalPanelProps) {
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BRIDGE_URL)
  const [token, setToken] = useState('')
  const [status, setStatus] = useState<BridgeStatus>({ kind: 'idle' })
  const [hosts, setHosts] = useState<readonly BridgeHost[]>([])
  const [hostId, setHostId] = useState('')
  const [terminalState, setTerminalState] = useState<TerminalState>({ kind: 'idle' })
  const [lines, setLines] = useState<readonly string[]>(initialLines)
  const [input, setInput] = useState('')
  const [notice, setNotice] = useState('')
  const [size, setSize] = useState<TerminalSize>({ cols: 80, rows: 24 })
  const sessionRef = useRef<TerminalSession | null>(null)
  const consoleRef = useRef<HTMLDivElement | null>(null)
  const connected = terminalState.kind === 'ready' || terminalState.kind === 'connecting'

  const append = useCallback((text: string) => {
    setLines(previous => {
      const next = [...previous]
      const chunks = text.split('\n')
      next[next.length - 1] = `${next[next.length - 1] ?? ''}${chunks[0] ?? ''}`
      next.push(...chunks.slice(1))
      return next.slice(-500)
    })
  }, [])

  const record = useCallback((command: string) => {
    const sanitized = sanitizeCommand(command)
    if (!sanitized) return
    onCommand({ topicId, command: sanitized, timestamp: new Date().toISOString() })
  }, [onCommand, topicId])

  const closeSession = useCallback(() => {
    sessionRef.current?.close()
    sessionRef.current = null
    setTerminalState({ kind: 'idle' })
  }, [])

  const probe = useCallback(async () => {
    setStatus({ kind: 'probing' })
    try {
      const ping = await pingBridge(baseUrl, deps)
      setStatus({ kind: 'online', version: ping.version })
      setNotice('')
      return true
    } catch {
      setStatus({ kind: 'offline', reason: '未探测到桥接，已降级为模拟终端' })
      return false
    }
  }, [baseUrl, deps])

  useEffect(() => {
    void probe()
  }, [probe])

  useEffect(() => () => {
    sessionRef.current?.close()
    sessionRef.current = null
  }, [])

  useEffect(() => {
    const node = consoleRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect
      if (!rect) return
      const next = clampTerminalSize(rect.width, rect.height)
      setSize(previous => previous.cols === next.cols && previous.rows === next.rows ? previous : next)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (terminalState.kind === 'ready') sessionRef.current?.resize(size)
  }, [size, terminalState.kind])

  const loadHosts = useCallback(async () => {
    if (!token) {
      setNotice('请先输入桥接 Token')
      return
    }
    try {
      const list = await fetchHosts(baseUrl, token, deps)
      setHosts(list)
      setHostId(previous => list.some(host => host.id === previous) ? previous : list[0]?.id ?? '')
      setNotice(list.length === 0 ? '桥接未配置任何主机' : '')
    } catch (error) {
      setHosts([])
      setNotice(error instanceof Error ? error.message : '读取主机清单失败')
    }
  }, [baseUrl, deps, token])

  const connect = useCallback(async () => {
    if (!hostId) {
      setNotice('请先选择主机')
      return
    }
    closeSession()
    sessionRef.current = openTerminalSession({
      baseUrl,
      token,
      hostId,
      size,
      deps,
      handlers: {
        onOutput: append,
        onState: setTerminalState,
        onNotice: setNotice,
      },
    })
  }, [append, baseUrl, closeSession, deps, hostId, size, token])

  const switchHost = useCallback((nextHostId: string) => {
    setHostId(nextHostId)
    if (!sessionRef.current) return
    closeSession()
    sessionRef.current = openTerminalSession({
      baseUrl,
      token,
      hostId: nextHostId,
      size,
      deps,
      handlers: { onOutput: append, onState: setTerminalState, onNotice: setNotice },
    })
  }, [append, baseUrl, closeSession, deps, size, token])

  const submit = () => {
    const command = input.trim()
    if (!command) return
    record(command)
    if (sessionRef.current?.isOpen()) {
      sessionRef.current.sendInput(`${command}\n`)
    } else {
      const response = command.startsWith('kubectl') ? '模拟应答：未连接真实集群，命令未发送。' : '模拟应答：仅支持 kubectl 命令预览。'
      append(`$ ${command}\n${response}\n`)
    }
    setInput('')
  }

  const statusLabel = useMemo(() => {
    if (terminalState.kind === 'error') return `连接异常 · ${terminalState.message}`
    if (terminalState.kind === 'closed') return `会话已结束 · 退出码 ${terminalState.code}`
    if (terminalState.kind === 'ready') return `已连接主机 · ${hostId}`
    if (terminalState.kind === 'connecting') return `正在连接 ${hostId}…`
    if (status.kind === 'probing') return '探测桥接中…'
    if (status.kind === 'online') return `桥接在线 · v${status.version}`
    if (status.kind === 'offline') return '模拟环境 · 未连接真实集群'
    return '模拟环境 · 未连接真实集群'
  }, [hostId, status, terminalState])

  const online = status.kind === 'online'

  return <div className="terminal-console">
      <div className={online ? 'terminal-banner is-online' : 'terminal-banner'}>{statusLabel}</div>
      <div className="terminal-controls">
        <label>桥接地址<input value={baseUrl} onChange={event => setBaseUrl(event.target.value)} aria-label="桥接地址" /></label>
        <label>Token<input type="password" value={token} onChange={event => setToken(event.target.value)} aria-label="桥接 Token" placeholder="启动桥接时打印的一次性 Token" /></label>
        <label>主机<select value={hostId} onChange={event => switchHost(event.target.value)} aria-label="主机选择" disabled={hosts.length === 0}>{hosts.length === 0 ? <option value="">无主机</option> : hosts.map(host => <option key={host.id} value={host.id}>{host.name}</option>)}</select></label>
        <div className="terminal-actions">
          <button type="button" onClick={() => void probe()}>重新探测</button>
          <button type="button" onClick={() => void loadHosts()} disabled={!online}>读取主机</button>
          {connected ? <button type="button" onClick={closeSession}>断开</button> : <button type="button" onClick={() => void connect()} disabled={!online || !token || !hostId}>连接</button>}
        </div>
      </div>
      {notice && <div className="terminal-notice" role="status">{notice}</div>}
      <div className="terminal-lines" aria-live="polite" ref={consoleRef}>{lines.map((line, index) => <div key={`${index}-${line}`} className={line.startsWith('$') ? 'terminal-command' : ''}>{line}</div>)}</div>
      <form className="terminal-prompt" onSubmit={event => { event.preventDefault(); submit() }}>
        <span>$</span>
        <input value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.ctrlKey && event.key.toLowerCase() === 'c' && sessionRef.current?.isOpen()) { event.preventDefault(); sessionRef.current.sendCtrlC() } }} placeholder="输入 kubectl 命令" aria-label="专题终端命令" />
      </form>
  </div>
}
