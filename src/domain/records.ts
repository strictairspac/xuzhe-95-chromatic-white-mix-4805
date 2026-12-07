import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  { key: 'primaryR', label: '主灯 R', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'primaryG', label: '主灯 G', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'primaryB', label: '主灯 B', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'fillR', label: '补灯 R', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'fillG', label: '补灯 G', type: 'number', min: 0, max: 1, step: 0.01 },
  { key: 'fillB', label: '补灯 B', type: 'number', min: 0, max: 1, step: 0.01 },
]

export const seedRecords: Item[] = [
  { id: 'A1', name: '台面左前灰卡', group: '前沿', values: { primaryR: 0.67, primaryG: 0.43, primaryB: 0.27, fillR: 0.32, fillG: 0.5, fillB: 0.7 }, note: '靠近主灯支架的左前区域。' },
  { id: 'A2', name: '台面右前灰卡', group: '前沿', values: { primaryR: 0.63, primaryG: 0.42, primaryB: 0.3, fillR: 0.34, fillG: 0.47, fillB: 0.65 }, note: '台面右侧拍摄小件。' },
  { id: 'B1', name: '中央灰卡', group: '中段', values: { primaryR: 0.72, primaryG: 0.5, primaryB: 0.31, fillR: 0.37, fillG: 0.55, fillB: 0.72 }, note: '主拍件定位中心。' },
  { id: 'B2', name: '中央左灰卡', group: '中段', values: { primaryR: 0.65, primaryG: 0.45, primaryB: 0.29, fillR: 0.3, fillG: 0.47, fillB: 0.66 }, note: '有白色纸板作背景。' },
  { id: 'C1', name: '台面左后灰卡', group: '后沿', values: { primaryR: 0.55, primaryG: 0.38, primaryB: 0.23, fillR: 0.25, fillG: 0.43, fillB: 0.61 }, note: '离台面边缘约一掌。' },
  { id: 'C2', name: '台面右后灰卡', group: '后沿', values: { primaryR: 0.54, primaryG: 0.36, primaryB: 0.21, fillR: 0.28, fillG: 0.44, fillB: 0.58 }, note: '接近补灯挡板。' },
]
