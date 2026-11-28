import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'

const dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'archie-cat-')), 'catalog.db')
process.env.ARCHIE_CATALOG_DB = dbPath
const { openCatalogDb, makeItemUpsert } = await import('./database/archieCatalog.js')
const { executeTool } = await import('./archieTools.js')

const base = { archive_no: '3', repository_code: 'NL-GnGRA', creator: null, date_from: 1805, date_to: 1805, datestamp: 'x', fetched_at: 'x', is_deleted: 0 }
const seed = openCatalogDb(dbPath)
const up = makeItemUpsert(seed)
up({ ...base, guid: 'mi-T-A', handle: 'https://www.groningerarchieven.nl/zoeken/mais/archief/?mivast=5&minr=1', title: 'Samuel Aaron (Paspoorthouder), 1805-05-17',
  description: 'ID Document\nReisdoel: Duitsland\nGezelschap: vrouw + 3 kinderen\nUit: Lijsten van verleende paspoorten' })
up({ ...base, guid: '3-B', handle: 'https://hdl.handle.net/21.12105/B', title: 'Paspoortregister Aaron', description: 'EAD item' })
seed.close()

test('catalog index rows carry their details; only hdl links count as handles', async () => {
  const { records } = await executeTool('searchArchieCatalog', { q: 'Aaron' })
  const idx = records.find(r => r.type === 'index')
  const item = records.find(r => r.type === 'item')
  assert.match(idx.details, /Reisdoel: Duitsland/)
  assert.match(idx.details, /vrouw \+ 3 kinderen/)
  assert.equal(idx.handle, null)
  assert.equal(idx.url, 'https://www.archieven.nl/nl/zoeken?mivast=0&minr=1')
  assert.equal(item.handle, 'https://hdl.handle.net/21.12105/B')
  assert.equal(item.url, 'https://www.archieven.nl/nl/zoeken?mivast=0&mizig=0&miadt=5&miguid=B')
  assert.equal(item.details, undefined)
})
