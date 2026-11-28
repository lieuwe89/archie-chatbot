import { test } from 'node:test'
import assert from 'node:assert/strict'
import { oaiXml, extractMiRecords } from './scripts/harvest.js'

const FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><ListRecords><record>
<header><identifier>0046EE2DA5C04299AED62DD20DC4E27E</identifier><datestamp>2023-04-26</datestamp></header>
<metadata><record type="Nadere toegang per invnr"><recorditems>
  <item label="">Lijsten van verleende paspoorten (Toegangnr 3 inv.nr. 506), 1802-1805</item>
  <item label="beginjaar">1802</item><item label="eindjaar">1805</item>
  <item label="GUID">{0046EE2D-A5C0-4299-AED6-2DD20DC4E27E}</item>
  <item label="Toegangsnummer">3</item>
  <bron label="">https://example.org/toegang</bron>
</recorditems>
<record type="ID Document"><recorditems>
  <item label="">Samuel Aaron (Paspoorthouder), 1805-05-17</item>
  <item label="beginjaar">1805</item><item label="eindjaar">1805</item>
  <item label="GUID">{9630C3DE-FF48-43EB-B67E-6043524D2982}</item>
  <item label="Reisdoel">Duitsland</item>
  <bron label="">https://example.org/doc</bron>
</recorditems>
<record type="Persoon in akte"><recorditems>
  <item label="">Samuel Aaron</item>
  <item label="GUID">{3BBFD7A7-CD79-4621-AC5F-D8AE80FB0000}</item>
</recorditems></record>
</record></record></metadata></record>
<record><header status="deleted"><identifier>DEADBEEF</identifier><datestamp>2024-01-01</datestamp></header></record>
</ListRecords></OAI-PMH>`

test('extractMiRecords flattens nested MAIS records into item rows', () => {
  const [live, gone] = oaiXml.parse(FIXTURE)['OAI-PMH'].ListRecords.record
  const { topGuid, isDeleted, datestamp, rows } = extractMiRecords(live, 'NOW')
  assert.equal(topGuid, '0046EE2DA5C04299AED62DD20DC4E27E')
  assert.equal(isDeleted, false)
  assert.equal(datestamp, '2023-04-26')
  assert.equal(rows.length, 3)

  const [toegang, doc, person] = rows
  assert.equal(toegang.guid, 'mi-0046EE2DA5C04299AED62DD20DC4E27E-0046EE2DA5C04299AED62DD20DC4E27E')
  assert.equal(toegang.archive_no, '3')
  assert.equal(doc.title, 'Samuel Aaron (Paspoorthouder), 1805-05-17')
  assert.equal(doc.handle, 'https://example.org/doc')
  assert.equal(doc.date_from, 1805)
  assert.match(doc.description, /^ID Document/)
  assert.match(doc.description, /Reisdoel: Duitsland/)
  assert.match(doc.description, /Lijsten van verleende paspoorten/) // parent context is searchable
  assert.doesNotMatch(doc.description, /GUID|beginjaar/)
  // children inherit archive number, dates and link when they have none of their own
  assert.equal(person.archive_no, '3')
  assert.equal(person.date_from, 1805)
  assert.equal(person.handle, 'https://example.org/doc')
  assert.match(person.description, /Samuel Aaron \(Paspoorthouder\)/)

  const del = extractMiRecords(gone, 'NOW')
  assert.equal(del.isDeleted, true)
  assert.equal(del.topGuid, 'DEADBEEF')
  assert.deepEqual(del.rows, [])
})
