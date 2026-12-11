"use strict";
/* Token Radar v222 dashboard. Model M0 + data byte-identical v218
   (data.js sha 1212ca46..., board.json d0bf714c...). Register only:
   viewport-aplikasi, control deck nyata, satu protokol per view.
   Pure logic (filter/sort/drop/csv/json) is exported for node tests. */

const TABS = [
  { id: "all", label: "All ranked", count: 198 },
  { id: "farm", label: "Farm", count: 37 },
  { id: "marginal", label: "Marginal", count: 53 },
  { id: "skip", label: "Skip", count: 108 },
  { id: "notranked", label: "Not ranked", count: 560 },
  { id: "model", label: "Model", count: null },
];
const SORTS = [
  { id: "implied", label: "Implied ▼" },
  { id: "net", label: "Net/h ▼" },
  { id: "tvl", label: "TVL ▼" },
  { id: "odds", label: "Odds ▼" },
  { id: "rank", label: "Rank ▲" },
];
const DEFAULT_STATE = {
  tab: "all", q: "", category: "", chain: "", verdict: "",
  sort: "implied", drop: "7", selected: "veda", view: "board",
};
/* Katana steps: display text identical to v218 sheet (manifest farm_katana);
   cost/mins/tx parsed from the same farm_steps in data. */
const KATANA_STEP_TEXT = [
  "Read Katana docs — pools, fees, points program",
  "Bridge funds to Ronin — keep gas aside for 9 steps",
  "Provide liquidity to the Katana DEX pool on Ronin in the pair the docs name",
  "Record the position in a log: date, deposit, wallet, chain Ronin",
  "Swap a small amount through Katana DEX to register activity in both directions",
  "Check pool fees earned vs impermanent loss; exit the pair if fees lag",
  "Check Katana DEX announcements and any snapshot or points update",
  "Repeat the core position action weekly and log each round",
  "Claim any points or rewards that Katana DEX has issued; withdraw if the plan no longer pays",
];
const STEP_RE = /^Day (\d+): (.+?) — (no gas|\$[\d.]+ gas), (\d+) min, (\d+) tx$/;

