// ==========================================================================
// PENGAMBILAN DATA (TradingView scanner + Yahoo chart) & PERAKITAN ANALISIS
// ==========================================================================
import {
  buildPlan, classicPivot, swingPoints, volumeProfile, roundNumbers,
  trendScore, ema, atr as calcAtr, roundTick,
} from './levels.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'

// Kolom TradingView. Suffix |15, |60, |1W, |1M = timeframe; [1] = candle sebelumnya.
const TV_COLUMNS = [
  'description', 'close', 'open', 'high', 'low', 'volume', 'change',
  'average_volume_10d_calc', 'average_volume_30d_calc', 'VWAP',
  // Candle hari/minggu/bulan sebelumnya → pivot
  'high[1]', 'low[1]', 'close[1]',
  'high[1]|1W', 'low[1]|1W', 'close[1]|1W',
  'high[1]|1M', 'low[1]|1M', 'close[1]|1M',
  // Volatilitas per timeframe
  'ATR', 'ATR|15', 'ATR|1W',
  // Trend & momentum
  'EMA20', 'EMA50', 'SMA20', 'SMA50', 'SMA200', 'EMA200',
  'RSI', 'RSI|15', 'RSI|1W', 'MACD.hist', 'MACD.hist|15', 'MACD.hist|1W',
  'Stoch.K', 'BB.upper', 'BB.lower',
  // Range referensi
  'High.1M', 'Low.1M', 'High.3M', 'Low.3M', 'High.6M', 'Low.6M',
  'price_52_week_high', 'price_52_week_low',
  'Perf.1M', 'Perf.3M', 'Perf.Y',
  // Fundamental ringkas (untuk konteks investing)
  'price_earnings_ttm', 'price_book_fq', 'return_on_equity', 'market_cap_basic',
]

export async function fetchTradingView(ticker) {
  const res = await fetch('https://scanner.tradingview.com/indonesia/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Referer: 'https://www.tradingview.com/' },
    body: JSON.stringify({ symbols: { tickers: [`IDX:${ticker}`] }, columns: TV_COLUMNS }),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`TradingView HTTP ${res.status}`)
  const json = await res.json()
  const row = json?.data?.[0]?.d
  if (!row) return null
  return Object.fromEntries(TV_COLUMNS.map((c, i) => [c, row[i]]))
}

