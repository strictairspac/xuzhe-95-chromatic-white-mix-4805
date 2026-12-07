import { fields } from '../domain/records'
import type { InputValue, Item, ReadingChange, Snapshot } from './types'

export const readingFieldKeys = fields.map(field => field.key)
const fieldLabel = new Map(fields.map(field => [field.key, field.label]))

/** 稳定的 32 位 FNV-1a 哈希，用于判断演算输入读数是否与当前记录一致 */
export function hashText(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/** 按记录 ID 排序后拼接读数，保证同一批读数得到同一指纹 */
export function readingsFingerprint(items: Pick<Item, 'id' | 'values'>[]): string {
  const ordered = [...items].sort((a, b) => a.id.localeCompare(b.id))
  const text = ordered.map(item => {
    const values = readingFieldKeys.map(key => `${key}=${String(item.values[key] ?? '')}`).join('|')
    return `${item.id}[${values}]`
  }).join(';')
  return hashText(text)
}

export function fingerprintForRun(stateItems: Item[], inputIds: string[]): string {
  const items = stateItems.filter(item => inputIds.includes(item.id))
  if (items.length !== inputIds.length) return ''
  return readingsFingerprint(items)
}

/** 演算是否仍与当前读数相符：记录齐全且指纹一致，并且没有被新演算取代 */
export function runIsCurrent(run: Snapshot, stateItems: Item[]): boolean {
  if (run.status === 'superseded') return false
  if (!run.inputIds.length || !run.inputFingerprint) return false
  return fingerprintForRun(stateItems, run.inputIds) === run.inputFingerprint
}

/** 比较两份读数，返回真正发生变化的数值字段 */
export function diffReadings(before: Item, after: Item): ReadingChange[] {
  return readingFieldKeys.flatMap(field => {
    const oldValue: InputValue | undefined = before.values[field]
    const newValue: InputValue | undefined = after.values[field]
    if (String(oldValue ?? '') === String(newValue ?? '')) return []
    return [{ field, label: fieldLabel.get(field) ?? field, before: oldValue ?? '', after: newValue ?? '' }]
  })
}

/** 沿 rerunOf 链找到一条演算的所有同源演算（含自身），新的在前 */
export function runLineage(runs: Snapshot[], runId: string): Snapshot[] {
  const byId = new Map(runs.map(run => [run.id, run]))
  const chain: Snapshot[] = []
  let cursor = byId.get(runId)
  while (cursor && !chain.some(run => run.id === cursor!.id)) {
    chain.push(cursor)
    cursor = cursor.rerunOf ? byId.get(cursor.rerunOf) : undefined
  }
  return chain
}

/** 沿重算链向下找到某演算的最新重算版本；无后继时返回 undefined */
export function latestRerun(runs: Snapshot[], runId: string): Snapshot | undefined {
  let current = runId
  let newest: Snapshot | undefined
  const guard = new Set<string>()
  while (!guard.has(current)) {
    guard.add(current)
    const child = runs.find(run => run.rerunOf === current)
    if (!child) break
    newest = child
    current = child.id
  }
  return newest
}

export const runStatusLabel: Record<Snapshot['status'], string> = {
  current: '与当前读数相符',
  stale: '读数已更正·待复核',
  superseded: '已被重算取代·留档',
}

export const handoffStatusLabel = {
  valid: '可用于交接',
  pending: '读数更正·暂停使用',
  archived: '已被新凭证替代·留档',
} as const
