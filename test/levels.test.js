import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  tickSize, roundTick, classicPivot, swingPoints, clusterLevels, buildPlan, trendScore,
} from '../lib/levels.js'

test('fraksi harga BEI', () => {
  assert.equal(tickSize(150), 1)
  assert.equal(tickSize(200), 2)
  assert.equal(tickSize(1995), 5)
  assert.equal(tickSize(2000), 10)
  assert.equal(tickSize(5000), 25)
  assert.equal(roundTick(5712), 5700)
  assert.equal(roundTick(5712, 'up'), 5725)
  assert.equal(roundTick(2143, 'down'), 2140)
  assert.equal(roundTick(0.4), 1)
})

test('pivot klasik', () => {
  const p = classicPivot({ high: 110, low: 90, close: 100 })
  assert.equal(p.P, 100)
  assert.equal(p.R1, 110)
  assert.equal(p.S1, 90)
  assert.equal(p.R2, 120)
  assert.equal(p.S2, 80)
  assert.equal(classicPivot({ high: null, low: 1, close: 1 }), null)
})

test('swing point mendeteksi puncak dan lembah', () => {
  const closes = [10, 11, 12, 13, 12, 11, 10, 9, 10, 11, 12]
  const candles = closes.map(c => ({ high: c + 0.5, low: c - 0.5, close: c }))
  const { highs, lows } = swingPoints(candles, 2)
  assert.deepEqual(highs.map(h => h.index), [3])
  assert.deepEqual(lows.map(l => l.index), [7])
})

test('cluster tidak menggelembung melebihi toleransi', () => {
  const cands = [100, 101, 102, 103, 104, 105, 106].map(p => ({ price: p, source: 's', weight: 1 }))
  const zones = clusterLevels(cands, 2)
  for (const z of zones) assert.ok(z.high - z.low <= 2)
  assert.equal(zones.reduce((a, z) => a + z.strength, 0), 7)
})

const ctxBase = {
  price: 1000,
  atr: 20,
  candidates: [
    { price: 960, source: 'Swing low', weight: 1.5 },
    { price: 962, source: 'Pivot S1', weight: 1 },
    { price: 900, source: 'MA200', weight: 1.4 },
    { price: 1040, source: 'Swing high', weight: 1.5 },
    { price: 1042, source: 'Pivot R1', weight: 1 },
    { price: 1100, source: 'High 52w', weight: 1.3 },
    { price: 1102, source: 'Pivot R2', weight: 1 },
  ],
  trend: { score: 3, notes: [] },
}

for (const style of ['scalping', 'swing', 'investing']) {
  test(`rencana ${style} konsisten secara logika`, () => {
    const plan = buildPlan(style, ctxBase)
    const { buyOnWeakness: b, breakout: o } = plan.plans
    // urutan: SL < entry low <= entry high < TP1 <= TP2
    assert.ok(b.stopLoss < b.entry.low, 'SL di bawah entry')
    assert.ok(b.entry.low <= b.entry.high)
    assert.ok(b.entry.high <= ctxBase.price, 'BoW tidak di atas harga')
    assert.ok(b.tp1.low > b.entry.high, 'TP1 di atas entry')
    assert.ok(b.tp2.low >= b.tp1.low, 'TP2 >= TP1')
    assert.ok(o.entry.low > o.trigger, 'breakout di atas trigger')
    assert.ok(o.stopLoss < o.entry.low)
    assert.ok(o.tp1.low > o.entry.high)
    // support di bawah harga, resistance di atas
    for (const s of plan.supports) assert.ok(s.mid <= ctxBase.price)
    for (const r of plan.resistances) assert.ok(r.mid > ctxBase.price)
    // semua harga patuh fraksi
    for (const v of [b.stopLoss, b.entry.low, b.entry.high, b.tp1.low, b.tp2.high, o.entry.low, o.stopLoss]) {
      assert.equal(v % tickSize(v), 0, `${v} sesuai fraksi`)
    }
  })
}

test('tanpa resistance (ATH) memakai proyeksi ATR', () => {
  const plan = buildPlan('swing', { ...ctxBase, candidates: ctxBase.candidates.filter(c => c.price < 1000) })
  assert.equal(plan.projected, true)
  assert.ok(plan.plans.buyOnWeakness.tp1.low > 1000)
})

test('saham gocap tidak layak scalping', () => {
  const plan = buildPlan('scalping', { ...ctxBase, price: 25, atr: 1, candidates: [] })
  assert.equal(plan.verdict, 'HINDARI')
})

test('downtrend swing → TUNGGU', () => {
  const plan = buildPlan('swing', { ...ctxBase, trend: { score: -3, notes: [] } })
  assert.equal(plan.verdict, 'TUNGGU')
})

test('trendScore mengabaikan data null', () => {
  const t = trendScore([[true, 'a', 'b'], [false, 'c', 'd'], [null, 'e', 'f'], [true, 'g', 'h']])
  assert.equal(t.score, 1)
  assert.deepEqual(t.notes, ['a', 'd', 'g'])
})

test('saham murah: TP tetap di atas entry setelah pembulatan fraksi', () => {
  const plan = buildPlan('scalping', {
    price: 98, atr: 1.2,
    candidates: [
      { price: 96, source: 'a', weight: 2 }, { price: 99, source: 'b', weight: 2 },
      { price: 99.6, source: 'c', weight: 2 }, { price: 101, source: 'd', weight: 2 },
    ],
    trend: { score: 0, notes: [] },
  })
  const { buyOnWeakness: b, breakout: o } = plan.plans
  assert.ok(b.tp1.low > b.entry.high)
  assert.ok(o.tp1.low > o.entry.high)
  assert.ok(o.tp2.low >= o.tp1.low)
})
