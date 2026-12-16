import { useState, useRef } from "react";

const POPULAR_STOCKS = ["BBCA", "BBRI", "BMRI", "TLKM", "ASII", "ANTM", "BREN", "ADRO", "ICBP", "GOTO"];
const STYLES = ["scalping", "swing", "investing"];

const C = {
  bg: "#050a0f", text: "#c8d8e8", dim: "#4a6a7a", faint: "#2a4a5a", accent: "#00aaff",
  up: "#00ff88", down: "#ff4466", warn: "#ffcc00", white: "#ffffff",
};

const rp = (v) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("id-ID"));
const range = (r) => (r ? (r.low === r.high ? rp(r.low) : `${rp(r.low)} – ${rp(r.high)}`) : "—");
const signed = (v, suffix = "%") => (v == null ? "—" : `${v > 0 ? "+" : ""}${v}${suffix}`);

const VERDICT_COLOR = {
  "AREA BELI": C.up, "CICIL BERTAHAP": C.up, "TUNGGU KOREKSI": C.warn, "TUNGGU BREAKOUT": C.warn,
  "SPEKULATIF": "#ff9944", "TUNGGU": "#ff9944", "R/R KURANG": C.down, "HINDARI": C.down,
};
const TREND_COLOR = { UPTREND: C.up, DOWNTREND: C.down, SIDEWAYS: C.warn };
const TREND_ICON = { UPTREND: "▲", DOWNTREND: "▼", SIDEWAYS: "◆" };

const card = {
  background: "rgba(0,0,0,0.45)", border: "1px solid rgba(0,170,255,0.2)",
  borderRadius: "8px", padding: "16px",
};
const label = { fontSize: "10px", color: C.dim, letterSpacing: "2px", marginBottom: "10px", textTransform: "uppercase" };

