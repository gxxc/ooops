import type { SelfCheck } from '../types/knowledge'

export function gradeSelfCheck(check: SelfCheck, selectedId?: string) {
  if (!check.options.some(option => option.id === selectedId)) return null
  const correctOption = check.options.find(option => option.id === check.answerId)
  if (!correctOption) return null

  return {
    correct: selectedId === check.answerId,
    correctOption: correctOption.text,
    explanation: check.explanation,
  }
}
