export function isWideCharacter(character: string) {
  const code = character.codePointAt(0) ?? 0
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6)
  )
}

export function textWidth(text: string, fontSize: number, latinAdvance = 0.6) {
  let em = 0
  for (const character of text) em += isWideCharacter(character) ? 1 : latinAdvance
  return Math.ceil(em * fontSize)
}

export function roundUpToFour(value: number) {
  return Math.ceil(value / 4) * 4
}

export function hasHan(text: string) {
  for (const character of text) if (isWideCharacter(character)) return true
  return false
}
