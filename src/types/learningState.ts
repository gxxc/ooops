export const LEARNING_STATE_VERSION = 1
export const LEARNING_STATE_STORAGE_KEY = 'ooops.learning-state'

export const MASTERY_STATES = ['unlearned', 'learning', 'mastered'] as const
export type MasteryState = typeof MASTERY_STATES[number]
export type Theme = 'dark' | 'light'

export interface CommandHistoryEntry {
  readonly topicId: string
  readonly command: string
  readonly timestamp: string
}

export interface LearningState {
  readonly version: typeof LEARNING_STATE_VERSION
  readonly mastery: Readonly<Record<string, MasteryState>>
  readonly ckaChecklist: Readonly<Record<string, Readonly<Record<string, boolean>>>>
  readonly selfCheckAnswers: Readonly<Record<string, Readonly<Record<string, string>>>>
  readonly notes: Readonly<Record<string, string>>
  readonly commandHistory: readonly CommandHistoryEntry[]
  readonly theme: Theme
}
