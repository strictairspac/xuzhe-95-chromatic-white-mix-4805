import { meta } from './workspace'
import type { Handoff, Snapshot, State } from './types'

const legacyKey = meta.slug + ':workspace:v1'
const key = meta.slug + ':workspace:v2'

function migrateV1(data: Record<string, unknown>): State | undefined {
  if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
  if (!['operator', 'reviewer', 'reader'].includes(data.role as string)) return
  const parseInputId = (input: unknown) => {
    const text = String(input)
    const marker = text.lastIndexOf(' · ')
    return marker >= 0 ? text.slice(marker + 3) : text
  }
  const runs = (data.runs as Snapshot[]).map(run => ({
    ...run,
    // 旧版演算没有读数指纹：统一视为待复核，需要按当前读数重算后才能交接
    inputIds: Array.isArray(run.inputs) ? run.inputs.map(parseInputId) : [],
    inputFingerprint: '',
    status: 'stale' as const,
  }))
  const handoffs = (data.handoffs as Handoff[]).map(handoff => ({ ...handoff, status: 'pending' as const }))
  return { schema: 2, items: data.items as State['items'], runs, handoffs, corrections: [], role: data.role as State['role'] }
}

export function readState(): State | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const data = JSON.parse(raw)
      if (data?.schema === 2 && Array.isArray(data.items) && Array.isArray(data.runs) &&
        Array.isArray(data.handoffs) && Array.isArray(data.corrections) &&
        ['operator', 'reviewer', 'reader'].includes(data.role)) {
        return data as State
      }
    }
    const legacy = localStorage.getItem(legacyKey)
    if (legacy) {
      const migrated = migrateV1(JSON.parse(legacy) as Record<string, unknown>)
      if (migrated) {
        localStorage.setItem(key, JSON.stringify(migrated))
        return migrated
      }
    }
    return
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
