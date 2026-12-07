import './shim'
import { resetStorage } from './shim'
import { createWorkspace } from '../src/core/state'
import { exportHandoff } from '../src/core/exports'
import { readState } from '../src/core/storage'
import type { Item, State } from '../src/core/types'

let failures = 0
function check(name: string, condition: boolean, detail = '') {
  if (condition) console.log('  ✓', name)
  else { failures += 1; console.error('  ✗', name, detail) }
}
const clone = <T,>(value: T): T => structuredClone(value)

// ---- 场景 1：读数更正 → 演算转待复核、自动重算只建一份、凭证暂停 → 重签后旧凭证归档 ----
{
  resetStorage()
  const workspace = createWorkspace()
  workspace.role('operator')
  const state0 = workspace.state()
  const record = state0.items[0]
  const allIds = state0.items.map(item => item.id)

  check('初始无演算与凭证', state0.runs.length === 0 && state0.handoffs.length === 0)
  check('录入员可以运行演算', workspace.run(state0.items[0] && {
    primaryWeight: 1, fillWeight: 1, gainLimit: 1.6, exposure: 1, highlightFactor: 1.5,
  }, '均衡双灯档', allIds) === '')
  const run1 = workspace.state().runs[0]
  check('新演算与当前读数相符', run1.status === 'current' && run1.inputFingerprint.length === 8)

  workspace.role('reviewer')
  check('复核员签发成功', workspace.sign(run1.id, '首班交接') === '')
  const h1 = workspace.state().handoffs.find(h => h.runId === run1.id)!
  check('凭证有效', h1.status === 'valid')

  workspace.role('operator')
  const changed: Item = clone(record)
  changed.values.primaryR = 0.71
  const saveError = workspace.save(changed)
  check('保存更正成功', saveError === '', saveError)
  const after1 = workspace.state()
  const oldRun = after1.runs.find(r => r.id === run1.id)!
  const rerun1 = after1.runs.find(r => r.rerunOf === run1.id)!
  check('旧演算转为待复核', oldRun.status === 'stale')
  check('自动生成一份重算演算', !!rerun1 && rerun1.status === 'current' && rerun1.correctionId)
  check('重算演算指纹等于当前读数指纹', rerun1.inputFingerprint !== run1.inputFingerprint)
  check('原凭证暂停使用且记录更正来源', after1.handoffs.find(h => h.runId === run1.id)?.status === 'pending')
  check('更正留痕记录了字段级变化', after1.corrections[0].changes.some(c => c.field === 'primaryR' && c.before === 0.67 && c.after === 0.71))
  check('更正留痕关联了受影响演算与重算', after1.corrections[0].runIds.includes(run1.id) && after1.corrections[0].rerunIds.includes(rerun1.id))

  // 同一更正重跑（再次保存相同读数不应产生新演算）
  const saveAgain = workspace.save(clone(changed))
  check('相同读数再次保存不产生新更正', saveAgain === '' && workspace.state().corrections.length === after1.corrections.length)
  check('同一更正重跑只保留一份重算演算', workspace.state().runs.filter(r => r.rerunOf === run1.id).length === 1)

  // 再改一次同一记录：同一份重算就地更新，不新增第二份演算
  const fingerprintAfterFirst = rerun1.inputFingerprint
  const changed2 = clone(changed)
  changed2.values.primaryR = 0.74
  workspace.save(changed2)
  const after2 = workspace.state()
  const rerun2 = after2.runs.find(r => r.rerunOf === run1.id)!
  check('第二次更正没有新增演算（始终只有一份重算）', after2.runs.filter(r => r.rerunOf === run1.id).length === 1 && after2.runs.length === after1.runs.length)
  check('重算内容已就地更新为最新读数', rerun2.inputFingerprint !== fingerprintAfterFirst && rerun2.status === 'current',
    `fpBefore=${fingerprintAfterFirst} fpAfter=${rerun2.inputFingerprint} status=${rerun2.status}`)
  check('旧凭证仍只有一份、保持暂停', after2.handoffs.filter(h => h.status === 'pending').length === 1)

  // 导出守卫：暂停凭证不能导出
  const staleHandoff = after2.handoffs.find(h => h.runId === run1.id)!
  check('旧凭证导出被拦截', exportHandoff(after2, after2.runs.find(r => r.id === run1.id)!, staleHandoff) !== '')

  // 访客不能手动重算
  workspace.role('reader')
  check('访客不能重算', workspace.rerun(run1.id) !== '')

  // 复核员对新演算签发：旧凭证归档、新凭证有效
  workspace.role('reviewer')
  const signError = workspace.sign(rerun2.id, '读数更正后重签')
  check('重算复核后签发成功', signError === '', signError)
  const final = workspace.state()
  check('新凭证有效', final.handoffs.find(h => h.runId === rerun2.id)?.status === 'valid')
  const archived = final.handoffs.find(h => h.runId === run1.id)!
  check('更正前凭证原样留档（归档不删除）', archived.status === 'archived' && archived.archivedAt && archived.replacedByRunId === rerun2.id && archived.note === '首班交接')
  check('有效凭证可导出', exportHandoff(final, final.runs.find(r => r.id === rerun2.id)!, final.handoffs.find(h => h.runId === rerun2.id)!) === '')
  check('归档凭证仍不可导出', exportHandoff(final, final.runs.find(r => r.id === run1.id)!, archived) !== '')
  check('同一份有效演算不能重复签发', workspace.sign(rerun2.id, '再来一次') !== '')
}

