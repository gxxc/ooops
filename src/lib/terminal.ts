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

const SECRET_FLAG = /(\s--?(?:password|passwd|token|secret|api[-_]?key|private[-_]?key)(?:=|\s+))("[^"]*"|'[^']*'|\S+)/gi
const ASSIGNMENT = /(^|\s)([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("[^"]*"|'[^']*'|\S+)/g
const SECRET_NAME = /(?:PASSWORD|PASSWD|TOKEN|SECRET|API[-_]?KEY|PRIVATE[-_]?KEY|CREDENTIAL)/i
const DOTTED_SECRET = /((?:[A-Za-z_][A-Za-z0-9_-]*\.)*(?:password|passwd|token|secret|api[-_]?key|private[-_]?key|credential))\s*=\s*("[^"]*"|'[^']*'|\S+)/gi
const LITERAL_SECRET = /(--from-literal[=\s]+)([A-Za-z_][A-Za-z0-9_.-]*)(=)("[^"]*"|'[^']*'|\S+)/gi
const SSHPASS = /(\bsshpass\s+-p\s*)("[^"]*"|'[^']*'|\S+)/gi
const BEARER = /(\bBearer\s+)[\w.~+/=-]+/gi
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s]+)(@)/gi

export function sanitizeCommand(command: string): string | null {
  if (/PRIVATE\s+KEY/i.test(command)) return null
  const sanitized = command
    .replace(SECRET_FLAG, '$1***')
    .replace(LITERAL_SECRET, (match, lead: string, name: string, eq: string) => SECRET_NAME.test(name) ? `${lead}${name}${eq}***` : match)
    .replace(DOTTED_SECRET, (match, name: string) => SECRET_NAME.test(name) ? `${name}=***` : match)
    .replace(ASSIGNMENT, (match, lead: string, name: string) => SECRET_NAME.test(name) ? `${lead}${name}=***` : match)
    .replace(SSHPASS, '$1***')
    .replace(BEARER, '$1***')
    .replace(URL_CREDENTIALS, '$1***$3')
    .trim()
  return sanitized.length > 0 ? sanitized : null
}

export function clampTerminalSize(width: number, height: number): TerminalSize {
  const cols = width > 0 ? Math.min(300, Math.max(20, Math.floor(width / 7.2))) : 80
  const rows = height > 0 ? Math.min(100, Math.max(5, Math.floor(height / 16))) : 24
  return { cols, rows }
}

export const MAX_COMMAND_HISTORY = 1000
