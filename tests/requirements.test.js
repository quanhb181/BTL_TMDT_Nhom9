import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (name) => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
test('Các thư viện Node trong requirements.txt khớp cả hai package.json và lockfile', () => {
  const referenced = read('requirements.txt')
    .split(/\r?\n/)
    .filter((line) => /^# \S+@\d/.test(line))
    .map((line) => line.slice(2))
  const needed = []
  for (const folder of ['backend', 'frontend']) {
    const pkg = JSON.parse(read(folder + '/package.json'))
    const lock = JSON.parse(read(folder + '/package-lock.json'))
    const direct = { ...pkg.dependencies, ...pkg.devDependencies }
    for (const [name, version] of Object.entries(direct)) {
      needed.push(name + '@' + version)
      assert.equal(lock.packages['node_modules/' + name].version, version)
    }
  }
  assert.deepEqual(referenced.sort(), needed.sort())
})
