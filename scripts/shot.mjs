#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
]

function parseArgs(argv) {
  const args = { url: 'http://127.0.0.1:4173/', out: 'shot.png', theme: '', width: 1640, height: 1000, wait: 2500, click: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i]?.replace(/^--/, '')
    const value = argv[i + 1]
    if (!key || value === undefined) continue
    if (key === 'width' || key === 'height' || key === 'wait') args[key] = Number(value)
    else args[key] = value
    i += 1
  }
  return args
}

function findEdge() {
  for (const candidate of EDGE_CANDIDATES) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error('Edge not found; set EDGE_PATH env var')
}

async function waitForEndpoint(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return (await response.json()).webSocketDebuggerUrl
    } catch {
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('CDP endpoint did not come up')
}

function createSession(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl)
  let nextId = 1
  const pending = new Map()
  const events = []
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      const { resolve: done, reject: fail } = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) fail(new Error(message.error.message))
      else done(message.result)
      return
    }
    events.push(message)
  })
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    const id = nextId
    nextId += 1
    pending.set(id, { resolve: done, reject: fail })
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
  })
  const ready = new Promise((done, fail) => {
    socket.addEventListener('open', done)
    socket.addEventListener('error', () => fail(new Error('CDP socket failed')))
  })
  return { socket, send, ready, events }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const port = 9300 + Math.floor(Math.random() * 500)
  const profile = mkdtempSync(join(tmpdir(), 'ooops-shot-'))
  const edgePath = process.env.EDGE_PATH ?? findEdge()
  const browser = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    `--window-size=${args.width},${args.height}`, 'about:blank',
  ], { stdio: 'ignore' })

  try {
    const webSocketUrl = await waitForEndpoint(port)
    const { socket, send, ready } = createSession(webSocketUrl)
    await ready
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    await send('Page.enable', {}, sessionId)
    await send('Runtime.enable', {}, sessionId)
    await send('Emulation.setDeviceMetricsOverride', { width: args.width, height: args.height, deviceScaleFactor: 1, mobile: false }, sessionId)
    if (args.theme) {
      const state = JSON.stringify({ version: 1, mastery: {}, ckaChecklist: {}, selfCheckAnswers: {}, notes: {}, commandHistory: [], theme: args.theme })
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `try{localStorage.setItem('ooops.learning-state', ${JSON.stringify(state)})}catch(e){}`,
      }, sessionId)
    }
    await send('Page.navigate', { url: args.url }, sessionId)
    await new Promise(resolve => setTimeout(resolve, args.wait))
    if (args.click) {
      const clicked = await send('Runtime.evaluate', {
        expression: `(() => { const el = document.querySelector(${JSON.stringify(args.click)}); if (!el) return 'missing'; el.click(); return 'clicked'; })()`,
        returnByValue: true,
      }, sessionId)
      console.log(`click ${args.click}: ${clicked.result?.value}`)
      await new Promise(resolve => setTimeout(resolve, 600))
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId)
    writeFileSync(resolve(args.out), Buffer.from(data, 'base64'))
    console.log(`wrote ${args.out} (${args.theme || 'default'} theme)`)
    socket.close()
  } finally {
    browser.kill()
    await new Promise(resolve => setTimeout(resolve, 300))
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {
    }
  }
}

main().catch(error => {
  console.error(error.message)
  process.exit(1)
})
