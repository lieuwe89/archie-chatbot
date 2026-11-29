import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

// Load every route the way server boot does; a syntax error here (2.6.2) crash-looped the live server.
// Child process: route imports start timers and open DBs, so import, then exit.
const routesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'routes')
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'archie-routes-'))

for (const file of fs.readdirSync(routesDir).filter(f => f.endsWith('.js'))) {
  test(`routes/${file} loads`, () => {
    const url = new URL(`file://${path.join(routesDir, file)}`).href
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(url)}); process.exit(0)`], {
      env: { ...process.env, DATA_DIR: dataDir },
      encoding: 'utf8',
      timeout: 30000
    })
    assert.equal(r.status, 0, r.stderr)
  })
}
