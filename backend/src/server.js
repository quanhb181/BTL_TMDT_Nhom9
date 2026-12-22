import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp } from './routes/api.js'
import { dir, root, port } from './config.js'
import { loadSnapshot, validateSnapshot } from './services/snapshot.js'
let snapshot
try {
  snapshot = process.argv.includes('--demo')
    ? validateSnapshot(JSON.parse(readFileSync(join(root, 'fixtures/demo.json'), 'utf8')))
    : loadSnapshot(dir)
  console.log('Bộ dữ liệu', snapshot.manifest.dataset_version)
} catch (e) {
  console.error(
    'Dữ liệu chưa sẵn sàng:',
    e.message.slice(0, 200),
    '\nKiểm tra npm run prepare:data hoặc npm run demo.',
  )
}
createApp(snapshot).listen(port, 'localhost', () =>
  console.log('http://localhost:' + port + '/api/v1/health'),
)