export default function App() {
  const [ticker, setTicker] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [ai, setAi] = useState(null);
  const [aiState, setAiState] = useState("idle");
  const [error, setError] = useState(null);
  const [active, setActive] = useState("swing");
  const [history, setHistory] = useState([]);
  const reqId = useRef(0);

  const analyze = async (code) => {
    const stockCode = (code || ticker).toUpperCase().trim();
    if (!stockCode) return;
    const id = ++reqId.current;
    setTicker(stockCode);
    setLoading(true);
    setError(null);
    setData(null);
    setAi(null);
    setAiState("idle");

    try {
      const res = await fetch(`/levels/${encodeURIComponent(stockCode)}`);
      const json = await res.json();
      if (id !== reqId.current) return;
      if (!res.ok || json.error) {
        setError(json.error || "Gagal mengambil data.");
        return;
      }
      setData(json);
      setHistory((prev) => [
        { ticker: json.ticker, verdict: json.styles.swing.verdict },
        ...prev.filter((h) => h.ticker !== json.ticker).slice(0, 5),
      ]);

      // Narasi AI dimuat terpisah agar level langsung tampil
      setAiState("loading");
      fetch(`/ai/${encodeURIComponent(stockCode)}`)
        .then((r) => r.json())
        .then((a) => {
          if (id !== reqId.current) return;
          if (a.error) { setAiState("error"); setAi({ error: a.error }); }
          else { setAi(a); setAiState("done"); }
        })
        .catch(() => id === reqId.current && setAiState("error"));
    } catch (e) {
      if (id === reqId.current) setError("Gagal terhubung ke server. Periksa koneksi lalu coba lagi.");
      console.error(e);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "'Courier New', monospace", position: "relative" }}>
      <div style={{
        position: "fixed", inset: 0, opacity: 0.03, pointerEvents: "none",
        backgroundImage: "linear-gradient(#00aaff 1px, transparent 1px), linear-gradient(90deg, #00aaff 1px, transparent 1px)",
        backgroundSize: "40px 40px",
      }} />

      <div style={{ maxWidth: "980px", margin: "0 auto", padding: "24px 16px", position: "relative" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <div style={{ fontSize: "11px", letterSpacing: "4px", color: C.accent }}>◉ IDX SUPPORT & RESISTANCE SCANNER ◉</div>
          <h1 style={{ fontSize: "28px", fontWeight: 900, margin: "6px 0 0", letterSpacing: "2px", fontFamily: "Georgia, serif" }}>
            <span style={{ color: C.accent }}>STOCK</span><span style={{ color: C.white }}>BOT</span>
            <span style={{ color: C.accent, fontSize: "14px", marginLeft: "8px", verticalAlign: "middle" }}>BEI</span>
          </h1>
          <p style={{ fontSize: "11px", color: C.dim, marginTop: "4px", letterSpacing: "1px" }}>
            SCALPING · SWING · INVESTING — ZONA ENTRY & EXIT PER EMITEN
          </p>
        </div>

        {/* Search */}
        <div style={{ ...card, background: "rgba(0,170,255,0.05)", marginBottom: "20px" }}>
          <div style={{ display: "flex", gap: "10px" }}>
            <div style={{ flex: 1, position: "relative" }}>
              <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: C.accent }}>$</span>
              <input
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && analyze()}
                placeholder="Kode saham... (BBCA, TLKM, ANTM)"
                maxLength={6}
                style={{
                  width: "100%", padding: "12px 12px 12px 28px", background: "rgba(0,0,0,0.4)",
                  border: "1px solid rgba(0,170,255,0.3)", borderRadius: "6px", color: C.white,
                  fontSize: "16px", fontFamily: "inherit", letterSpacing: "2px", outline: "none",
                }}
              />
            </div>
            <button onClick={() => analyze()} disabled={loading} style={{
              padding: "12px 20px", background: "rgba(0,170,255,0.2)", border: "1px solid rgba(0,170,255,0.5)",
              borderRadius: "6px", color: C.accent, cursor: loading ? "wait" : "pointer", fontFamily: "inherit",
              fontSize: "13px", letterSpacing: "1px", whiteSpace: "nowrap",
            }}>
              {loading ? "SCANNING..." : "ANALISIS →"}
            </button>
          </div>
          <div style={{ marginTop: "12px", display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
            <span style={{ fontSize: "10px", color: C.dim, marginRight: "4px" }}>POPULER:</span>
            {POPULAR_STOCKS.map((s) => (
              <Chip key={s} onClick={() => analyze(s)}>{s}</Chip>
            ))}
          </div>
          {history.length > 0 && (
            <div style={{ marginTop: "8px", display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
              <span style={{ fontSize: "10px", color: C.dim, marginRight: "4px" }}>RIWAYAT:</span>
              {history.map((h) => (
                <Chip key={h.ticker} onClick={() => analyze(h.ticker)}>
                  <span style={{ color: VERDICT_COLOR[h.verdict] || C.dim }}>●</span> {h.ticker}
                </Chip>
              ))}
            </div>
          )}
        </div>

        {loading && (
          <div style={{ ...card, textAlign: "center", padding: "40px" }}>
            <div style={{ fontSize: "11px", color: C.accent, letterSpacing: "3px", animation: "blink 1s infinite" }}>◈ MENGHITUNG LEVEL...</div>
            <div style={{ marginTop: "10px", fontSize: "10px", color: C.faint }}>
              Candle 15m · harian · mingguan → swing point · pivot · volume profile · MA → zona konfluensi
            </div>
          </div>
        )}

        {error && (
          <div style={{ padding: "16px", background: "rgba(255,68,102,0.1)", border: "1px solid rgba(255,68,102,0.3)", borderRadius: "8px", color: C.down, fontSize: "13px" }}>
            ⚠ {error}
          </div>
        )}

        {data && !loading && (
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "14px" }}>
            <QuoteCard data={data} />
            <SummaryTable data={data} active={active} onPick={setActive} />
            <StyleTabs active={active} onPick={setActive} styles={data.styles} />
            <StyleDetail plan={data.styles[active]} price={data.quote.price} />
            <AiCard ai={ai} state={aiState} active={active} />
            {data.meta.warnings.length > 0 && (
              <div style={{ fontSize: "11px", color: C.warn }}>
                {data.meta.warnings.map((w) => <div key={w}>⚠ {w}</div>)}
              </div>
            )}
            <Method />
            <div style={{ fontSize: "10px", color: C.faint, textAlign: "center", padding: "8px", lineHeight: 1.6 }}>
              ⚠ Bukan rekomendasi investasi. Level dihitung otomatis dari data historis dan bisa gagal ditembus/dipertahankan.
              Data TradingView & Yahoo bisa tertunda ±10–15 menit. Selalu pakai stop loss dan atur ukuran posisi.
            </div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.5} }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 0; background: ${C.bg}; }
        input::placeholder { color: ${C.faint}; }
        button:hover { filter: brightness(1.3); }
        .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 12px; }
        .grid2 > * { min-width: 0; }
        .scroll-x { overflow-x: auto; }
        table { border-collapse: collapse; width: 100%; }
      `}</style>
    </div>
  );
}

function Chip({ children, onClick }) {
  return (
    <button onClick={onClick} style={{
      padding: "3px 10px", background: "rgba(0,170,255,0.07)", border: "1px solid rgba(0,170,255,0.15)",
      borderRadius: "4px", color: "#5a8aaa", cursor: "pointer", fontSize: "11px", fontFamily: "inherit", letterSpacing: "1px",
    }}>{children}</button>
  );
}

function QuoteCard({ data }) {
  const q = data.quote;
  const up = (q.changePct ?? 0) >= 0;
  return (
    <div style={{ ...card, display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "12px", alignItems: "center" }}>
      <div>
        <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
          <span style={{ fontSize: "28px", fontWeight: 900, color: C.white, letterSpacing: "2px" }}>{data.ticker}</span>
          <span style={{ fontSize: "12px", color: C.dim }}>IDX</span>
        </div>
        <div style={{ fontSize: "13px", color: "#7a9aaa" }}>{data.name}</div>
        <div style={{ fontSize: "11px", color: C.dim, marginTop: "6px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <span>O {rp(q.open)}</span><span>H {rp(q.high)}</span><span>L {rp(q.low)}</span>
          <span>VWAP {rp(q.vwap)}</span>
          <span>Vol {q.volumeRatio != null ? `${q.volumeRatio}x rata2` : "—"}</span>
        </div>
      </div>
      <div style={{ textAlign: "right" }}>
        <div style={{ fontSize: "30px", fontWeight: 900, color: C.white }}>Rp {rp(q.price)}</div>
        <div style={{ fontSize: "14px", color: up ? C.up : C.down }}>
          {q.change != null ? `${up ? "+" : ""}${rp(q.change)} ` : ""}({signed(q.changePct)})
        </div>
        <div style={{ fontSize: "10px", color: C.faint, marginTop: "4px" }}>
          {new Date(data.timestamp).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB
        </div>
      </div>
    </div>
  );
}

function SummaryTable({ data, active, onPick }) {
  const th = { fontSize: "10px", color: C.dim, letterSpacing: "1px", textAlign: "left", padding: "6px 8px", fontWeight: "normal", whiteSpace: "nowrap" };
  const td = { fontSize: "12px", padding: "8px", borderTop: "1px solid rgba(0,170,255,0.1)", whiteSpace: "nowrap" };
  return (
    <div style={card}>
      <div style={label}>Ringkasan rencana (beli di support)</div>
      <div className="scroll-x">
        <table>
          <thead>
            <tr>
              <th style={th}>GAYA</th><th style={th}>STATUS</th><th style={th}>ZONA ENTRY</th>
              <th style={th}>STOP LOSS</th><th style={th}>TP1</th><th style={th}>TP2</th><th style={th}>R/R</th>
            </tr>
          </thead>
          <tbody>
            {STYLES.map((k) => {
              const s = data.styles[k];
              const b = s.plans.buyOnWeakness;
              return (
                <tr key={k} onClick={() => onPick(k)} style={{ cursor: "pointer", background: active === k ? "rgba(0,170,255,0.08)" : "transparent" }}>
                  <td style={{ ...td, color: C.white, fontWeight: "bold" }}>{s.label}</td>
                  <td style={{ ...td, color: VERDICT_COLOR[s.verdict], fontWeight: "bold" }}>{s.verdict}</td>
                  <td style={td}>{range(b.entry)}</td>
                  <td style={{ ...td, color: C.down }}>{rp(b.stopLoss)}</td>
                  <td style={{ ...td, color: C.up }}>{range(b.tp1)}</td>
                  <td style={{ ...td, color: C.up }}>{range(b.tp2)}</td>
                  <td style={{ ...td, color: b.rr >= s.minRR ? C.up : C.warn }}>1:{b.rr}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StyleTabs({ active, onPick, styles }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
      {STYLES.map((k) => {
        const s = styles[k];
        const on = active === k;
        return (
          <button key={k} onClick={() => onPick(k)} style={{
            padding: "10px 6px", borderRadius: "6px", cursor: "pointer", fontFamily: "inherit",
            background: on ? "rgba(0,170,255,0.18)" : "rgba(0,0,0,0.4)",
            border: `1px solid ${on ? C.accent : "rgba(0,170,255,0.15)"}`, color: on ? C.white : C.dim,
          }}>
            <div style={{ fontSize: "13px", fontWeight: "bold", letterSpacing: "1px" }}>{s.label.toUpperCase()}</div>
            <div style={{ fontSize: "10px", marginTop: "3px", color: TREND_COLOR[s.trend] }}>{TREND_ICON[s.trend]} {s.trend}</div>
          </button>
        );
      })}
    </div>
  );
}

function StyleDetail({ plan, price }) {
  const vc = VERDICT_COLOR[plan.verdict] || C.warn;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "12px" }}>
      <div className="grid2">
        {/* Verdict + trend */}
        <div style={{ ...card, borderColor: `${vc}55` }}>
          <div style={label}>Status {plan.label} · TF {plan.timeframe}</div>
          <div style={{ fontSize: "24px", fontWeight: 900, color: vc, letterSpacing: "2px" }}>{plan.verdict}</div>
          <p style={{ fontSize: "12px", color: "#a8c0d0", lineHeight: 1.6, margin: "8px 0" }}>{plan.reason}</p>
          <div style={{ fontSize: "11px", color: C.dim, marginBottom: "6px" }}>
            Tren: <span style={{ color: TREND_COLOR[plan.trend] }}>{TREND_ICON[plan.trend]} {plan.trend}</span> (skor {plan.trendScore})
            · ATR {rp(plan.atr)}
          </div>
          <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "11px", color: "#7a9aaa", lineHeight: 1.6 }}>
            {plan.trendNotes.map((n) => <li key={n}>{n}</li>)}
          </ul>
          <div style={{ fontSize: "11px", color: C.dim, marginTop: "8px" }}>⏱ {plan.horizon}</div>
          {plan.context && <InvestContext ctx={plan.context} />}
        </div>

        {/* Ladder */}
        <Ladder plan={plan} price={price} />
      </div>

      <div className="grid2">
        <PlanCard
          title="Rencana A · Buy on Weakness"
          subtitle="Antre beli saat harga turun ke support"
          plan={plan.plans.buyOnWeakness}
          style={plan.style}
          minRR={plan.minRR}
        />
        <PlanCard
          title="Rencana B · Breakout"
          subtitle={`Beli jika tembus & bertahan di atas ${rp(plan.plans.breakout.trigger)}`}
          plan={plan.plans.breakout}
          style={plan.style}
          minRR={plan.minRR}
        />
      </div>
      {plan.projected && (
        <div style={{ fontSize: "11px", color: C.warn }}>
          ⚠ Tidak ada resistance teruji yang cukup jauh di atas entry, jadi sebagian target dihitung dari proyeksi ATR (lihat sumber "Proyeksi ATR").
        </div>
      )}
    </div>
  );
}

function Ladder({ plan, price }) {
  const rows = [
    ...[...plan.resistances].reverse().map((z, i, arr) => ({ ...z, name: `R${arr.length - i}`, color: C.down })),
    { price: true },
    ...plan.supports.map((z, i) => ({ ...z, name: `S${i + 1}`, color: C.up })),
  ];
  const maxStrength = Math.max(1, ...plan.supports.concat(plan.resistances).map((z) => z.strength));
  return (
    <div style={card}>
      <div style={label}>Zona support & resistance</div>
      {rows.map((z, i) =>
        z.price ? (
          <div key="price" style={{ display: "flex", alignItems: "center", gap: "8px", margin: "6px 0" }}>
            <div style={{ flex: 1, borderTop: `1px dashed ${C.accent}` }} />
            <span style={{ fontSize: "12px", color: C.accent, fontWeight: "bold" }}>HARGA {rp(price)}</span>
            <div style={{ flex: 1, borderTop: `1px dashed ${C.accent}` }} />
          </div>
        ) : (
          <div key={i} title={z.sources.join(" · ")} style={{
            padding: "7px 10px", marginBottom: "4px", borderRadius: "5px",
            background: `${z.color}12`, borderLeft: `3px solid ${z.color}`,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "11px", fontWeight: "bold", color: z.color, width: "24px" }}>{z.name}</span>
              <span style={{ fontSize: "14px", fontWeight: 900, color: C.white }}>{range(z)}</span>
              <span style={{ fontSize: "10px", color: C.dim, marginLeft: "auto" }}>{signed(z.distancePct)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
              <div style={{ width: "60px", height: "4px", background: "rgba(255,255,255,0.08)", borderRadius: "2px" }}>
                <div style={{ width: `${Math.min(100, (z.strength / maxStrength) * 100)}%`, height: "100%", background: z.color, borderRadius: "2px" }} />
              </div>
              <span style={{ fontSize: "10px", color: "#6a8a9a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {z.sources.slice(0, 3).join(" · ")}{z.sources.length > 3 ? ` +${z.sources.length - 3}` : ""}
              </span>
            </div>
          </div>
        )
      )}
      <div style={{ fontSize: "10px", color: C.faint, marginTop: "6px" }}>Bar = kekuatan zona (jumlah & bobot level yang bertemu).</div>
    </div>
  );
}

function PlanCard({ title, subtitle, plan, style, minRR }) {
  const slLabel = style === "investing" ? "INVALIDASI" : "STOP LOSS";
  const rows = [
    { k: "ZONA ENTRY", v: range(plan.entry), c: C.white },
    { k: slLabel, v: `${rp(plan.stopLoss)} (${signed(plan.riskPct)})`, c: C.down },
    { k: "TP1 (jual sebagian)", v: range(plan.tp1), c: C.up },
    { k: "TP2 (target akhir)", v: `${range(plan.tp2)} (${signed(plan.rewardPct)})`, c: C.up },
    { k: "RISK/REWARD", v: `1:${plan.rr}`, c: plan.rr >= minRR ? C.up : C.warn },
  ];
  return (
    <div style={card}>
      <div style={{ fontSize: "12px", fontWeight: "bold", color: C.white }}>{title}</div>
      <div style={{ fontSize: "10px", color: C.dim, marginBottom: "10px" }}>{subtitle}</div>
      {rows.map((r) => (
        <div key={r.k} style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "12px", padding: "4px 0", borderBottom: "1px solid rgba(0,170,255,0.06)" }}>
          <span style={{ color: C.dim }}>{r.k}</span>
          <span style={{ color: r.c, fontWeight: "bold", textAlign: "right" }}>{r.v}</span>
        </div>
      ))}
      <div style={{ fontSize: "11px", color: "#7a9aaa", marginTop: "8px", lineHeight: 1.5 }}>{plan.note}</div>
    </div>
  );
}

function InvestContext({ ctx }) {
  const items = [
    ["Posisi 52 mgg", ctx.position52wPct != null ? `${ctx.position52wPct}%` : "—"],
    ["PER", ctx.pe ?? "—"], ["PBV", ctx.pbv ?? "—"],
    ["ROE", ctx.roe != null ? `${ctx.roe}%` : "—"],
    ["Mkt cap", ctx.marketCapT != null ? `Rp ${ctx.marketCapT} T` : "—"],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(80px, 1fr))", gap: "6px", marginTop: "10px" }}>
      {items.map(([k, v]) => (
        <div key={k} style={{ background: "rgba(0,170,255,0.05)", borderRadius: "4px", padding: "6px", textAlign: "center" }}>
          <div style={{ fontSize: "9px", color: C.dim }}>{k}</div>
          <div style={{ fontSize: "12px", color: C.text, fontWeight: "bold" }}>{v}</div>
        </div>
      ))}
    </div>
  );
}

function AiCard({ ai, state, active }) {
  return (
    <div style={{ ...card, background: "rgba(0,170,255,0.04)" }}>
      <div style={label}>◈ Narasi AI</div>
      {state === "loading" && <div style={{ fontSize: "12px", color: C.dim, animation: "blink 1s infinite" }}>Menyusun narasi...</div>}
      {state === "error" && <div style={{ fontSize: "12px", color: C.dim }}>{ai?.error || "Narasi AI tidak tersedia."} Level di atas tetap valid.</div>}
      {state === "done" && ai && (
        <div style={{ fontSize: "13px", lineHeight: 1.7, color: "#a8c0d0" }}>
          <p style={{ margin: "0 0 8px" }}>{ai.overall}</p>
          <p style={{ margin: 0 }}><b style={{ color: C.white }}>{active[0].toUpperCase() + active.slice(1)}:</b> {ai[active]}</p>
        </div>
      )}
    </div>
  );
}

function Method() {
  return (
    <details style={{ ...card, fontSize: "11px", color: "#7a9aaa", lineHeight: 1.7 }}>
      <summary style={{ cursor: "pointer", color: C.dim, letterSpacing: "1px" }}>CARA LEVEL DIHITUNG</summary>
      <ul style={{ paddingLeft: "18px", margin: "8px 0 0" }}>
        <li><b>Scalping</b>: candle 15 menit (±4 hari), pivot harian, high/low kemarin, VWAP, open/high/low hari ini. Satuan risiko = ATR 15m.</li>
        <li><b>Swing</b>: candle harian (±6 bulan), pivot mingguan, EMA20, MA50, Bollinger, high/low 1 & 3 bulan. Satuan risiko = ATR harian.</li>
        <li><b>Investing</b>: candle mingguan (±3 tahun), pivot bulanan, MA200, high/low 52 minggu & 6 bulan, Fibonacci 52 minggu. Satuan risiko = ATR mingguan.</li>
        <li>Semua sumber diberi bobot lalu digabung bila berdekatan → <b>zona konfluensi</b>. Makin banyak sumber bertemu, makin kuat zonanya. Volume profile (POC) dan angka bulat ikut dihitung.</li>
        <li>Entry = zona support terdekat yang kuat. SL = di bawah zona dikurangi ATR. TP = resistance berikutnya dengan jarak minimum. Semua harga dibulatkan ke fraksi BEI.</li>
      </ul>
    </details>
  );
}
