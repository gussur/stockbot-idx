// ==========================================================================
// ENGINE SUPPORT / RESISTANCE + RENCANA TRADING
// Semua angka dihitung deterministik dari data pasar. AI hanya menarasikan.
// ==========================================================================

// --- Fraksi harga BEI ------------------------------------------------------
export function tickSize(price) {
  if (price < 200) return 1
  if (price < 500) return 2
  if (price < 2000) return 5
  if (price < 5000) return 10
  return 25
}

export function roundTick(price, mode = 'nearest') {
  if (price == null || !Number.isFinite(price)) return null
  if (price <= 0) return 1
  const t = tickSize(price)
  const fn = mode === 'down' ? Math.floor : mode === 'up' ? Math.ceil : Math.round
  return Math.max(1, fn(price / t) * t)
}

// --- Pivot klasik dari candle periode sebelumnya ---------------------------
export function classicPivot(bar) {
  if (!bar || ![bar.high, bar.low, bar.close].every(Number.isFinite)) return null
  const { high: h, low: l, close: c } = bar
  const p = (h + l + c) / 3
  return {
    P: p,
    R1: 2 * p - l, S1: 2 * p - h,
    R2: p + (h - l), S2: p - (h - l),
    R3: h + 2 * (p - l), S3: l - 2 * (h - p),
  }
}

// --- Indikator sederhana dari candle ---------------------------------------
export function ema(values, period) {
  const v = values.filter(Number.isFinite)
  if (v.length < period) return null
  const k = 2 / (period + 1)
  let e = v.slice(0, period).reduce((a, b) => a + b, 0) / period
  for (let i = period; i < v.length; i++) e = v[i] * k + e * (1 - k)
  return e
}

export function atr(candles, period = 14) {
  if (!candles || candles.length < 2) return null
  const trs = []
  for (let i = 1; i < candles.length; i++) {
    const { high, low } = candles[i]
    const pc = candles[i - 1].close
    trs.push(Math.max(high - low, Math.abs(high - pc), Math.abs(low - pc)))
  }
  const slice = trs.slice(-period)
  return slice.reduce((a, b) => a + b, 0) / slice.length
}

// --- Swing high / low (fractal) --------------------------------------------
export function swingPoints(candles, k = 3) {
  const highs = []
  const lows = []
  for (let i = k; i < candles.length - k; i++) {
    let isHigh = true
    let isLow = true
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue
      if (candles[j].high > candles[i].high) isHigh = false
      if (candles[j].low < candles[i].low) isLow = false
    }
    // recency: 0 (paling lama) .. 1 (paling baru)
    const recency = i / (candles.length - 1)
    if (isHigh) highs.push({ price: candles[i].high, index: i, recency })
    if (isLow) lows.push({ price: candles[i].low, index: i, recency })
  }
  return { highs, lows }
}

// --- Volume profile: harga dengan transaksi terbanyak (POC) ----------------
export function volumeProfile(candles, bins = 24) {
  const valid = candles.filter(c => Number.isFinite(c.volume) && c.volume > 0)
  if (valid.length < 10) return null
  const lo = Math.min(...valid.map(c => c.low))
  const hi = Math.max(...valid.map(c => c.high))
  if (hi <= lo) return null
  const step = (hi - lo) / bins
  const hist = new Array(bins).fill(0)
  for (const c of valid) {
    const tp = (c.high + c.low + c.close) / 3
    const idx = Math.min(bins - 1, Math.floor((tp - lo) / step))
    hist[idx] += c.volume
  }
  const total = hist.reduce((a, b) => a + b, 0)
  const nodes = hist
    .map((vol, i) => ({ price: lo + step * (i + 0.5), share: vol / total }))
    .sort((a, b) => b.share - a.share)
  return { poc: nodes[0].price, nodes: nodes.slice(0, 3) }
}