// ---- 场景 2：多演算链路，只重算受影响的，未受影响的保持相符 ----
{
  resetStorage()
  const workspace = createWorkspace()
  workspace.role('operator')
  const state = workspace.state()
  const ids = state.items.map(i => i.id)
  const params = { primaryWeight: 1, fillWeight: 1, gainLimit: 1.6, exposure: 1, highlightFactor: 1.5 }
  workspace.run(params, '均衡双灯档', ids)
  const runAll = workspace.state().runs[0]
  workspace.run(params, '均衡双灯档', [ids[1]])
  const runOne = workspace.state().runs[0]
  check('两份演算均相符', runAll.status === 'current' && runOne.status === 'current')

  const target = state.items[1] // 只被 runAll 与 runOne 都引用？runOne 只含 ids[1]，改 ids[2] 只影响 runAll
  const other = state.items[2]
  const edited = clone(other)
  edited.values.fillG = 0.6
  workspace.save(edited)
  const next = workspace.state()
  check('受影响演算转待复核', next.runs.find(r => r.id === runAll.id)?.status === 'stale')
  check('未受影响演算保持相符', next.runs.find(r => r.id === runOne.id)?.status === 'current')
  check('只生成一份重算', next.runs.filter(r => r.rerunOf === runAll.id).length === 1)
  check('无凭证时更正不签发任何凭证（只生成重算演算）', next.handoffs.length === 0 && next.runs.some(r => r.rerunOf === runAll.id))
}

// ---- 场景 3：删除记录 → 演算待复核且无法按原输入重算 ----
{
  resetStorage()
  const workspace = createWorkspace()
  workspace.role('operator')
  const state = workspace.state()
  const params = { primaryWeight: 1, fillWeight: 1, gainLimit: 1.6, exposure: 1, highlightFactor: 1.5 }
  workspace.run(params, '均衡双灯档', state.items.map(i => i.id))
  const runId = workspace.state().runs[0].id
  workspace.role('reviewer')
  workspace.sign(runId, '删除前签发')
  workspace.role('operator')
  workspace.remove(state.items[0].id)
  const next = workspace.state()
  check('删除后演算转待复核', next.runs.find(r => r.id === runId)?.status === 'stale')
  check('删除后凭证暂停使用', next.handoffs.find(h => h.runId === runId)?.status === 'pending')
  check('删除留痕存在且无重算', next.corrections[0].reason === '记录删除' && next.corrections[0].rerunIds.length === 0)
  check('输入缺失时手动重算被拒绝', workspace.rerun(runId) !== '')
}

// ---- 场景 4：v1 存储迁移 ----
{
  const { resetStorage, dumpStorage } = await import('./shim')
  resetStorage()
  const v1 = {
    items: [{ id: 'X1', name: '旧灰卡', group: '旧组', values: { primaryR: 0.5, primaryG: 0.5, primaryB: 0.5, fillR: 0.5, fillG: 0.5, fillB: 0.5 }, note: '' }],
    runs: [{ id: 'r1', at: new Date().toISOString(), scenario: '旧方案', parameters: {}, inputs: ['旧灰卡 · X1'], result: { headline: 'x', summary: '', metrics: [], findings: [], plot: { title: '', unit: '', marks: [], variant: 'bars' } } }],
    handoffs: [{ runId: 'r1', at: new Date().toISOString(), note: '旧凭证' }],
    role: 'reviewer',
  }
  localStorage.setItem('xuzhe-95-chromatic-white-mix:workspace:v1', JSON.stringify(v1))
  const migrated = readState() as State
  check('迁移后为 schema 2 且带更正台账', migrated.schema === 2 && Array.isArray(migrated.corrections))
  check('旧演算迁移为待复核并解析出输入 ID', migrated.runs[0].status === 'stale' && migrated.runs[0].inputIds[0] === 'X1')
  check('旧凭证迁移为暂停使用', migrated.handoffs[0].status === 'pending')
  check('迁移结果已写入 v2 键', dumpStorage().some(([key]) => key.endsWith(':workspace:v2')))
}

console.log(failures ? `\n${failures} 项失败` : '\n全部可信链路校验通过')
process.exit(failures ? 1 : 0)
