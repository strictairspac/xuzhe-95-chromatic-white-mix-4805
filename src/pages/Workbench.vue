<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { runStatusLabel } from '../core/lineage'
import { controls, scenarios } from '../domain/controls'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ResultPanel from '../components/ResultPanel.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'
import type { Snapshot } from '../core/types'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref({ ...scenarios[0].values })
const excluded = ref<string[]>([])
const error = ref('')
const info = ref('')
const run = computed(() => app.state.runs[0])
const runTone = (status: Snapshot['status']) => status === 'current' ? 'good' : status === 'superseded' ? 'neutral' : 'warn'
function choose(index: number) {
  scenarioIndex.value = index
  values.value = { ...scenarios[index].values }
  error.value = ''
}
function toggle(id: string) {
  excluded.value = excluded.value.includes(id) ? excluded.value.filter(value => value !== id) : [...excluded.value, id]
}
function submit() {
  const selected = app.state.items.filter(item => !excluded.value.includes(item.id)).map(item => item.id)
  error.value = workspace.run(values.value, scenarios[scenarioIndex.value].name, selected)
}
function rerunLatest() {
  if (!run.value) return
  error.value = workspace.rerun(run.value.id)
  if (!error.value) info.value = '已按当前读数重算，同一更正只生成这一份演算。'
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]" hint="选择方案与输入记录，生成可以复核的结果。读数更正后旧演算会标记为待复核。" />
    <div class="work-grid">
      <form class="panel" novalidate @submit.prevent="submit">
        <h2>演算方案</h2><ScenarioPicker :active="scenarioIndex" @choose="choose" />
        <div class="form-grid compact">
          <FieldInput v-for="field in controls" :key="field.key" :field="field" :value="values[field.key] ?? ''"
            @change="values[field.key] = $event" />
        </div>
        <fieldset class="checklist"><legend>输入记录</legend>
          <label v-for="item in app.state.items" :key="item.id"><input type="checkbox" :checked="!excluded.includes(item.id)" @change="toggle(item.id)" />{{ item.name }}</label>
        </fieldset>
        <div class="actions"><AppButton primary type="submit" :disabled="app.state.role === 'reader'">{{ meta.action }}</AppButton>
          <RouterLink v-if="app.state.runs.length >= 2" class="app-link" to="/compare">{{ meta.modules[4] }}</RouterLink>
          <RouterLink v-if="run" class="app-link" to="/handoff">转到{{ meta.modules[3] }}</RouterLink>
        </div>
        <p v-if="error" class="feedback" role="alert">{{ error }}</p>
        <p v-else-if="info" class="feedback good-feedback" role="status">{{ info }}</p>
      </form>
      <div v-if="run" class="result-stack">
        <section class="panel run-status-bar">
          <div class="actions">
            <h2>最近一次演算</h2>
            <StatusPill :tone="runTone(run.status)">{{ runStatusLabel[run.status] }}</StatusPill>
          </div>
          <AppButton v-if="run.status === 'stale' && app.state.role !== 'reader'" @click="rerunLatest">按当前读数重算</AppButton>
        </section>
        <ResultPanel :result="run.result" />
      </div>
      <section v-else class="panel"><h2>等待演算</h2><p>{{ meta.method }}</p></section>
    </div>
  </main>
</template>