// --- Gabungkan kandidat level yang berdekatan menjadi ZONA -----------------
// `tolerance` = lebar maksimum satu zona (mencegah zona "menggelembung").
export function clusterLevels(candidates, tolerance) {
  const sorted = candidates
    .filter(c => Number.isFinite(c.price) && c.price > 0)
    .sort((a, b) => a.price - b.price)
  const zones = []
  for (const c of sorted) {
    const last = zones[zones.length - 1]
    if (last && c.price - last.low <= tolerance) {
      last.items.push(c)
      last.high = c.price
    } else {
      zones.push({ low: c.price, high: c.price, items: [c] })
    }
  }
  return zones.map(z => {
    const w = z.items.reduce((a, b) => a + b.weight, 0)
    const mid = z.items.reduce((a, b) => a + b.price * b.weight, 0) / w
    return {
      low: z.low,
      high: z.high,
      mid,
      strength: Number(w.toFixed(2)),
      sources: [...new Set(z.items.map(i => i.source))],
    }
  })
}

// --- Angka psikologis (bulat) di sekitar harga -----------------------------
export function roundNumbers(price, spanPct) {
  const step = price < 200 ? 10 : price < 500 ? 25 : price < 2000 ? 50 : price < 5000 ? 100 : price < 10000 ? 250 : 500
  const out = []
  const lo = price * (1 - spanPct)
  const hi = price * (1 + spanPct)
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) out.push(p)
  return out
}

// --- Konfigurasi per gaya trading ------------------------------------------
export const STYLE_CONFIG = {
  scalping: {
    label: 'Scalping',
    horizon: 'Menit – jam (intraday). Tutup posisi sebelum penutupan 15:50 WIB.',
    timeframe: '15 menit',
    maxDistPct: 0.05,
    tolAtr: 0.5,
    entryAtr: 0.3,
    slAtr: 0.6,
    minTargetAtr: 0.5,
    minRR: 1.5,
  },
  swing: {
    label: 'Swing',
    horizon: '3 hari – 4 minggu.',
    timeframe: 'Harian',
    maxDistPct: 0.18,
    tolAtr: 0.35,
    entryAtr: 0.25,
    slAtr: 0.75,
    minTargetAtr: 0.75,
    minRR: 2,
  },
  investing: {
    label: 'Investing',
    horizon: '3 – 12 bulan ke atas. Akumulasi bertahap, bukan sekali beli.',
    timeframe: 'Mingguan',
    maxDistPct: 0.6,
    tolAtr: 0.3,
    entryAtr: 0.25,
    slAtr: 1,
    minTargetAtr: 1,
    minRR: 2.5,
  },
}

const fmtZone = (z, price) => ({
  low: roundTick(z.low, 'down'),
  high: roundTick(z.high, 'up'),
  mid: roundTick(z.mid),
  distancePct: Number((((z.mid - price) / price) * 100).toFixed(2)),
  strength: z.strength,
  sources: z.sources,
})

/**
 * Bangun level S/R + rencana entry/exit untuk satu gaya trading.
 * @param {string} style  'scalping' | 'swing' | 'investing'
 * @param {object} ctx    { price, atr, candidates:[{price,source,weight}], trend:{score,notes[]} }
 */