function netH(row, drop) {
  if (!row) return null;
  /* 7% is the v218 reference: use net_per_hour exactly (net_by_drop is
     rounded to cents, dividing back drifts by up to $0.04/h). Other drops
     read net_by_drop[drop] / hours exactly as stored. */
  if (drop === "7") return row.net_per_hour;
  if (!row.net_by_drop || row.net_by_drop[drop] == null || !row.hours) return null;
  return row.net_by_drop[drop] / row.hours;
}
function baseRows(rows, tab) {
  if (tab === "farm") return rows.filter((r) => r.verdict === "FARM");
  if (tab === "marginal") return rows.filter((r) => r.verdict === "MARGINAL");
  if (tab === "skip") return rows.filter((r) => r.verdict === "SKIP");
  if (tab === "notranked") return rows.filter((r) => r.rankedRank == null);
  return rows.filter((r) => r.rankedRank != null); // all + model
}
function applyFilters(rows, s) {
  let out = baseRows(rows, s.tab);
  if (s.q) {
    const q = s.q.trim().toLowerCase();
    out = out.filter((r) =>
      r.name.toLowerCase().includes(q) ||
      (r.category || "").toLowerCase().includes(q) ||
      (r.chains || []).some((c) => c.toLowerCase().includes(q)));
  }
  if (s.category) out = out.filter((r) => r.category === s.category);
  if (s.chain) out = out.filter((r) => (r.chains || []).includes(s.chain));
  if (s.verdict) out = out.filter((r) => r.verdict === s.verdict);
  return sortRows(out, s);
}
function sortRows(rows, s) {
  const key = {
    implied: (r) => r.implied_value_usd,
    net: (r) => netH(r, s.drop),
    tvl: (r) => r.tvl_usd,
    odds: (r) => r.odds_24m,
    rank: (r) => (r.rankedRank != null ? r.rankedRank : r.rank),
  }[s.sort] || ((r) => r.implied_value_usd);
  const dir = s.sort === "rank" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const ka = key(a), kb = key(b);
    if (ka == null && kb == null) return tie(a, b);
    if (ka == null) return 1;
    if (kb == null) return -1;
    return ka !== kb ? dir * (ka - kb) : tie(a, b);
  });
}
function tie(a, b) {
  const ra = a.rankedRank != null ? a.rankedRank : 10000 + a.rank;
  const rb = b.rankedRank != null ? b.rankedRank : 10000 + b.rank;
  return ra !== rb ? ra - rb : a.slug.localeCompare(b.slug);
}
function exportRows(rows, s) {
  return rows.map((r) => ({
    rank: r.rankedRank, name: r.name, category: r.category,
    chains: (r.chains || []).join("|"), tvl_usd: r.tvl_usd,
    change_7d: r.change_7d, age_years: r.age_years, odds_24m: r.odds_24m,
    implied_usd: r.implied_value_usd,
    net_per_hour_at_drop: netH(r, s.drop) == null ? null : Math.round(netH(r, s.drop) * 100) / 100,
    drop_pct: Number(s.drop), verdict_at_7pct: r.verdict,
  }));
}
function toCSV(rows, s) {
  const data = exportRows(rows, s);
  const cols = Object.keys(data[0] || { rank: 1, name: 1 });
  const esc = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  return [cols.join(",")].concat(data.map((d) => cols.map((c) => esc(d[c])).join(","))).join("\n") + "\n";
}
function parseStep(row, i, raw) {
  const m = STEP_RE.exec(raw);
  if (!m) return { day: "?", action: raw, cost: "", mins: 0, txs: 0 };
  return {
    day: Number(m[1]),
    action: row.slug === "katana-dex" && KATANA_STEP_TEXT[i] ? KATANA_STEP_TEXT[i] : m[2],
    cost: m[3] === "no gas" ? "$0" : m[3].replace(" gas", ""),
    mins: Number(m[4]), txs: Number(m[5]),
  };
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { TABS, SORTS, DEFAULT_STATE, netH, baseRows, applyFilters, sortRows, exportRows, toCSV, parseStep };
}

