import express from 'express'
import { existsSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { analyzeTicker } from './lib/analysis.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

// .env hanya untuk lokal; di Railway variabel diisi lewat dashboard.
if (existsSync(join(__dirname, '.env'))) process.loadEnvFile(join(__dirname, '.env'))

const app = express()
app.use(express.json())
app.use(express.static(join(__dirname, 'dist')))

// ==========================================
// CACHE SEDERHANA (memori)
// ==========================================
const cache = new Map()
const LEVELS_TTL = 3 * 60 * 1000 // 3 menit
const AI_TTL = 15 * 60 * 1000 // 15 menit

function cached(key, ttl) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < ttl) return hit.v
  return null
}
function store(key, v) {
  if (cache.size > 500) cache.delete(cache.keys().next().value)
  cache.set(key, { t: Date.now(), v })
  return v
}

const inflight = new Map()
async function getLevels(ticker) {
  const key = `LV:${ticker}`
  const hit = cached(key, LEVELS_TTL)
  if (hit) return hit
  if (!inflight.has(key)) {
    inflight.set(key, analyzeTicker(ticker).finally(() => inflight.delete(key)))
  }
  const data = await inflight.get(key)
  if (!data.error) store(key, data)
  return data
}

const cleanTicker = t => String(t || '').toUpperCase().replace(/\.JK$/, '').replace(/[^A-Z0-9]/g, '').slice(0, 6)

// ==========================================
// 1. LEVEL S/R + RENCANA ENTRY/EXIT (tanpa AI)
// ==========================================
app.get('/levels/:ticker', async (req, res) => {
  const ticker = cleanTicker(req.params.ticker)
  if (ticker.length < 2) return res.status(400).json({ error: 'Kode saham tidak valid.' })
  try {
    const data = await getLevels(ticker)
    if (data.error) return res.status(404).json(data)
    res.json(data)
  } catch (e) {
    console.error(`Error levels ${ticker}:`, e.message)
    res.status(502).json({ error: 'Gagal mengambil data pasar. Coba lagi sebentar.', ticker })
  }
})

// ==========================================
// 2. NARASI AI (Claude) — prompt disusun di server, angka tidak boleh diubah
// ==========================================
const AI_SYSTEM = `Kamu analis teknikal saham BEI. Kamu menerima hasil perhitungan level support/resistance dan rencana trading yang SUDAH FINAL untuk tiga gaya: scalping, swing, investing.

Aturan:
- JANGAN mengubah, membulatkan ulang, atau mengarang angka. Kutip angka persis dari data.
- Jelaskan alasan level paling penting (konfluensi sumber), kondisi tren, dan apa yang harus dipantau (trigger batal/valid).
- Bahasa Indonesia lugas, tiap bagian 2-3 kalimat. Tidak ada janji profit.

Isi field: overall (gambaran umum), scalping, swing, investing.`

// Structured outputs: API menjamin respons sesuai skema ini
const AiNarrative = z.object({
  overall: z.string(),
  scalping: z.string(),
  swing: z.string(),
  investing: z.string(),
})

const AI_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'
let anthropic = null
const getClient = () => (anthropic ??= new Anthropic({ timeout: 90_000, maxRetries: 2 }))

function compactForAI(d) {
  const style = s => ({
    trend: s.trend, trendNotes: s.trendNotes, verdict: s.verdict, atr: s.atr,
    resistances: s.resistances.map(z => ({ range: `${z.low}-${z.high}`, strength: z.strength, sources: z.sources.slice(0, 4) })),
    supports: s.supports.map(z => ({ range: `${z.low}-${z.high}`, strength: z.strength, sources: z.sources.slice(0, 4) })),
    buyOnWeakness: s.plans.buyOnWeakness,
    breakout: s.plans.breakout,
    ...(s.context ? { context: s.context } : {}),
  })
  return {
    ticker: d.ticker, name: d.name, quote: d.quote, indicators: d.indicators,
    scalping: style(d.styles.scalping), swing: style(d.styles.swing), investing: style(d.styles.investing),
  }
}

app.get('/ai/:ticker', async (req, res) => {
  const ticker = cleanTicker(req.params.ticker)
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(503).json({ error: 'ANTHROPIC_API_KEY belum dipasang. Level & rencana tetap tersedia.' })

  const key = `AI:${ticker}`
  const hit = cached(key, AI_TTL)
  if (hit) return res.json(hit)

  try {
    const data = await getLevels(ticker)
    if (data.error) return res.status(404).json(data)

    const response = await getClient().beta.messages.parse({
      model: AI_MODEL,
      // Batas atas saja (yang ditagih hanya token terpakai). Model ini berpikir
      // dulu secara default dan token berpikir ikut dihitung di sini; batas 1500
      // sebelumnya membuat JSON terpotong.
      max_tokens: 16000,
      output_config: { effort: 'low', format: betaZodOutputFormat(AiNarrative) },
      // Jika classifier keamanan menolak, API otomatis mengulang di model cadangan
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: AI_SYSTEM,
      messages: [{ role: 'user', content: JSON.stringify(compactForAI(data)) }],
    })

    if (response.stop_reason === 'refusal') {
      console.error(`AI refusal ${ticker}:`, response.stop_details?.category)
      return res.status(502).json({ error: 'AI menolak menyusun narasi untuk saham ini.' })
    }
    if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
      console.error(`AI output tidak lengkap ${ticker}: stop_reason=${response.stop_reason}`, response.usage)
      return res.status(502).json({ error: 'Narasi AI tidak lengkap. Coba lagi sebentar.' })
    }
    res.json(store(key, response.parsed_output))
  } catch (e) {
    console.error(`Error AI ${ticker}:`, e.status ?? '', e.message)
    if (e instanceof Anthropic.AuthenticationError) {
      return res.status(502).json({ error: 'API key Anthropic tidak valid.' })
    }
    if (e instanceof Anthropic.RateLimitError) {
      return res.status(503).json({ error: 'Batas pemakaian AI tercapai. Coba lagi sebentar.' })
    }
    res.status(502).json({ error: 'Gagal menghubungi server AI.' })
  }
})

app.get('/health', (req, res) => res.json({ ok: true }))

app.get('*splat', (req, res) => {
  const index = join(__dirname, 'dist', 'index.html')
  if (!existsSync(index)) return res.status(500).send('Frontend belum di-build. Jalankan `npm run build`.')
  res.sendFile(index)
})

const PORT = process.env.PORT || 3000
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Stockbot IDX online di port ${PORT}`)
})
