import { dir } from '../src/config.js'
import { loadSnapshot } from '../src/services/snapshot.js'
try {
  const { manifest: m } = loadSnapshot(dir)
  console.table(
    Object.entries(m.layers).map(([layer, v]) => ({ layer, count: v.count, available: v.available })),
  )
  console.log('Đã kiểm tra', m.dataset_version)
} catch (e) {
  console.error(e.message.slice(0, 240))
  process.exitCode = 1
}
