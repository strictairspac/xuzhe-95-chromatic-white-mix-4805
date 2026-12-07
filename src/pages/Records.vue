<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { latestRerun } from '../core/lineage'
import { meta, rowTime } from '../core/workspace'
import { groupNames, matchingRecords } from '../core/records'
import { emptyRecord } from '../core/validation'
import type { Correction, Item } from '../core/types'
import { fields } from '../domain/records'
import { useWorkspace, workspace } from '../store'
import SectionHead from '../components/SectionHead.vue'
import RecordTable from '../components/RecordTable.vue'
import RecordEditor from '../components/RecordEditor.vue'

const app = useWorkspace()
const router = useRouter()
const query = ref('')
const group = ref('')
const edited = ref<Item>()
const editable = computed(() => app.state.role === 'operator')
const visible = computed(() => matchingRecords(app.state.items, query.value, group.value))
const correctionCount = computed(() => {
  const map = new Map<string, number>()
  for (const correction of app.state.corrections) {
    map.set(correction.itemId, (map.get(correction.itemId) ?? 0) + 1)
  }
  return map
})

function openReruns(correction: Correction) {
  const latest = latestRerun(app.state.runs, correction.runIds[0])
  const runId = latest?.id ?? correction.rerunIds.at(-1)
  if (runId) router.push({ path: '/handoff', query: { run: runId } })
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[1]" hint="维护灰卡读数。保存更正后，相关演算与已签发凭证会自动转入待复核。">
      <AppButton v-if="editable" primary @click="edited = emptyRecord(fields)">新增记录</AppButton>
    </SectionHead>
    <section class="panel">
      <div class="filters">
        <label class="field"><span>搜索记录</span><input v-model="query" type="search" placeholder="名称、分组、备注或字段值" /></label>
        <label class="field"><span>分组</span><select v-model="group"><option value="">全部分组</option>
          <option v-for="name in groupNames(app.state.items)" :key="name">{{ name }}</option></select>
        </label>
        <small>{{ visible.length }} / {{ app.state.items.length }} 条</small>
      </div>
      <RecordTable :items="visible" :fields="fields" :editable="editable" :correction-count="correctionCount" @edit="edited = $event" />
    </section>

    <section class="panel correction-ledger">
      <h2>读数更正留痕</h2>
      <p v-if="!app.state.corrections.length" class="muted">暂无更正。更正保存后，这里会列出受影响的演算与重算去向。</p>
      <ul v-else class="correction-list">
        <li v-for="correction in app.state.corrections" :key="correction.id" class="correction-item">
          <div class="correction-head">
            <strong>{{ correction.itemName }}</strong>
            <StatusPill tone="warn">{{ correction.reason }}</StatusPill>
            <small>{{ rowTime(correction.at) }}</small>
          </div>
          <p v-if="correction.changes.length" class="correction-changes">
            <template v-for="change in correction.changes" :key="change.field">
              <span class="change-chip">{{ change.label }}：<del>{{ change.before }}</del> → <b>{{ change.after }}</b></span>
            </template>
          </p>
          <p v-else class="muted">记录已删除，引用它的演算无法按原输入重算。</p>
          <p class="correction-impact">
            影响 {{ correction.runIds.length }} 份演算（已转待复核）·
            <button v-if="correction.rerunIds.length" class="text-button" @click="openReruns(correction)">
              查看重算演算（{{ correction.rerunIds.length }} 份）→
            </button>
            <span v-else class="muted">暂无重算，可在交接页由复核员手动重算</span>
          </p>
        </li>
      </ul>
    </section>
    <RecordEditor v-if="edited && editable" :source="edited" :on-save="workspace.save" :on-remove="workspace.remove" @close="edited = undefined" />
  </main>
</template>
