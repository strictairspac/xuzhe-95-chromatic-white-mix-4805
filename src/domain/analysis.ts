import type { Item, Parameters, Result } from '../core/types'

const channels = ['R', 'G', 'B'] as const
const read = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : NaN
const format = (value: number) => value.toFixed(2)

export function evaluate(items: Item[], parameters: Parameters): Result {
  const primaryWeight = read(parameters.primaryWeight)
  const fillWeight = read(parameters.fillWeight)
  const gainLimit = read(parameters.gainLimit)
  const exposure = read(parameters.exposure)
  const highlightFactor = read(parameters.highlightFactor)
  const totalWeight = primaryWeight + fillWeight
  const settingsValid = [primaryWeight, fillWeight, gainLimit, exposure, highlightFactor].every(Number.isFinite) &&
    primaryWeight >= 0 && fillWeight >= 0 && totalWeight > 0 && gainLimit >= 1 && exposure > 0 && highlightFactor >= 1

  const rows = items.map(item => {
    const primary = channels.map(channel => read(item.values[`primary${channel}`]))
    const fill = channels.map(channel => read(item.values[`fill${channel}`]))
    if (!settingsValid || [...primary, ...fill].some(value => !(value >= 0 && value <= 1))) return { item }
    const mixed = channels.map((_, index) => (primary[index] * primaryWeight + fill[index] * fillWeight) / totalWeight)
    const target = Math.max(...mixed)
    if (!(target > 0)) return { item }
    const detail = channels.map((channel, index) => {
      const response = mixed[index]
      const requestedGain = response > 0 ? target / response : Infinity
      const appliedGain = Math.min(gainLimit, requestedGain)
      const peakBefore = response * exposure * highlightFactor
      const peakAfter = peakBefore * appliedGain
      return { channel, response, requestedGain, appliedGain, peakBefore, peakAfter, gainLimited: requestedGain > gainLimit, clipped: peakBefore > 1 || peakAfter > 1 }
    })
    return { item, detail }
  })

  const data = rows.flatMap(row => row.detail ?? [])
  const limited = data.filter(channel => channel.gainLimited)
  const clipped = data.filter(channel => channel.clipped)
  const invalid = rows.filter(row => row.detail === undefined)
  const maxGain = data.length ? Math.max(...data.map(channel => channel.requestedGain)) : null
  const minHeadroom = data.length ? Math.min(...data.map(channel => 1 - Math.max(channel.peakBefore, channel.peakAfter))) : null
  const gainText = (gain: number) => Number.isFinite(gain) ? `${format(gain)} 倍` : '无法补足'
  return {
    headline: !settingsValid ? '双灯权重或曝光设置无效' : limited.length ? '存在通道增益受限' : clipped.length ? '模拟亮部超过满量程' : invalid.length ? '部分灰卡响应待复核' : data.length ? '灰卡增益及亮部余量合格' : '暂无灰卡响应',
    summary: `复核 ${rows.length} 个样点，共有 ${limited.length} 个通道受增益限制、${clipped.length} 个通道预计超过满量程。`,
    metrics: [
      { label: '最高所需增益', value: maxGain === null ? '待采样' : gainText(maxGain), detail: '以灰卡最强通道为归一目标' },
      { label: '增益受限通道', value: `${limited.length} 个`, detail: '按每个采样点的通道分别统计' },
      { label: '最小亮部余量', value: minHeadroom === null ? '待采样' : `${(100 * minHeadroom).toFixed(1)}%`, detail: '模拟满量程扣除校正前后的最大响应' },
    ],
    findings: rows.map(({ item, detail }) => {
      if (!detail) return { id: item.id, title: item.name, detail: '核查双灯权重和线性 RGB 响应，灰卡至少有一个正响应。', value: '读数待校核', tone: 'neutral' }
      const flags = detail.flatMap(channel => [channel.gainLimited ? `${channel.channel} 增益受限` : '', channel.clipped ? `${channel.channel} 超量程` : '']).filter(Boolean)
      const desc = detail.map(channel => `${channel.channel} 混光 ${format(channel.response)}，所需 ${gainText(channel.requestedGain)}，实际 ${format(channel.appliedGain)} 倍，亮部 ${format(channel.peakAfter)}`)
      return { id: item.id, title: item.name, detail: desc.join('；'), value: flags.length ? flags.join(' · ') : '三通道均可补偿', tone: flags.length ? 'warn' : 'good' }
    }),
    plot: {
      title: '逐点实际 RGB 通道增益', unit: '倍', variant: 'bars',
      marks: rows.flatMap(row => (row.detail ?? []).map(channel => ({ label: `${row.item.name} ${channel.channel}`, value: channel.appliedGain, limit: gainLimit, group: row.item.group }))),
    },
  }
}
