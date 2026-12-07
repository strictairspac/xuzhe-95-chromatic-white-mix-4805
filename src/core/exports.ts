import type { Handoff, Snapshot, State } from './types'
import { meta } from './workspace'
import { runIsCurrent } from './lineage'

/** 只允许导出与当前读数相符、状态有效的凭证；归档凭证保留在页面留档可查 */
export function exportHandoff(state: State, run: Snapshot, handoff?: Handoff): string {
  if (!handoff || handoff.status !== 'valid') return '这份凭证已暂停使用或已归档，不能导出；请导出与当前读数相符的有效凭证。'
  if (handoff.runId !== run.id || !runIsCurrent(run, state.items)) {
    return '这份演算已与当前灰卡读数不符，不能作为交接凭证导出。'
  }
  const text = JSON.stringify({
    workspace: meta.title,
    run,
    handoff,
    consistency: { status: 'valid', inputFingerprint: run.inputFingerprint, exportedAt: new Date().toISOString() },
  }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + run.id.slice(0, 8) + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return ''
}
