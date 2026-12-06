import { Validator } from '@cfworker/json-schema'
import { useEffect, useState } from 'react'
import { LEARNING_STATE_STORAGE_KEY, LEARNING_STATE_VERSION, type LearningState } from '../types/learningState'
import schema from './learningState.schema.json'

const validator = new Validator(schema as Record<string, unknown>, '2020-12')

export const MAX_LEARNING_STATE_BYTES = 5 * 1024 * 1024

export function emptyLearningState(): LearningState {
  return {
    version: LEARNING_STATE_VERSION,
    mastery: {},
    ckaChecklist: {},
    selfCheckAnswers: {},
    notes: {},
    commandHistory: [],
    theme: 'dark',
  }
}

export function importLearningState(text: string): LearningState {
  if (new TextEncoder().encode(text).length > MAX_LEARNING_STATE_BYTES) {
    throw new Error('学习状态文件超过 5 MiB')
  }
  const parsed: unknown = JSON.parse(text)
  if (!validator.validate(parsed).valid) throw new Error('学习状态格式或版本不符合要求')
  return parsed as LearningState
}

export function exportLearningState(state: LearningState): string {
  return JSON.stringify(state)
}

export function loadLearningState(storage: Pick<Storage, 'getItem'>): LearningState {
  try {
    const saved = storage.getItem(LEARNING_STATE_STORAGE_KEY)
    return saved === null ? emptyLearningState() : importLearningState(saved)
  } catch {
    return emptyLearningState()
  }
}

export function saveLearningState(storage: Pick<Storage, 'setItem'>, state: LearningState): boolean {
  try {
    const serialized = exportLearningState(state)
    if (new TextEncoder().encode(serialized).length > MAX_LEARNING_STATE_BYTES) return false
    storage.setItem(LEARNING_STATE_STORAGE_KEY, serialized)
    return true
  } catch {
    return false
  }
}

export function useLearningState() {
  const [state, setState] = useState<LearningState>(() => loadLearningState(window.localStorage))
  const [persistenceError, setPersistenceError] = useState(false)

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme
    setPersistenceError(!saveLearningState(window.localStorage, state))
  }, [state])

  const updateState = (update: (previous: LearningState) => LearningState) => setState(previous => update(previous))
  const importText = (text: string) => {
    const imported = importLearningState(text)
    setState(imported)
    return imported
  }
  const exportText = () => exportLearningState(state)

  return { state, updateState, importText, exportText, persistenceError }
}
