/** The built-in toolbar: symbol, interval, chart type, indicators, drawing tools, scale. Plain DOM, no framework. */
import { toolbarHook, type Terminal } from "./chart";
import { listIndicators } from "./indicators";
import { CHART_TYPES, type ChartType, type Tool } from "./types";

const I = (d: string) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON: Record<string, string> = {
  cursor: I('<path d="M3 2l9 5-4 1-1.5 4z"/>'),
  trend: I('<path d="M2.5 13.5l11-11"/><circle cx="2.5" cy="13.5" r="1.3"/><circle cx="13.5" cy="2.5" r="1.3"/>'),
  ray: I('<path d="M3 13L15 3"/><circle cx="3" cy="13" r="1.3"/>'),
  extended: I('<path d="M1 14L15 2"/><circle cx="5" cy="10.6" r="1.2"/><circle cx="11" cy="5.4" r="1.2"/>'),
  hline: I('<path d="M1 8h14"/><circle cx="8" cy="8" r="1.3"/>'),
  vline: I('<path d="M8 1v14"/><circle cx="8" cy="8" r="1.3"/>'),
  rect: I('<rect x="2.5" y="4" width="11" height="8" rx=".5"/>'),
  fib: I('<path d="M2 3h12M2 6.5h12M2 9.5h12M2 13h12" opacity=".9"/>'),
  range: I('<path d="M3 13V3M13 13V3M3 8h10M10.5 5.5L13 8l-2.5 2.5"/>'),
  measure: I('<path d="M2 11l9-9 3 3-9 9z"/><path d="M5 8l1.5 1.5M7 6l1.5 1.5M9 4l1.5 1.5"/>'),
  arrow: I('<path d="M3 13L13 3M7 3h6v6"/>'),
  text: I('<path d="M3 3h10M8 3v10"/>'),
  magnet: I('<path d="M4 2v6a4 4 0 008 0V2M4 5h2M10 5h2"/>'),
  fit: I('<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>'),
  trash: I('<path d="M3 4h10M6 4V2.5h4V4M4.5 4l.7 9.5h5.6l.7-9.5"/>'),
  camera: I('<path d="M2 5h3l1.2-2h3.6L11 5h3v8H2z"/><circle cx="8" cy="9" r="2.3"/>'),
  ind: I('<path d="M2 12l3.5-4 3 2.5L14 4"/>'),
};
const TOOLS: [Tool, string][] = [["cursor", "Cursor"], ["trend", "Trend line"], ["ray", "Ray"], ["extended", "Extended line"], ["hline", "Horizontal line"], ["vline", "Vertical line"], ["rect", "Rectangle"], ["fib", "Fib retracement"], ["range", "Price range"], ["arrow", "Arrow"], ["text", "Text"], ["measure", "Measure (or Shift + drag)"]];
const TYPE_LABEL: Record<ChartType, string> = { candles: "Candles", hollow: "Hollow", heikin: "Heikin Ashi", bars: "Bars", line: "Line", area: "Area", baseline: "Baseline" };

const CSS = `.dt-tb{display:flex;align-items:center;gap:2px;height:38px;padding:0 6px;border-bottom:1px solid var(--dt-line);overflow-x:auto;overflow-y:hidden;scrollbar-width:none;flex-shrink:0;position:relative}
.dt-tb::-webkit-scrollbar{display:none}
.dt-tb button,.dt-tb select{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;min-width:26px;padding:0 6px;border-radius:5px;color:var(--dt-mute);cursor:pointer;font:11.5px var(--dt-font);white-space:nowrap;flex-shrink:0}
.dt-tb select{padding-right:16px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M1 1l3 3 3-3' fill='none' stroke='%238e9297'/%3E%3C/svg%3E") no-repeat right 5px center}
.dt-tb button:hover,.dt-tb select:hover{color:var(--dt-fg);background:color-mix(in srgb,var(--dt-fg) 7%,transparent)}
.dt-tb button:focus-visible,.dt-tb select:focus-visible{outline:1px solid var(--dt-mute)}
.dt-tb button[aria-pressed="true"]{color:var(--dt-fg);background:color-mix(in srgb,var(--dt-fg) 11%,transparent)}
.dt-tb .dt-sep{width:1px;height:18px;background:var(--dt-line);margin:0 4px;flex-shrink:0}
.dt-tb .dt-sym{color:var(--dt-fg);font-weight:600}
.dt-tb option{background:var(--dt-bg);color:var(--dt-fg)}
.dt-pop{position:absolute;z-index:5;top:40px;left:6px;width:min(280px,calc(100% - 12px));max-height:min(360px,70%);overflow:auto;background:var(--dt-bg);border:1px solid var(--dt-line);border-radius:8px;padding:6px;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.dt-pop label{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:5px;cursor:pointer;font-size:12px;color:var(--dt-fg)}
.dt-pop label:hover{background:color-mix(in srgb,var(--dt-fg) 7%,transparent)}
.dt-pop input{accent-color:var(--dt-up)}
.dt-pop .dt-h{padding:6px 8px 4px;color:var(--dt-faint);font-size:10.5px;text-transform:uppercase;letter-spacing:.06em}`;
let styleDone = false;
const opt = (label: string, value: string) => { const o = document.createElement("option"); o.value = value; o.textContent = label; return o; };

