<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { exportHandoff } from '../core/exports'
import { handoffStatusLabel, latestRerun, runStatusLabel } from '../core/lineage'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import type { Handoff, Snapshot } from '../core/types'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const route = useRoute()
const selected = ref(typeof route.query.run === 'string' ? route.query.run : '')
const note = ref('')
const error = ref('')
const info = ref('')

const run = computed<Snapshot | undefined>(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed<Handoff | undefined>(() => app.state.handoffs.find(item => item.runId === run.value?.id))
const cause = computed(() => {
  const current = run.value
  return current ? app.state.corrections.find(entry => entry.runIds.includes(current.id)) : undefined
})
const rerun = computed(() => {
  const current = run.value
  return current ? latestRerun(app.state.runs, current.id) : undefined
})
const counts = computed(() => ({
  valid: app.state.handoffs.filter(item => item.status === 'valid').length,
  pending: app.state.handoffs.filter(item => item.status === 'pending').length,
  archived: app.state.handoffs.filter(item => item.status === 'archived').length,
}))
const canRerun = computed(() => run.value?.status === 'stale' && app.state.role !== 'reader')
const runTone = (status: Snapshot['status']) => status === 'current' ? 'good' : status === 'superseded' ? 'neutral' : 'warn'
const handoffTone = (status: Handoff['status']) => status === 'valid' ? 'good' : status === 'archived' ? 'neutral' : 'warn'

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
  info.value = ''
}
function rerunNow() {
  if (!run.value) return
  error.value = workspace.rerun(run.value.id)
  if (!error.value) info.value = '已按当前读数生成重算演算，请复核结果后再签发新凭证。'
}
function download() {
  if (!run.value) return
  error.value = exportHandoff(app.state, run.value, signed.value)
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="检查读数指纹、演算状态与凭证可用性；只有与当前读数相符的凭证可导出。" />
    <section class="panel handoff-summary">
      <div><strong>{{ counts.valid }}</strong><span>份凭证可用于交接</span></div>
      <div><strong class="warn-text">{{ counts.pending }}</strong><span>份因读数更正暂停使用</span></div>
      <div><strong class="muted-text">{{ counts.archived }}</strong><span>份旧凭证原样留档</span></div>
    </section>
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <span class="run-choice-head"><strong>{{ row.scenario }}</strong><StatusPill :tone="runTone(row.status)">{{ runStatusLabel[row.status] }}</StatusPill></span>
            <small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
            <small v-if="row.rerunOf" class="muted">由读数更正触发的重算</small>
          </button>
        </div></section>
        <section class="panel">
          <div class="actions"><h2>交接凭证</h2><StatusPill v-if="signed" :tone="handoffTone(signed.status)">{{ handoffStatusLabel[signed.status] }}</StatusPill>
            <StatusPill v-else tone="neutral">待签发</StatusPill></div>

          <p v-if="run.status !== 'current'" class="handoff-flag" role="alert">
            <strong>该演算基于更正前的旧读数，不能用于本班布光。</strong>
            <template v-if="cause">触发更正：{{ cause.itemName }} · {{ rowTime(cause.at) }} ·
              {{ cause.changes.map(change => change.label + ' ' + change.before + '→' + change.after).join('，') || '记录已删除' }}</template>
          </p>

          <p v-if="signed?.status === 'valid'" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }} 签发</small></p>
          <div v-else-if="signed?.status === 'pending'" class="signed-note archived-note">
            该凭证因灰卡读数更正已暂停使用，等待重算复核后重新签发。<br />
            <small>{{ rowTime(signed.at) }} 签发 · 原始说明：{{ signed.note }}</small>
          </div>
          <div v-else-if="signed?.status === 'archived'" class="signed-note archived-note">
            该凭证已被同链路的新凭证替代，原样留档可查、不再导出。<br />
            <small>{{ rowTime(signed.at) }} 签发 · {{ rowTime(signed.archivedAt!) }} 归档 · 原始说明：{{ signed.note }}</small>
          </div>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>

          <div v-if="rerun" class="rerun-tip">
            已存在按当前读数重算的版本（{{ rowTime(rerun.at) }}），同一更正未重复建单。
            <button class="text-button" @click="choose(rerun.id)">查看重算演算 →</button>
          </div>

          <div class="actions action-row">
            <AppButton v-if="!signed || signed.status !== 'valid'" primary :disabled="app.state.role !== 'reviewer' || run.status !== 'current'"
              @click="error = workspace.sign(run.id, note)">{{ meta.handoff }}</AppButton>
            <AppButton v-if="canRerun" @click="rerunNow">按当前读数重算</AppButton>
            <AppButton :disabled="!signed || signed.status !== 'valid' || app.state.role === 'reader'" @click="download">导出凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-else-if="info" class="feedback good-feedback" role="status">{{ info }}</p>
          <p v-if="(!signed || signed.status !== 'valid') && run.status === 'current' && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
