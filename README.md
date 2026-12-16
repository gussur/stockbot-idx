# Stockbot IDX

Scanner support & resistance saham BEI dengan rencana entry/exit untuk **scalping**, **swing**, dan **investing**.

## Cara kerja

| Gaya | Data | Sumber level | Satuan risiko |
|---|---|---|---|
| Scalping | Candle 15m (~4 hari) | Swing point 15m, pivot harian, high/low kemarin, VWAP, OHL hari ini | ATR 15m |
| Swing | Candle harian (~6 bln) | Swing point harian, pivot mingguan, EMA20, MA50, Bollinger, high/low 1 & 3 bln | ATR harian |
| Investing | Candle mingguan (~3 thn) | Swing point mingguan, pivot bulanan, MA200, high/low 52 mgg & 6 bln, Fibonacci | ATR mingguan |

Semua kandidat level diberi bobot, lalu digabung menjadi **zona konfluensi** (lebar dibatasi). Setiap gaya menghasilkan:
- **Rencana A, Buy on Weakness**: zona entry di support terkuat terdekat, SL di bawah zona dikurangi ATR, TP1/TP2 di resistance berikutnya.
- **Rencana B, Breakout**: entry setelah close di atas R1, SL di dalam zona R1, target ke resistance berikutnya.
- **Status**: AREA BELI / CICIL BERTAHAP / TUNGGU KOREKSI / TUNGGU BREAKOUT / SPEKULATIF / TUNGGU / R/R KURANG / HINDARI.

Semua harga dibulatkan ke fraksi BEI. Angka dihitung di `lib/levels.js` secara deterministik; Claude hanya menulis narasi (`/ai/:ticker`) dan tidak mengubah angka.

## Endpoint

- `GET /levels/:ticker`: level + rencana (tanpa AI)
- `GET /ai/:ticker`: narasi AI (butuh `ANTHROPIC_API_KEY`)
- `GET /health`

## Menjalankan

```bash
npm ci
npm run build
npm start          # http://localhost:3000
npm test           # unit test engine level
```

Dev dengan hot reload: `npm run server` dan `npm run dev` di dua terminal.

## Deploy (Railway)

- Variabel: `ANTHROPIC_API_KEY` (opsional, untuk narasi), `ANTHROPIC_MODEL` (opsional).
- Build: `npm run build`, Start: `npm start`. Node >= 20.12.
- Di **Settings → Networking**, port domain harus sama dengan port yang dicetak di log (`Stockbot IDX online di port ...`), biasanya `8080` dari variabel `PORT` Railway.
