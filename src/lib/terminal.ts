export interface TerminalSize {
  readonly cols: number
  readonly rows: number
}

const ANSI_SEQUENCE = /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

export function stripAnsi(text: string): string {
  return text
    .replace(ANSI_SEQUENCE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '')
    .replace(CONTROL_CHARS, '')
}

export function sanitizeCommand(command: string): string | null {
  const trimmed = command.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function clampTerminalSize(width: number, height: number): TerminalSize {
  const cols = width > 0 ? Math.min(300, Math.max(20, Math.floor(width / 7.2))) : 80
  const rows = height > 0 ? Math.min(100, Math.max(5, Math.floor(height / 16))) : 24
  return { cols, rows }
}

export const MAX_COMMAND_HISTORY = 1000
