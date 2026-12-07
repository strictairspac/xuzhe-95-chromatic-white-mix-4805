export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone; color?: string; filled?: boolean }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'

/** 演算与当前灰卡读数的一致状态 */
export type RunStatus = 'current' | 'stale' | 'superseded'
/** 交接凭证的可用状态 */
export type HandoffStatus = 'valid' | 'pending' | 'archived'

export type ReadingChange = { field: string; label: string; before: InputValue; after: InputValue }

/** 一次灰卡读数更正或记录删除的留痕 */
export type Correction = {
  id: string
  at: string
  itemId: string
  itemName: string
  reason: '灰卡读数更正' | '记录删除'
  changes: ReadingChange[]
  /** 被本次更正波及、需要复核的演算 */
  runIds: string[]
  /** 本次更正触发或复用的重算演算（同一更正只保留一份） */
  rerunIds: string[]
}

export type Snapshot = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  inputs: string[]
  /** 参与演算的灰卡记录 ID，用于读数指纹比对 */
  inputIds: string[]
  /** 演算时刻输入读数的指纹，与当前读数指纹一致才可交接 */
  inputFingerprint: string
  status: RunStatus
  result: Result
  /** 若为重算演算，指向被取代的原演算 */
  rerunOf?: string
  /** 触发本次重算的更正记录 */
  correctionId?: string
}

export type Handoff = {
  runId: string
  at: string
  note: string
  status: HandoffStatus
  /** 被新凭证替代而归档的时间 */
  archivedAt?: string
  /** 替代本凭证的新演算 ID */
  replacedByRunId?: string
  /** 导致凭证暂停使用的更正记录 */
  correctionId?: string
}

export type State = {
  schema: number
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  corrections: Correction[]
  role: Role
}
