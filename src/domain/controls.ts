import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'primaryWeight', label: '主灯相对强度', type: 'number', min: 0, max: 5, step: 0.1 },
  { key: 'fillWeight', label: '补灯相对强度', type: 'number', min: 0, max: 5, step: 0.1 },
  { key: 'gainLimit', label: '通道增益上限', type: 'number', min: 1, max: 8, step: 0.1, unit: '倍' },
  { key: 'exposure', label: '曝光响应倍率', type: 'number', min: 0.1, max: 3, step: 0.1, unit: '倍' },
  { key: 'highlightFactor', label: '亮部相对灰卡响应', type: 'number', min: 1, max: 3, step: 0.1, unit: '倍' },
]

export const scenarios: Scenario[] = [
  { name: '均衡双灯档', description: '两灯贡献相同，要求灰卡增益不高于 1.6 倍。', values: { primaryWeight: 1, fillWeight: 1, gainLimit: 1.6, exposure: 1, highlightFactor: 1.5 } },
  { name: '暖主灯档', description: '主灯相对贡献提高到补灯四倍，增益上限延用 1.6 倍。', values: { primaryWeight: 4, fillWeight: 1, gainLimit: 1.6, exposure: 1, highlightFactor: 1.5 } },
  { name: '高曝光试摆档', description: '保持两灯均衡，提升模拟亮部的输出并复核满量程。', values: { primaryWeight: 1, fillWeight: 1, gainLimit: 2, exposure: 1.7, highlightFactor: 1.6 } },
]