export function buildPlan(style, ctx) {
  const cfg = STYLE_CONFIG[style]
  const { price } = ctx
  const unit = ctx.atr && ctx.atr > 0 ? ctx.atr : price * (style === 'scalping' ? 0.006 : style === 'swing' ? 0.025 : 0.06)
  const tol = Math.max(cfg.tolAtr * unit, 2 * tickSize(price))

  const inRange = ctx.candidates.filter(
    c => Number.isFinite(c.price) && Math.abs(c.price - price) / price <= cfg.maxDistPct
  )
  const zones = clusterLevels(inRange, tol)

  // Zona yang "menempel" harga sekarang dianggap support jika mid <= harga
  let supports = zones.filter(z => z.mid <= price).sort((a, b) => b.mid - a.mid)
  let resistances = zones.filter(z => z.mid > price).sort((a, b) => a.mid - b.mid)

  // Utamakan zona yang kuat (konfluensi >= 2 sumber), tapi jangan sampai kosong
  const strong = arr => {
    const s = arr.filter(z => z.strength >= 1.8)
    return s.length >= 2 ? s : arr
  }
  supports = strong(supports).slice(0, 3)
  resistances = strong(resistances) // dipotong 3 hanya saat ditampilkan

  const tick = tickSize(price)
  const projZone = (p, src = 'Proyeksi ATR') =>
    ({ low: p - tol / 2, high: p + tol / 2, mid: p, strength: 0, sources: [src] })
  let projected = false

  // Lengkapi minimal 2 support & 2 resistance (proyeksi ATR bila di pucuk/dasar)
  while (resistances.length < 3) {
    const base = resistances.length ? resistances[resistances.length - 1].high : price
    resistances.push(projZone(base + (resistances.length ? 1.5 : 2) * unit))
  }
  while (supports.length < 2) {
    const base = supports.length ? supports[supports.length - 1].low : price
    supports.push(projZone(Math.max(tick, base - (supports.length ? 1.5 : 2) * unit)))
  }

  // Target = resistance pertama yang benar-benar di atas harga masuk
  const minGap = Math.max(cfg.minTargetAtr * unit, 2 * tick)
  const targetsAbove = (level, n) => {
    const out = resistances.filter(z => z.low >= level + minGap).slice(0, n)
    if (out.some(z => z.sources.includes('Proyeksi ATR'))) projected = true
    while (out.length < n) {
      const base = out.length ? out[out.length - 1].high : level
      out.push(projZone(base + 1.5 * unit))
      projected = true
    }
    return out
  }
  // Rentang jual; tidak pernah menyentuh/di bawah harga masuk (floor)
  const exitRange = (z, floor) => {
    const minLow = roundTick(floor + tickSize(floor), 'up')
    const low = Math.max(roundTick(Math.max(z.low - 0.1 * unit, z.low - tol / 2), 'down'), minLow)
    return { low, high: Math.max(low, roundTick(z.mid)) }
  }

  const [S1] = supports
  const [R1] = resistances

  // ---- Rencana A: Buy on Weakness di S1 ----
  const bowLow = roundTick(S1.low, 'down')
  const bowEntryHigh = Math.max(bowLow, roundTick(Math.min(S1.high + cfg.entryAtr * unit, price)))
  const bowMid = (bowLow + bowEntryHigh) / 2
  const bowSLsafe = Math.min(roundTick(S1.low - cfg.slAtr * unit, 'down'), bowLow - tick)
  const [bt1, bt2] = targetsAbove(bowEntryHigh, 2)
  const tp1 = exitRange(bt1, bowEntryHigh)
  const tp2 = exitRange(bt2, tp1.low)
  // R/R dihitung ke target final (TP2); TP1 = ambil sebagian profit
  const rrBow1 = (tp1.low - bowMid) / Math.max(bowMid - bowSLsafe, tick)
  const rrBow = (tp2.low - bowMid) / Math.max(bowMid - bowSLsafe, tick)

  // ---- Rencana B: Breakout di atas R1 ----
  const trigger = roundTick(R1.high, 'up')
  const boLow = trigger + tickSize(trigger)
  const boHigh = Math.max(boLow, roundTick(R1.high + cfg.entryAtr * unit, 'up'))
  const boMid = (boLow + boHigh) / 2
  const boSL = Math.min(roundTick(R1.low - 0.5 * cfg.slAtr * unit, 'down'), boLow - 2 * tick)
  const [boT1, boT2] = targetsAbove(boHigh, 2)
  const boTP = exitRange(boT1, boHigh)
  const boTP2 = exitRange(boT2, boTP.low)
  const rrBo = (boTP2.low - boMid) / Math.max(boMid - boSL, tick)

  // ---- Penilaian tren & vonis ----
  const score = ctx.trend?.score ?? 0
  const trend = score >= 2 ? 'UPTREND' : score <= -2 ? 'DOWNTREND' : 'SIDEWAYS'
  const distToEntry = (price - bowEntryHigh) / unit // dalam satuan ATR

  const tickPct = (tick / price) * 100
  let verdict
  let reason
  if (style === 'scalping' && tickPct > 2) {
    verdict = 'HINDARI'
    reason = `Fraksi harga terlalu besar (1 tick = ${tickPct.toFixed(1)}%). Scalping tidak efisien, spread & biaya menggerus profit.`
  } else if (trend === 'DOWNTREND' && style === 'investing' && rrBow >= cfg.minRR && distToEntry <= 0.5) {
    verdict = 'CICIL BERTAHAP'
    reason = 'Tren primer masih turun, tapi harga di support kuat dengan R/R baik. Cicil 3 tahap di zona entry; tambah porsi hanya setelah harga kembali di atas MA200.'
  } else if (trend === 'DOWNTREND' && style !== 'scalping') {
    verdict = 'TUNGGU'
    reason = 'Tren turun. Tunggu harga bertahan di support + konfirmasi pembalikan (candle reversal/volume) sebelum masuk.'
  } else if (rrBow < cfg.minRR && rrBo < cfg.minRR) {
    verdict = 'R/R KURANG'
    reason = `Jarak ke resistance terlalu dekat dibanding risiko (R/R < 1:${cfg.minRR}). Hindari kejar harga.`
  } else if (rrBow >= cfg.minRR && distToEntry <= 0.5 && trend === 'DOWNTREND') {
    verdict = 'SPEKULATIF'
    reason = 'Tren intraday turun. Hanya untuk pantulan cepat di support: lot kecil, disiplin cut loss, ambil profit di TP1.'
  } else if (rrBow >= cfg.minRR && distToEntry <= 0.5) {
    verdict = 'AREA BELI'
    reason = 'Harga sedang di/dekat zona entry dengan R/R memadai.'
  } else if (rrBow >= cfg.minRR) {
    verdict = 'TUNGGU KOREKSI'
    reason = 'Setup bagus tapi harga masih di atas zona entry. Pasang antrean di zona entry, jangan kejar.'
  } else {
    verdict = 'TUNGGU BREAKOUT'
    reason = 'Ruang naik dari support sempit. Lebih aman masuk saat breakout di atas resistance terdekat.'
  }

  const pct = (a, b) => Number((((a - b) / b) * 100).toFixed(2))

  return {
    style,
    label: cfg.label,
    horizon: cfg.horizon,
    timeframe: cfg.timeframe,
    atr: roundTick(unit),
    trend,
    trendScore: score,
    trendNotes: ctx.trend?.notes ?? [],
    verdict,
    reason,
    resistances: resistances.slice(0, 3).map(z => fmtZone(z, price)),
    supports: supports.slice(0, 3).map(z => fmtZone(z, price)),
    plans: {
      buyOnWeakness: {
        entry: { low: bowLow, high: bowEntryHigh },
        stopLoss: bowSLsafe,
        tp1, tp2,
        riskPct: pct(bowSLsafe, bowMid),
        rewardPct: pct(tp2.low, bowMid),
        rr1: Number(rrBow1.toFixed(2)),
        rr: Number(rrBow.toFixed(2)),
        note: `Antre beli di zona support ${bowLow}–${bowEntryHigh}. Cut loss bila close di bawah ${bowSLsafe}.`,
      },
      breakout: {
        trigger,
        entry: { low: boLow, high: boHigh },
        stopLoss: boSL,
        tp1: boTP,
        tp2: boTP2,
        riskPct: pct(boSL, boMid),
        rewardPct: pct(boTP2.low, boMid),
        rr: Number(rrBo.toFixed(2)),
        note: `Masuk hanya jika ${style === 'scalping' ? 'candle 15m' : style === 'swing' ? 'candle harian' : 'candle mingguan'} close di atas ${trigger} dengan volume naik.`,
      },
    },
    projected,
    tickPct: Number(tickPct.toFixed(2)),
    minRR: cfg.minRR,
  }
}

// --- Skor tren per gaya (positif = bullish) --------------------------------
export function trendScore(checks) {
  let score = 0
  const notes = []
  for (const [cond, up, down] of checks) {
    if (cond === true) { score += 1; notes.push(up) }
    else if (cond === false) { score -= 1; notes.push(down) }
  }
  return { score, notes }
}