/* ---------------- browser UI ---------------- */
if (typeof document !== "undefined") {
  const DATA = window.TOKEN_RADAR_DATA;
  const ROWS = DATA.rows, META = DATA.meta, T = META.totals;
  const bySlug = new Map(ROWS.map((r) => [r.slug, r]));
  const ranked = ROWS.filter((r) => r.rankedRank != null);
  const katana = bySlug.get("katana-dex"); // rankedRank 47 in data (verified, not #39)
  const params = new URLSearchParams(location.search);
  let state = { ...DEFAULT_STATE };
  for (const [k, v] of params) if (k in state) state[k] = v;
  if (state.view === "farm") Object.assign(state, { tab: "farm", sort: params.get("sort") || "net", selected: params.get("selected") || "katana-dex" });
  if (state.view === "model") state.tab = "model";
  if (state.view === "detail") state.selected = params.get("selected") || "veda";

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "—" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const moneyM = (n) => (n == null ? "—" : "$" + (n / 1e6).toFixed(2) + "M");
  const moneyS = (n) => (n == null ? "—" : n >= 1e9 ? "$" + (n / 1e9).toFixed(2) + "B" : "$" + (n / 1e6).toFixed(1) + "M");
  const pct = (x) => (x == null ? "—" : (x * 100).toFixed(1) + "%");
  const chg = (r) => (r.change_7d == null ? "—" : (r.change_7d >= 0 ? "+" : "") + r.change_7d.toFixed(2) + "%");
  const age = (r) => (r.age_years == null ? "—" : r.age_years.toFixed(2) + "y");
  const netFmt = (v) => (v == null ? "—" : (v < 0 ? "-$" : "+$") + Math.abs(v).toFixed(2));

  /* 6 KPI, values identical v218 (range honesty / AUC from v218 manifest) */
  $("kpis").innerHTML = [
    ["Ranked", "198", "/ 758 scanned"],
    ["Total implied", "$777.5M", "all 198 ranked"],
    ["Value miss LOO/WF", "×3.15", "WF ×2.11"],
    ["Range honesty LOO", "49%", "P10–P90 77%"],
    ["Odds Brier · AUC", "0.193", "AUC 0.776"],
    ["Watchlist · FARM", "40/40", "FARM 37 @7%"],
  ].map(([l, v, s]) => `<div class="kpi"><div class="kpi-label">${l}</div><div class="kpi-value">${v}</div><div class="kpi-sub">${s}</div></div>`).join("");

  $("tabs").innerHTML = TABS.map((t) =>
    `<button type="button" role="tab" class="tab" data-tab="${t.id}">${t.label}${t.count != null ? " · " + t.count : ""}</button>`).join("");
  const cats = [...new Set(ROWS.map((r) => r.category).filter(Boolean))].sort();
  const chains = [...new Set(ROWS.flatMap((r) => r.chains || []))].sort();
  $("f-category").innerHTML = `<option value="">Cat: All</option>` + cats.map((c) => `<option>${esc(c)}</option>`).join("");
  $("f-chain").innerHTML = `<option value="">Chain: All</option>` + chains.map((c) => `<option>${esc(c)}</option>`).join("");
  $("f-verdict").innerHTML = `<option value="">Verdict: All</option>` +
    ["FARM", "MARGINAL", "SKIP"].map((v) => `<option value="${v}">${v} @7%</option>`).join("") +
    `<option value="—">Not ranked</option>`;
  $("f-sort").innerHTML = SORTS.map((s) => `<option value="${s.id}">Sort: ${s.label}</option>`).join("");

  function syncControls() {
    document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === state.tab)));
    $("search").value = state.q;
    $("f-category").value = state.category;
    $("f-chain").value = state.chain;
    $("f-verdict").value = state.verdict;
    $("f-sort").value = state.sort;
    document.querySelectorAll("[data-drop]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.drop === state.drop)));
  }

  function rowHTML(r) {
    const sel = r.slug === state.selected ? " selected" : "";
    if (r.rankedRank == null) {
      return `<button type="button" role="option" aria-selected="${r.slug === state.selected}" class="row${sel}" data-slug="${r.slug}">
        <span class="row-l1"><span class="rank">—</span><span class="name">${esc(r.name)}</span><span class="implied">${moneyS(r.tvl_usd)} TVL</span></span>
        <span class="row-l2"><span class="inputs">${esc(r.category)} · ${esc((r.chains || [])[0] || "")} · ${esc(r.set_aside_reason || r.lane)}</span></span></button>`;
    }
    const nh = netH(r, state.drop);
    const narrow = state.tab === "farm" || state.view === "detail";
    const inputs = narrow
      ? `${moneyS(r.tvl_usd)} ${r.change_7d == null ? "—" : (r.change_7d >= 0 ? "+" : "") + r.change_7d.toFixed(1) + "%"} ${age(r)} ${(r.odds_24m * 100).toFixed(0)}%`
      : `TVL ${moneyS(r.tvl_usd)} · 7d ${chg(r)} · age ${age(r)} · odds ${pct(r.odds_24m)}`;
    return `<button type="button" role="option" aria-selected="${r.slug === state.selected}" class="row${sel}" data-slug="${r.slug}">
      <span class="row-l1"><span class="rank">#${r.rankedRank}</span><span class="name">${esc(r.name)}</span><span class="pill pill-${r.verdict}">${r.verdict}</span><span class="implied">${moneyM(r.implied_value_usd)}</span></span>
      <span class="row-l2"><span class="inputs">${inputs}</span>
      <span class="neth ${nh >= 0 ? "pos" : "neg"}">${netFmt(nh)}/h</span></span></button>`;
  }

  function stepsHTML(r) {
    const steps = (r.farm_steps || []).map((s, i) => parseStep(r, i, s));
    const totalMins = steps.reduce((a, s) => a + s.mins, 0);
    return `<h3>Farm plan — 9 steps · ${totalMins} min hands-on · Day 0 → Day 90</h3>
      <div class="steps">${steps.map((s) => `<div class="step"><div class="step-top"><span class="day">DAY ${s.day}</span>
        <span class="meta">${s.cost} · ${s.mins}m · ${s.txs}tx</span></div>
        <div class="act">${esc(s.action)}</div>
        <div class="bar"><i style="width:${Math.round((s.mins / 30) * 100)}%"></i></div></div>`).join("")}</div>`;
  }

  function detailHTML(r) {
    if (!r) return `<p class="empty">No protocol matches the current filters.</p>`;
    if (r.rankedRank == null) {
      return `<h2>${esc(r.name)}</h2><p class="role">NOT RANKED — ${esc(r.set_aside_reason || r.lane)}</p>
        <p class="facts">${esc(r.category)} · ${esc((r.chains || []).join(", "))}<br>
        TVL ${moneyS(r.tvl_usd)} · 7d ${chg(r)} · age ${age(r)}<br>
        Lane: ${esc(r.lane)} — counted in the 758, never ranked.</p>`;
    }
    const nh = netH(r, state.drop);
    const isFarmView = state.tab === "farm";
    const expanded = state.view === "detail";
    if (isFarmView) {
      return `<h2>#${r.rankedRank} ${esc(r.name)}</h2>
        <p class="role">${r.slug === "katana-dex" ? "FARM EXEMPLAR — highest Net/h FARM verdict" : esc(r.category) + " · " + esc((r.chains || []).join(", "))}</p>
        <p class="facts">Launch ${moneyM(r.launch_value_usd)} × odds 24m ${pct(r.odds_24m)} = <strong>${moneyM(r.implied_value_usd)}</strong> · P25–P75 ${moneyS(r.implied_p25)}–${moneyS(r.implied_p75)}<br>
        Verdict <strong>${r.verdict}</strong> @7% · Net/h <strong>${netFmt(nh)}</strong> @${state.drop}% · break-even $${r.break_even_deposit != null ? r.break_even_deposit.toFixed(2) : "—"} · gas $${r.gas_total.toFixed(2)}<br>
        TVL ${moneyS(r.tvl_usd)} · age ${age(r)} · 7d ${chg(r)} · odds ever ${pct(r.odds_ever)} · wait ${r.wait_years.toFixed(2)}y</p>`
        + stepsHTML(r);
    }
    let h = `<h2>#${r.rankedRank} ${esc(r.name)}</h2>
      <p class="role">${r.slug === "veda" ? "VALUATION EXEMPLAR — #1 implied · SKIP, not farmable"
        : r.slug === "katana-dex" ? "FARM EXEMPLAR — highest Net/h FARM verdict · the farmable case"
        : esc(r.category) + " · " + esc((r.chains || []).join(", "))}</p>
      <div class="deriv"><div class="d-line">Launch ${moneyM(r.launch_value_usd)} × odds 24m ${pct(r.odds_24m)}</div>
      <div class="d-result">= ${moneyM(r.implied_value_usd)}</div>
      <div class="d-line">P25–P75 ${moneyS(r.implied_p25)}–${moneyS(r.implied_p75)} · rank range ${r.rank_p5}–${r.rank_p95}</div></div>
      <p class="facts">Verdict <strong>${r.verdict}</strong> @7% · Net/h <strong>${netFmt(nh)}</strong> @${state.drop}%<br>
      Odds ever ${pct(r.odds_ever)} · wait ${r.wait_years.toFixed(2)}y<br>
      TVL ${moneyS(r.tvl_usd)} · age ${age(r)} · 7d ${chg(r)}<br>
      Cat-rate ${(r.cat_rate * 100).toFixed(1)}%${r.break_even_deposit != null ? ` · break-even $${r.break_even_deposit.toFixed(2)}<br>Gas $${r.gas_total.toFixed(2)} · ${r.hours.toFixed(2)} h hands-on` : ""}</p>`;
    if (expanded) {
      const top8 = ranked.slice().sort((a, b) => a.rankedRank - b.rankedRank).slice(0, 8)
        .reduce((a, x) => a + x.implied_value_usd, 0);
      h += `<h3>HEADLINE CHECK</h3><p>Launch ${moneyM(r.launch_value_usd)} (fitted from TVL ${moneyS(r.tvl_usd)})
        × launch odds ${pct(r.odds_24m)} (age ${age(r)} · 7d ${chg(r)} · cat-rate ${(r.cat_rate * 100).toFixed(1)}%)
        = Implied ${moneyM(r.implied_value_usd)} — the #${r.rankedRank} rank.<br>
        <strong>Σ implied 198 rows = $777.5M</strong> · top-8 ${moneyM(top8)} of $777.5M total.</p>
        <div class="why"><p><strong>Why #1 is SKIP, not FARM:</strong> farm net is negative at every deposit
        (waterfall ends -$57.30 @ $1,000). Rank = implied value; verdict = farm net.</p></div>
        <h3>Why this verdict — farm-net waterfall @ $1,000 / 7%</h3>
        <p>${r.waterfall.map((w) => `${esc(w.label.split(" (")[0])} ${w.value < 0 ? "-$" + Math.abs(w.value).toFixed(2) : "$" + w.value.toFixed(2)}`).join(" → ")}</p>
        <h3>Nearest priced peers</h3><ul>${r.nearest.slice(0, 3).map((c) =>
          `<li>· <strong>${esc(c.name)}</strong> — TVL ${moneyS(c.tvl)} · fitted ${moneyM(c.fitted)}</li>`).join("")}</ul>
        <h3>Net by deposit — drop 7%</h3><ul>${["100", "1000", "10000"].map((d) =>
          `<li>· $${Number(d).toLocaleString("en-US")} → ${r.net_matrix[d]["7"] < 0 ? "-$" + Math.abs(r.net_matrix[d]["7"]).toFixed(2) : "$" + r.net_matrix[d]["7"].toFixed(2)}</li>`).join("")}</ul>`;
    } else if (!isFarmView && r.slug === "veda") {
      h += `<div class="why"><p><strong>Why SKIP:</strong> farm net negative at every deposit
        (-$57.30 @ $1,000). Rank = implied; verdict = farm net.</p></div>`;
    }
    if (isFarmView) h += stepsHTML(r);
    else if (r.slug !== "katana-dex") {
      h += `<button type="button" class="farm-pointer" id="farm-pointer">
        <span class="fp-1">Farm tab → Katana #${katana.rankedRank}</span>
        <span class="fp-2">Net/h +$175.45 @7% · break-even $2.94 · gas $1.25</span></button>`;
    }
    return h;
  }

  function modelHTML() {
    const names = ["size curve (base)", "+growth ridge λ=32", "+age ridge λ=32", "+chain ridge λ=32",
      "+growth×age ridge λ=32", "+hinge lnTVL ridge λ=32", "+category-rate (value) ridge λ=32",
      "+lnTVL×odds ridge λ=32", "placebo (seed 7)"];
    const byTerm = new Map(META.ledgerRows.map((x) => [x.term, x]));
    const flip = T.flip;
    return `<h2>Model ledger — value terms (9 of 27)</h2>
      <table><thead><tr><th>Term</th><th>LOO</th><th>WF</th><th>Verdict</th></tr></thead><tbody>
      ${names.map((n) => { const x = byTerm.get(n); return `<tr><td>${esc(n)}</td><td>${x.loo}</td><td>${x.wf}</td>
        <td class="${x.verdict === "KEPT" ? "kept" : "notkept"}">${x.verdict}</td></tr>`; }).join("")}
      </tbody></table>
      <div class="model-cols">
        <div><h3>RANGE HONESTY (LOO, n=70)</h3>
          <p>P25–P75 stated 50% → LOO 49% (34/70) · in-sample 49%<br>
          P10–P90 stated 80% → LOO 77% (54/70) · in-sample 80%<br>
          &lt;1y: 40% (4/10) · ≥1y: 50% (30/60) inside P25–P75</p></div>
        <div><h3>TOKEN ODDS</h3>
          <p>Brier 0.1927 · AUC 0.776 (out-of-fold, 5-fold, house seed)<br>
          AUC 4-seed mean 0.770<br>
          Ablations (Brier): no-age 0.2169 · no-7d 0.1949 · no-cat 0.2005 · age-only 0.2078<br>
          Terms kept: 0/25 value · 1 odds (α 5→320)</p></div>
      </div>
      <p class="check">Model check: removing the wait flips ${flip.flipped} of ${flip.n} verdicts —
        the wait is load-bearing, not decorative (flipper ${esc(flip.flipper.name)} · control ${esc(flip.control.name)}).
        Placebos rejected (0/5 passed) · ledger 758/758 · 198/198 rows recomputed from board.json.</p>`;
  }

  function scopeText(list, visible) {
    const tab = TABS.find((t) => t.id === state.tab);
    const sort = SORTS.find((s) => s.id === state.sort).label.replace(/ [▼▲]$/, "");
    const filters = [state.q && `“${state.q}”`, state.category, state.chain,
      state.verdict && state.verdict + " @7%"].filter(Boolean).join(" · ");
    return `<strong>Showing 1–${visible} of ${list.length}</strong> ${tab.label.toLowerCase()}` +
      (filters ? ` · filter: ${esc(filters)}` : "") +
      ` · sorted by ${sort} · Net/h @ drop ${state.drop}% · verdicts @7% · watchlist 40/40 · 758 accounted`;
  }

  function render() {
    syncControls();
    const isModel = state.tab === "model";
    $("model").hidden = !isModel;
    $("split").hidden = isModel;
    const list = applyFilters(ROWS, state);
    if (isModel) {
      $("model").innerHTML = modelHTML();
      $("scope-line").innerHTML = `<strong>Model ledger</strong> · 9 of 27 terms · Net/h @ drop ${state.drop}% · verdicts @7% · watchlist 40/40 · 758 accounted`;
      return;
    }
    if (!list.some((r) => r.slug === state.selected)) state.selected = list.length ? list[0].slug : "";
    $("split").className = "split" + (state.tab === "farm" ? " farm-layout" : state.view === "detail" ? " wide-detail" : "");
    $("board").innerHTML = list.length ? list.map(rowHTML).join("") : `<p class="empty">No rows match — Reset restores the board.</p>`;
    $("detail").innerHTML = detailHTML(bySlug.get(state.selected));
    /* visible-row count for the scope chain, measured from real layout */
    const board = $("board"), bb = board.getBoundingClientRect();
    let visible = 0;
    board.querySelectorAll(".row").forEach((el) => { if (el.getBoundingClientRect().bottom <= bb.bottom + 1) visible++; });
    $("scope-line").innerHTML = scopeText(list, Math.max(visible, Math.min(1, list.length)));
    const fp = $("farm-pointer");
    if (fp) fp.addEventListener("click", () => { Object.assign(state, { tab: "farm", sort: "net", selected: "katana-dex", view: "farm" }); render(); });
    board.querySelectorAll(".row").forEach((el) =>
      el.addEventListener("click", () => { state.selected = el.dataset.slug; render(); }));
    const sel = board.querySelector(".row.selected");
    if (sel && state.view !== "board") sel.scrollIntoView({ block: "nearest" });
  }

  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => {
    state.tab = b.dataset.tab;
    state.view = state.tab === "model" ? "model" : state.tab === "farm" ? "farm" : "board";
    if (state.tab === "farm") { state.sort = "net"; state.selected = "katana-dex"; }
    if (state.tab === "all") state.selected = "veda";
    render();
  }));
  $("search").addEventListener("input", (e) => { state.q = e.target.value; render(); $("search").focus(); });
  $("f-category").addEventListener("change", (e) => { state.category = e.target.value; render(); });
  $("f-chain").addEventListener("change", (e) => { state.chain = e.target.value; render(); });
  $("f-verdict").addEventListener("change", (e) => { state.verdict = e.target.value; render(); });
  $("f-sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  document.querySelectorAll("[data-drop]").forEach((b) =>
    b.addEventListener("click", () => { state.drop = b.dataset.drop; render(); }));
  $("reset").addEventListener("click", () => { state = { ...DEFAULT_STATE }; render(); });
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  $("dl-csv").addEventListener("click", () => download("token-radar-filtered.csv", toCSV(applyFilters(ROWS, state), state), "text/csv"));
  $("dl-json").addEventListener("click", () =>
    download("token-radar-filtered.json", JSON.stringify(exportRows(applyFilters(ROWS, state), state), null, 2), "application/json"));
  render();
}
