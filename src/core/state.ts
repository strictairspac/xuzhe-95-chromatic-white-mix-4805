import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { diffReadings, fingerprintForRun, readingsFingerprint, runIsCurrent, runLineage } from './lineage'
import type { Correction, Handoff, Item, Parameters, Role, Snapshot, State } from './types'

/** 启动时按当前读数校准状态：演算是否仍相符、有效凭证是否需要暂停 */
function reconcile(state: State): State {
  const childIds = new Set(state.runs.map(run => run.rerunOf).filter((id): id is string => Boolean(id)))
  const runs = state.runs.map(run => {
    if (run.status === 'superseded' || childIds.has(run.id)) return { ...run, status: 'superseded' as const }
    return { ...run, status: runIsCurrent(run, state.items) ? 'current' as const : 'stale' as const }
  })
  const runById = new Map(runs.map(run => [run.id, run]))
  const handoffs = state.handoffs.map(handoff => {
    if (handoff.status !== 'valid') return handoff
    const run = runById.get(handoff.runId)
    return run && run.status === 'current' ? handoff : { ...handoff, status: 'pending' as const }
  })
  return { ...state, runs, handoffs }
}

export function createWorkspace() {
  let current: State = reconcile(
    readState() ?? { schema: 2, items: structuredClone(seedRecords), runs: [], handoffs: [], corrections: [], role: 'operator' },
  )
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function snapshotOf(items: Item[], parameters: Parameters, scenario: string, extra: Partial<Snapshot> = {}): Snapshot {
    return {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      scenario,
      parameters: { ...parameters },
      inputs: items.map(item => item.name + ' · ' + item.id),
      inputIds: items.map(item => item.id),
      inputFingerprint: readingsFingerprint(items),
      status: 'current',
      result: evaluate(items, parameters),
      ...extra,
    }
  }

  /** 读数更正：波及演算转待复核，同一更正只保留一份重算，旧有效凭证暂停使用 */
  function applyCorrection(state: State, updated: Item, changes: Correction['changes'], labeledRuns: Snapshot[]): State {
    const items = state.items.map(existing => existing.id === updated.id ? updated : existing)
    const correctionId = crypto.randomUUID()
    const at = new Date().toISOString()
    const targets = labeledRuns.filter(run => run.status !== 'superseded' && run.inputIds.includes(updated.id))
    // 以原始演算（自身不是重算的链路根）为锚：每条链路始终只维护一份重算
    const roots = targets.filter(run => !run.rerunOf)
    const targetIds = new Set(targets.map(run => run.id))
    const rerunIds: string[] = []
    let runs = labeledRuns

    for (const root of roots) {
      const fingerprint = fingerprintForRun(items, root.inputIds)
      const existing = runs.find(run => run.rerunOf === root.id)
      // 已有重算且结果指纹相同：同一更正重跑，幂等复用，不新增演算
      if (existing && existing.inputFingerprint === fingerprint) {
        rerunIds.push(existing.id)
        continue
      }
      const inputItems = items.filter(entry => root.inputIds.includes(entry.id))
      let rerun: Snapshot
      try {
        rerun = snapshotOf(inputItems, root.parameters, root.scenario, { rerunOf: root.id, correctionId })
      } catch {
        continue
      }
      if (existing) {
        // 同一原始演算的重算就地更新：只维护一份重算，历史读数由更正台账留痕
        runs = runs.map(run => run.id === existing.id ? rerun : run)
      } else {
        runs = [rerun, ...runs]
      }
      rerunIds.push(rerun.id)
    }

    runs = runs.map(run => targetIds.has(run.id) ? { ...run, status: 'stale' as const } : run)
    const handoffs = state.handoffs.map(handoff =>
      targetIds.has(handoff.runId) && handoff.status === 'valid'
        ? { ...handoff, status: 'pending' as const, correctionId }
        : handoff,
    )

    const correction: Correction = {
      id: correctionId,
      at,
      itemId: updated.id,
      itemName: updated.name,
      reason: '灰卡读数更正',
      changes,
      runIds: targets.map(run => run.id),
      rerunIds,
    }
    return { ...state, items, runs, handoffs, corrections: [correction, ...state.corrections] }
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      const previous = current.items.find(existing => existing.id === item.id)
      if (!previous) return '这条记录已经不存在，请刷新后重试。'
      const changes = diffReadings(previous, item)
      // 仅更新展示用输入名称，保留指纹、状态与重算链字段
      const labeledRuns = current.runs.map(run => run.inputIds.includes(item.id)
        ? { ...run, inputs: run.inputs.map(label => label.endsWith(' · ' + item.id) ? item.name + ' · ' + item.id : label) }
        : run)
      if (!changes.length) {
        return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing), runs: labeledRuns })
      }
      return commit(applyCorrection(current, item, changes, labeledRuns))
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const previous = current.items.find(item => item.id === id)
      if (!previous) return ''
      const correctionId = crypto.randomUUID()
      const targets = current.runs.filter(run => run.status !== 'superseded' && run.inputIds.includes(id))
      const targetIds = new Set(targets.map(run => run.id))
      const runs = current.runs.map(run => targetIds.has(run.id) ? { ...run, status: 'stale' as const } : run)
      const handoffs = current.handoffs.map(handoff =>
        targetIds.has(handoff.runId) && handoff.status === 'valid'
          ? { ...handoff, status: 'pending' as const, correctionId }
          : handoff,
      )
      const correction: Correction = {
        id: correctionId,
        at: new Date().toISOString(),
        itemId: id,
        itemName: previous.name,
        reason: '记录删除',
        changes: [],
        runIds: targets.map(run => run.id),
        rerunIds: [],
      }
      return commit({
        ...current,
        items: current.items.filter(item => item.id !== id),
        runs,
        handoffs,
        corrections: [correction, ...current.corrections],
      })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = snapshotOf(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    /** 手动重算：与更正触发的重算共用幂等规则，同因同果只保留一份演算，绝不重复签发 */
    rerun(runId: string) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const origin = current.runs.find(run => run.id === runId)
      if (!origin) return '这份演算记录已经不存在。'
      if (origin.status === 'superseded') return '留档演算不能重算，请打开它的最新重算版本。'
      if (runIsCurrent(origin, current.items)) return '这份演算与当前读数相符，无需重算。'
      const items = current.items.filter(item => origin.inputIds.includes(item.id))
      if (items.length !== origin.inputIds.length) return '参与演算的灰卡记录已删除，无法按原输入重算。'
      const fingerprint = fingerprintForRun(current.items, origin.inputIds)
      const existing = current.runs.find(run => run.rerunOf === origin.id && run.inputFingerprint === fingerprint)
      if (existing) return ''
      const cause = current.corrections.find(correction => correction.runIds.includes(origin.id))
      try {
        const fresh = snapshotOf(items, origin.parameters, origin.scenario, { rerunOf: origin.id, correctionId: cause?.id })
        const previous = current.runs.find(run => run.rerunOf === origin.id)
        const runs = previous
          // 同一演算只保留一份重算：再次手动重算时就地替换，不产生第二份
          ? current.runs.map(run => run.id === previous.id ? fresh : run)
          : [fresh, ...current.runs.map(run => run.id === origin.id ? { ...run, status: 'stale' as const } : run)]
        return commit({ ...current, runs })
      } catch {
        return '重算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      const run = current.runs.find(entry => entry.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      if (run.status !== 'current' || !runIsCurrent(run, current.items)) {
        return '读数已更正，请先按当前读数重算并复核后再签发。'
      }
      if (current.handoffs.some(handoff => handoff.runId === runId && handoff.status === 'valid')) return '这份记录已签发。'
      const lineageIds = new Set(runLineage(current.runs, runId).map(entry => entry.id))
      const archivedAt = new Date().toISOString()
      const handoffs = current.handoffs.map(handoff =>
        lineageIds.has(handoff.runId) && handoff.status !== 'archived'
          ? { ...handoff, status: 'archived' as const, archivedAt, replacedByRunId: runId }
          : handoff,
      )
      const signed: Handoff = { runId, at: archivedAt, note: note.trim(), status: 'valid' }
      handoffs.unshift(signed)
      return commit({ ...current, handoffs })
    },
  }
}

export const workspace = createWorkspace()