toolbarHook.make = (t: Terminal, host: HTMLElement) => {
  if (!styleDone) { const s = document.createElement("style"); s.setAttribute("data-deskr-terminal-toolbar", ""); s.textContent = CSS; document.head.appendChild(s); styleDone = true; }
  const bar = document.createElement("div"); bar.className = "dt-tb"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Chart tools"); host.appendChild(bar);
  const ivs = t.options.intervals ?? ["1m", "5m", "15m", "1h", "4h", "1d"];
  const btn = (html: string, title: string, on: () => void, key?: string) => { const b = document.createElement("button"); b.type = "button"; b.innerHTML = html; b.title = title; b.setAttribute("aria-label", title); if (key) b.dataset.k = key; b.addEventListener("click", on); bar.appendChild(b); return b; };
  const sep = () => { const s = document.createElement("span"); s.className = "dt-sep"; bar.appendChild(s); };
  let symEl: HTMLElement;
  if (t.options.symbols?.length) { const s = document.createElement("select"); s.className = "dt-sym"; s.setAttribute("aria-label", "Symbol"); for (const x of t.options.symbols) s.appendChild(opt(x, x)); s.addEventListener("change", () => void t.setSymbol(s.value)); bar.appendChild(s); symEl = s; }
  else { const s = document.createElement("span"); s.className = "dt-sym"; s.style.padding = "0 6px"; bar.appendChild(s); symEl = s; }
  const symSep = document.createElement("span"); symSep.className = "dt-sep"; bar.appendChild(symSep);
  const ivBtns = ivs.map((iv) => btn(iv, `Interval ${iv}`, () => void t.setInterval(iv), iv));
  sep();
  const type = document.createElement("select"); type.setAttribute("aria-label", "Chart type"); for (const c of CHART_TYPES) type.appendChild(opt(TYPE_LABEL[c], c)); type.addEventListener("change", () => t.setChartType(type.value as ChartType)); bar.appendChild(type);
  const indBtn = btn(`${ICON.ind}<span>Indicators</span>`, "Indicators", () => togglePop());
  indBtn.setAttribute("aria-haspopup", "true");
  sep();
  const toolBtns = t.readOnly ? [] : TOOLS.map(([id, label]) => btn(ICON[id], label, () => t.setTool(t.tool === id && id !== "cursor" ? "cursor" : id), id));
  const mag = t.readOnly ? null : btn(ICON.magnet, "Magnet: snap to open / high / low / close", () => t.setMagnet(!t.magnet));
  if (!t.readOnly) btn(ICON.trash, "Remove all drawings", () => t.clearDrawings());
  sep();
  const logB = btn("log", "Logarithmic scale", () => t.setScale(t.scale === "log" ? "linear" : "log"));
  const pctB = btn("%", "Percent scale", () => t.setScale(t.scale === "percent" ? "linear" : "percent"));
  const vpB = btn("VP", "Volume profile (visible range)", () => t.setVolumeProfile(!t.volumeProfileOn));
  btn(ICON.fit, "Reset view", () => t.fit());
  btn(ICON.camera, "Save PNG", () => { const a = document.createElement("a"); a.href = t.snapshot(); a.download = `${t.symbol || "chart"}-${t.interval}.png`; a.click(); });

  let pop: HTMLDivElement | null = null;
  const closePop = () => { pop?.remove(); pop = null; indBtn.setAttribute("aria-expanded", "false"); };
  const togglePop = () => {
    if (pop) { closePop(); return; }
    pop = document.createElement("div"); pop.className = "dt-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Indicators");
    const all = listIndicators();
    for (const [place, h] of [["price", "On price"], ["pane", "Lower pane"]] as const) {
      const hd = document.createElement("div"); hd.className = "dt-h"; hd.textContent = h; pop.appendChild(hd);
      for (const d of all.filter((x) => x.place === place)) { const l = document.createElement("label"); const c = document.createElement("input"); c.type = "checkbox"; c.checked = t.hasIndicator(d.id); c.addEventListener("change", () => (c.checked ? t.addIndicator(d.id) : t.removeIndicator(d.id))); l.append(c, document.createTextNode(d.name)); pop.appendChild(l); }
    }
    host.parentElement!.appendChild(pop); indBtn.setAttribute("aria-expanded", "true");
    const r = indBtn.getBoundingClientRect(), pr = host.parentElement!.getBoundingClientRect(); pop.style.left = `${Math.max(6, Math.min(r.left - pr.left, pr.width - pop.offsetWidth - 6))}px`;
    (pop.querySelector("input") as HTMLInputElement | null)?.focus();
  };
  const outside = (e: PointerEvent) => { if (pop && !pop.contains(e.target as Node) && !indBtn.contains(e.target as Node)) closePop(); };
  const escKey = (e: KeyboardEvent) => { if (e.key === "Escape" && pop) { closePop(); indBtn.focus(); } };
  document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escKey);

  const update = () => {
    if (symEl.tagName === "SELECT") (symEl as HTMLSelectElement).value = t.symbol; else symEl.textContent = t.symbol;
    symEl.style.display = symSep.style.display = t.symbol ? "" : "none";
    for (const b of ivBtns) b.setAttribute("aria-pressed", String(b.dataset.k === t.interval));
    type.value = t.chartType;
    for (const b of toolBtns) b.setAttribute("aria-pressed", String(b.dataset.k === t.tool));
    mag?.setAttribute("aria-pressed", String(t.magnet)); logB.setAttribute("aria-pressed", String(t.scale === "log")); pctB.setAttribute("aria-pressed", String(t.scale === "percent")); vpB.setAttribute("aria-pressed", String(t.volumeProfileOn));
    if (pop) pop.querySelectorAll<HTMLInputElement>("input").forEach((c, i) => { const d = listIndicators().filter((x) => x.place === "price").concat(listIndicators().filter((x) => x.place === "pane"))[i]; if (d) c.checked = t.hasIndicator(d.id); });
  };
  update();
  return { update, destroy: () => { closePop(); document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escKey); bar.remove(); } };
};