export async function fetchCandles(ticker, range, interval) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}.JK?range=${range}&interval=${interval}`
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) })
    if (!res.ok) return []
    const r = (await res.json())?.chart?.result?.[0]
    const q = r?.indicators?.quote?.[0]
    if (!r?.timestamp || !q) return []
    return r.timestamp
      .map((t, i) => ({ time: t, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] }))
      .filter(c => [c.open, c.high, c.low, c.close].every(Number.isFinite) && c.high > 0)
  } catch {
    return []
  }
}

// --- Kandidat level dari candle (swing point + volume profile) -------------
function candleCandidates(candles, k, label, baseWeight = 1) {
  if (!candles || candles.length < 2 * k + 3) return []
  const { highs, lows } = swingPoints(candles, k)
  const out = [
    ...highs.map(h => ({ price: h.price, source: `Swing high ${label}`, weight: baseWeight * (0.6 + 0.6 * h.recency) })),
    ...lows.map(l => ({ price: l.price, source: `Swing low ${label}`, weight: baseWeight * (0.6 + 0.6 * l.recency) })),
  ]
  const vp = volumeProfile(candles)
  if (vp) out.push({ price: vp.poc, source: `Volume terbesar (POC) ${label}`, weight: 1.3 })
  return out
}

function pivotCandidates(pv, label, weight = 1) {
  if (!pv) return []
  return Object.entries(pv).map(([k, v]) => ({ price: v, source: `Pivot ${label} ${k}`, weight: k === 'P' ? weight : weight * 0.9 }))
}

const lvl = (price, source, weight) => (Number.isFinite(price) ? [{ price, source, weight }] : [])

const above = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? a > b : null)

/** Rakit analisis lengkap untuk satu emiten. */
export async function analyzeTicker(rawTicker) {
  const ticker = rawTicker.toUpperCase().replace(/\.JK$/, '').replace(/[^A-Z0-9]/g, '')
  if (!ticker) return { error: 'Kode saham tidak valid.' }

  const [tv, c15, c1d, c1w] = await Promise.all([
    fetchTradingView(ticker),
    fetchCandles(ticker, '5d', '15m'),
    fetchCandles(ticker, '1y', '1d'),
    fetchCandles(ticker, '5y', '1wk'),
  ])

  if (!tv || !Number.isFinite(tv.close)) {
    return { error: `Saham ${ticker} tidak ditemukan di BEI.`, ticker }
  }

  const price = tv.close
  const warnings = []
  if (c15.length === 0) warnings.push('Data intraday 15 menit tidak tersedia, level scalping hanya dari pivot harian.')
  if (c1d.length === 0) warnings.push('Histori harian tidak tersedia, level swing hanya dari pivot & MA.')
  if (c1w.length === 0) warnings.push('Histori mingguan tidak tersedia, level investing hanya dari pivot & MA.')

  const dailyPivot = classicPivot({ high: tv['high[1]'], low: tv['low[1]'], close: tv['close[1]'] })
  const weeklyPivot = classicPivot({ high: tv['high[1]|1W'], low: tv['low[1]|1W'], close: tv['close[1]|1W'] })
  const monthlyPivot = classicPivot({ high: tv['high[1]|1M'], low: tv['low[1]|1M'], close: tv['close[1]|1M'] })

  // ======================= SCALPING (15 menit) =======================
  const atr15 = tv['ATR|15'] ?? calcAtr(c15, 14)
  const ema20_15 = ema(c15.map(c => c.close), 20)
  const scalpCandidates = [
    ...candleCandidates(c15.slice(-104), 2, '15m'), // ~4 hari bursa terakhir
    ...pivotCandidates(dailyPivot, 'harian', 1.1),
    ...lvl(tv.VWAP, 'VWAP hari ini', 1.2),
    ...lvl(tv['high[1]'], 'High kemarin', 1.2),
    ...lvl(tv['low[1]'], 'Low kemarin', 1.2),
    ...lvl(tv.open, 'Open hari ini', 0.7),
    ...lvl(tv.high, 'High hari ini', 0.9),
    ...lvl(tv.low, 'Low hari ini', 0.9),
    ...roundNumbers(price, 0.04).map(p => ({ price: p, source: 'Angka psikologis', weight: 0.4 })),
  ]
  const scalpTrend = trendScore([
    [above(price, tv.VWAP), 'Harga di atas VWAP', 'Harga di bawah VWAP'],
    [above(price, ema20_15), 'Di atas EMA20 15m', 'Di bawah EMA20 15m'],
    [Number.isFinite(tv['MACD.hist|15']) ? tv['MACD.hist|15'] > 0 : null, 'MACD 15m positif', 'MACD 15m negatif'],
    [Number.isFinite(tv['RSI|15']) ? (tv['RSI|15'] > 50 ? true : tv['RSI|15'] < 45 ? false : null) : null,
      `RSI 15m ${tv['RSI|15']?.toFixed(0)} (kuat)`, `RSI 15m ${tv['RSI|15']?.toFixed(0)} (lemah)`],
    [above(price, dailyPivot?.P), 'Di atas pivot harian', 'Di bawah pivot harian'],
  ])
  const scalping = buildPlan('scalping', { price, atr: atr15, candidates: scalpCandidates, trend: scalpTrend })

  // ======================= SWING (harian) =======================
  const atrD = tv.ATR ?? calcAtr(c1d, 14)
  const swingCandidates = [
    ...candleCandidates(c1d.slice(-130), 3, 'harian'), // ~6 bulan
    ...pivotCandidates(weeklyPivot, 'mingguan', 1.1),
    ...lvl(tv.EMA20, 'EMA20 harian', 0.9),
    ...lvl(tv.SMA50, 'MA50 harian', 1.1),
    ...lvl(tv['BB.upper'], 'Bollinger atas', 0.6),
    ...lvl(tv['BB.lower'], 'Bollinger bawah', 0.6),
    ...lvl(tv['High.1M'], 'High 1 bulan', 1.2),
    ...lvl(tv['Low.1M'], 'Low 1 bulan', 1.2),
    ...lvl(tv['High.3M'], 'High 3 bulan', 1),
    ...lvl(tv['Low.3M'], 'Low 3 bulan', 1),
    ...roundNumbers(price, 0.15).map(p => ({ price: p, source: 'Angka psikologis', weight: 0.4 })),
  ]
  const swingTrend = trendScore([
    [above(price, tv.EMA20), 'Harga di atas EMA20', 'Harga di bawah EMA20'],
    [above(price, tv.SMA50), 'Harga di atas MA50', 'Harga di bawah MA50'],
    [above(tv.EMA20, tv.SMA50), 'EMA20 > MA50 (struktur naik)', 'EMA20 < MA50 (struktur turun)'],
    [Number.isFinite(tv['MACD.hist']) ? tv['MACD.hist'] > 0 : null, 'MACD harian positif', 'MACD harian negatif'],
    [Number.isFinite(tv.RSI) ? (tv.RSI > 55 ? true : tv.RSI < 45 ? false : null) : null,
      `RSI ${tv.RSI?.toFixed(0)} (momentum naik)`, `RSI ${tv.RSI?.toFixed(0)} (momentum lemah)`],
  ])
  const swing = buildPlan('swing', { price, atr: atrD, candidates: swingCandidates, trend: swingTrend })

  // ======================= INVESTING (mingguan) =======================
  const atrW = tv['ATR|1W'] ?? calcAtr(c1w, 14)
  const hi52 = tv.price_52_week_high
  const lo52 = tv.price_52_week_low
  const fib = Number.isFinite(hi52) && Number.isFinite(lo52) && hi52 > lo52
    ? [0.382, 0.5, 0.618].map(r => ({ price: hi52 - (hi52 - lo52) * r, source: `Fibonacci ${r * 100}% (52 minggu)`, weight: 0.8 }))
    : []
  const investCandidates = [
    ...candleCandidates(c1w.slice(-156), 2, 'mingguan', 1.2), // ~3 tahun
    ...pivotCandidates(monthlyPivot, 'bulanan', 1),
    ...lvl(tv.SMA200, 'MA200 harian', 1.4),
    ...lvl(tv.SMA50, 'MA50 harian', 0.7),
    ...lvl(hi52, 'High 52 minggu', 1.3),
    ...lvl(lo52, 'Low 52 minggu', 1.3),
    ...lvl(tv['High.6M'], 'High 6 bulan', 0.9),
    ...lvl(tv['Low.6M'], 'Low 6 bulan', 0.9),
    ...fib,
    ...roundNumbers(price, 0.4).map(p => ({ price: p, source: 'Angka psikologis', weight: 0.3 })),
  ]
  const investTrend = trendScore([
    [above(price, tv.SMA200), 'Harga di atas MA200 (tren primer naik)', 'Harga di bawah MA200 (tren primer turun)'],
    [above(tv.SMA50, tv.SMA200), 'MA50 > MA200 (golden cross)', 'MA50 < MA200 (death cross)'],
    [Number.isFinite(tv['MACD.hist|1W']) ? tv['MACD.hist|1W'] > 0 : null, 'MACD mingguan positif', 'MACD mingguan negatif'],
    [Number.isFinite(tv['Perf.Y']) ? (tv['Perf.Y'] > 0 ? true : tv['Perf.Y'] < -10 ? false : null) : null,
      `Kinerja 1 tahun +${tv['Perf.Y']?.toFixed(1)}%`, `Kinerja 1 tahun ${tv['Perf.Y']?.toFixed(1)}%`],
  ])
  const investing = buildPlan('investing', { price, atr: atrW, candidates: investCandidates, trend: investTrend })
  const pos52 = Number.isFinite(hi52) && Number.isFinite(lo52) && hi52 > lo52
    ? Number((((price - lo52) / (hi52 - lo52)) * 100).toFixed(0)) : null
  investing.context = {
    position52wPct: pos52,
    pe: tv.price_earnings_ttm != null ? Number(tv.price_earnings_ttm.toFixed(1)) : null,
    pbv: tv.price_book_fq != null ? Number(tv.price_book_fq.toFixed(2)) : null,
    roe: tv.return_on_equity != null ? Number(tv.return_on_equity.toFixed(1)) : null,
    marketCapT: tv.market_cap_basic != null ? Number((tv.market_cap_basic / 1e12).toFixed(1)) : null,
  }

  const prevClose = tv['close[1]']
  const volRatio = tv.average_volume_30d_calc ? tv.volume / tv.average_volume_30d_calc : null

  return {
    ticker,
    name: tv.description || ticker,
    timestamp: new Date().toISOString(),
    quote: {
      price,
      change: Number.isFinite(prevClose) ? price - prevClose : null,
      changePct: tv.change != null ? Number(tv.change.toFixed(2)) : null,
      open: tv.open, high: tv.high, low: tv.low,
      volume: tv.volume,
      volumeRatio: volRatio != null ? Number(volRatio.toFixed(2)) : null,
      vwap: tv.VWAP != null ? roundTick(tv.VWAP) : null,
    },
    indicators: {
      rsi: tv.RSI != null ? Number(tv.RSI.toFixed(1)) : null,
      rsi15: tv['RSI|15'] != null ? Number(tv['RSI|15'].toFixed(1)) : null,
      rsiW: tv['RSI|1W'] != null ? Number(tv['RSI|1W'].toFixed(1)) : null,
      macdHist: tv['MACD.hist'],
      stochK: tv['Stoch.K'],
      ema20: tv.EMA20, sma50: tv.SMA50, sma200: tv.SMA200,
      perf1M: tv['Perf.1M'], perf3M: tv['Perf.3M'], perfY: tv['Perf.Y'],
    },
    styles: { scalping, swing, investing },
    meta: {
      sources: ['TradingView scanner (snapshot & indikator)', 'Yahoo Finance (histori 15m / harian / mingguan)'],
      candles: { m15: c15.length, d1: c1d.length, w1: c1w.length },
      warnings,
    },
  }
}
