import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCsv, csvFilename } from '../src/export.js'
import { buildPlan } from '../lib/levels.js'

const ctx = {
  price: 1000, atr: 20, trend: { score: 2, notes: [] },
  candidates: [
    { price: 960, source: 'Swing low; "kuat"', weight: 2 },
    { price: 1040, source: 'Pivot R1', weight: 2 },
    { price: 1100, source: 'High 52w', weight: 2 },
  ],
}
const data = {
  ticker: 'TEST', name: 'PT Uji, Tbk', timestamp: '2026-12-16T03:00:00Z',
  quote: { price: 1000, changePct: -1.25 },
  styles: { scalping: buildPlan('scalping', ctx), swing: buildPlan('swing', ctx), investing: buildPlan('investing', ctx) },
}

test('CSV: BOM, pemisah titik koma, desimal koma, kutip aman', () => {
  const csv = buildCsv(data, { overall: 'Umum; ada "kutip"', scalping: 'a', swing: 'b', investing: 'c' })
  assert.ok(csv.startsWith('﻿'))
  assert.match(csv, /Perubahan %;-1,25/)
  assert.match(csv, /"Umum; ada ""kutip"""/)
  assert.match(csv, /"Swing low; ""kuat"""/)
  // 3 gaya x 2 rencana
  const planRows = csv.split('\r\n').filter((l) => /;(Buy on Weakness|Breakout);/.test(l))
  assert.equal(planRows.length, 6)
  // tiap baris rencana punya 15 kolom
  for (const l of planRows) assert.equal(l.match(/;/g).length, 14)
})

test('CSV tanpa narasi AI tidak memuat bagian narasi', () => {
  assert.doesNotMatch(buildCsv(data, null), /NARASI AI/)
  assert.doesNotMatch(buildCsv(data, { error: 'x' }), /NARASI AI/)
})

test('nama file memakai tanggal WIB', () => {
  assert.equal(csvFilename({ ticker: 'BBCA', timestamp: '2026-12-16T20:00:00Z' }), 'stockbot-BBCA-2026-12-17.csv')
})
