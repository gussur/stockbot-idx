// Ekspor hasil analisis ke CSV.
// Pemisah ";" dan desimal koma agar langsung terbaca benar di Excel
// berbahasa Indonesia; Google Sheets mendeteksi pemisah ini otomatis.

const STYLES = ["scalping", "swing", "investing"];
const SEP = ";";

const num = (v) => {
  if (v == null || !Number.isFinite(v)) return "";
  return String(v).replace(".", ",");
};

const cell = (v) => {
  const s = v == null ? "" : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const row = (...cols) => cols.map(cell).join(SEP);

export function buildCsv(data, ai) {
  const q = data.quote;
  const waktu = new Date(data.timestamp).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });
  const lines = [
    row("Stockbot IDX - Analisis Support & Resistance"),
    row("Kode", data.ticker),
    row("Nama", data.name),
    row("Waktu data (WIB)", waktu),
    row("Harga", num(q.price)),
    row("Perubahan %", num(q.changePct)),
    "",
    row("RENCANA TRADING"),
    row(
      "Gaya", "Status", "Tren", "Rencana", "Entry bawah", "Entry atas", "Stop loss",
      "TP1 bawah", "TP1 atas", "TP2 bawah", "TP2 atas", "Risiko %", "Potensi %", "R/R (1:x)", "Catatan",
    ),
  ];

  for (const k of STYLES) {
    const s = data.styles[k];
    const plans = [
      ["Buy on Weakness", s.plans.buyOnWeakness],
      ["Breakout", s.plans.breakout],
    ];
    for (const [name, p] of plans) {
      lines.push(row(
        s.label, s.verdict, s.trend, name,
        num(p.entry.low), num(p.entry.high), num(p.stopLoss),
        num(p.tp1.low), num(p.tp1.high), num(p.tp2.low), num(p.tp2.high),
        num(p.riskPct), num(p.rewardPct), num(p.rr), p.note,
      ));
    }
  }

  lines.push("", row("ZONA SUPPORT & RESISTANCE"),
    row("Gaya", "Level", "Batas bawah", "Batas atas", "Jarak dari harga %", "Kekuatan", "Sumber"));
  for (const k of STYLES) {
    const s = data.styles[k];
    s.resistances.forEach((z, i) => lines.push(row(s.label, `R${i + 1}`, num(z.low), num(z.high), num(z.distancePct), num(z.strength), z.sources.join(", "))));
    s.supports.forEach((z, i) => lines.push(row(s.label, `S${i + 1}`, num(z.low), num(z.high), num(z.distancePct), num(z.strength), z.sources.join(", "))));
  }

  if (ai && !ai.error) {
    lines.push("", row("NARASI AI"), row("Umum", ai.overall));
    for (const k of STYLES) lines.push(row(data.styles[k].label, ai[k]));
  }

  lines.push("", row("Bukan rekomendasi investasi. Level dihitung otomatis dari data historis dan bisa gagal."));
  // BOM agar Excel membaca UTF-8 (tanda – dan huruf lain) dengan benar
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function csvFilename(data) {
  const d = new Date(data.timestamp).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  return `stockbot-${data.ticker}-${d}.csv`;
}

export function downloadCsv(data, ai) {
  const blob = new Blob([buildCsv(data, ai)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = csvFilename(data);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
