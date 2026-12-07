// 浏览器 API 的最小内存桩，必须在任何业务模块之前导入
const memory = new Map<string, string>()
globalThis.localStorage = {
  getItem: (key: string) => memory.has(key) ? memory.get(key)! : null,
  setItem: (key: string, value: string) => { memory.set(key, value) },
  removeItem: (key: string) => { memory.delete(key) },
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() { return memory.size },
}
if (!globalThis.crypto) throw new Error('当前 Node 缺少全局 Web Crypto')
if (!globalThis.document) {
  globalThis.document = {
    createElement: () => ({ click() {}, remove() {}, href: '', download: '' }),
    body: { append() {} },
  } as unknown as Document
}
if (!URL.createObjectURL) {
  URL.createObjectURL = () => 'blob:test'
  URL.revokeObjectURL = () => {}
}
export function dumpStorage() { return [...memory.entries()] }
export function resetStorage() { memory.clear() }
