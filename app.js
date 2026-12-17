/* Halo web — lee y escribe en tu repositorio privado halo-datos (el mismo que usa la app). */
(() => {
"use strict";

const REPO = "angelperpoz-cmyk/halo-datos";
const API = "https://api.github.com/repos/" + REPO + "/contents/";
const GOALS = { kcal: 2180, protein: 110, carbs: 250, fat: 70, steps: 10000, weight: 85, sleep: 8 };
const BASE_CAT = window.HALO_CATALOG || [];
let CAT = BASE_CAT;
/** El catálogo de verdad viene de la app (incluye tus alimentos propios); el de catalog.js es el de reserva. */
function syncCatalog() {
  const al = (S.latest || {}).alimentos;
  if (!Array.isArray(al) || !al.length) { CAT = BASE_CAT; return; }
  CAT = al.map((a) => { const b = BASE_CAT.find((c) => c.id === a.id) || {};
    return { id: a.id, emoji: b.emoji || "🍽️", name: a.nombre, unit: a.racion, kcal: a.kcal, protein: a.proteina_g, carbs: a.hidratos_g, fat: a.grasa_g, pack: a.paquete, unitsPerPack: a.raciones_paquete, section: b.section }; });
}

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n, d = 0) => (n == null || isNaN(n)) ? "—" : Number(n).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const hm = (h) => { if (h == null) return "—"; const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${pad(m % 60)}′`; };
const minsToH = (m) => hm((m || 0) / 60);
const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const dayName = (d, opts = { weekday: "long", day: "numeric", month: "long" }) => cap(d.toLocaleDateString("es-ES", opts));
const nowISO = () => { const d = new Date(), o = -d.getTimezoneOffset(); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${o >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`; };
const uid = (p) => `web-${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const b64enc = (s) => btoa(unescape(encodeURIComponent(s)));
const b64dec = (s) => decodeURIComponent(escape(atob(s.replace(/\n/g, ""))));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};

// ---------- Tema (claro / oscuro / automático) ----------
const PALETTES = {
  dark: { orange: "#ff6a2b", green: "#40db80", yellow: "#ffc733", red: "#ff5454", cyan: "#36d6f0", blue: "#4073ff", purple: "#9e80ff", text: "#f2f5fb", dim: "rgba(242,245,251,.58)", line: "rgba(255,255,255,.07)", zone1: "#7f8aa3", tooltip: "#18233c", bg: "#090f1d", tiles: "dark_all" },
  light: { orange: "#e8580f", green: "#17944c", yellow: "#b77a00", red: "#dc2f2f", cyan: "#0a8aa6", blue: "#2f5ce0", purple: "#6d4ae0", text: "#111827", dim: "rgba(17,24,39,.62)", line: "rgba(15,23,42,.09)", zone1: "#8a94a8", tooltip: "#1f2937", bg: "#f3f5fa", tiles: "light_all" },
};
const C = { ...PALETTES.dark };
const darkMQ = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const themePref = () => { const t = store.get("halo.theme"); return t === "light" || t === "dark" ? t : "auto"; };
const themeNow = () => { const p = themePref(); return p !== "auto" ? p : darkMQ && !darkMQ.matches ? "light" : "dark"; };
function applyTheme(rerender) {
  const t = themeNow();
  document.documentElement.dataset.theme = t;
  Object.assign(C, PALETTES[t]);
  if (typeof ZC !== "undefined") ZC.splice(0, ZC.length, C.zone1, C.green, C.yellow, C.orange, C.red);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = C.bg;
  chartDefaults();
  if (rerender) render();
}
function setTheme(p) { store.set("halo.theme", p === "auto" ? null : p); applyTheme(true); }
const shiftColor = (abbr, i = 0) => ({ M: C.yellow, MA: "#ffb020", T: C.blue, TA: "#5b8bff", N: C.purple, L: C.green, V: C.cyan, F: C.orange, FU: C.red }[abbr] || [C.yellow, C.orange, C.blue, C.green, C.purple, C.red, C.cyan, "#8c8c8c"][i % 8]);

const ES = {
  level: { HIGH: "Alta", MODERATE: "Moderada", LOW: "Baja", POOR: "Muy baja", PRIME: "Óptima" },
  hrv: { BALANCED: "Equilibrada", UNBALANCED: "Desequilibrada", LOW: "Baja", POOR: "Muy baja" },
  quality: { EXCELLENT: "Excelente", GOOD: "Buena", FAIR: "Regular", POOR: "Mala" },
};

// ---------- Estado ----------
const S = {
  token: store.get("halo.token"),
  tab: store.get("halo.tab") || "hoy",
  latest: null, entrada: null, sha: null,
  loading: false, error: null, loadedAt: null,
  shiftMonth: null, paint: null, shiftEdits: {},
  foodQuery: "", weeks: 4,
};
const charts = [];

// ---------- GitHub ----------
async function gh(path, opts = {}) {
  const res = await fetch(API + path + (opts.method ? "" : `?t=${Date.now()}`), {
    ...opts,
    headers: { Authorization: `Bearer ${S.token}`, Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", ...(opts.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) { const e = new Error(`GitHub ${res.status}`); e.status = res.status; throw e; }
  return opts.raw ? res.json() : res.json();
}

async function load(silent = false) {
  if (!S.token) return render();
  S.loading = true; if (!silent) render();
  try {
    const [latest, ent] = await Promise.all([gh("latest.json", { raw: true }), gh("entrada.json")]);
    S.latest = latest;
    syncCatalog();
    S.entrada = JSON.parse(b64dec(ent.content));
    S.sha = ent.sha;
    S.error = null; S.loadedAt = new Date();
  } catch (e) {
    S.error = e.status === 401 ? "La clave no es válida o ha caducado." : e.status === 404 ? "La clave no tiene acceso a halo-datos." : "No he podido conectar con GitHub.";
  }
  S.loading = false;
  // Si estás escribiendo (buscador, cantidades…), la recarga automática no te borra lo escrito:
  // los datos nuevos ya están guardados y se ven en cuanto toques algo.
  const a = document.activeElement;
  if (silent && a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  render();
}

/** Añade cosas a la bandeja de entrada de Halo (entrada.json), con reintento si la app escribió a la vez. */
async function send(mutate, message) {
  for (let i = 0; i < 4; i++) {
    const ent = await gh("entrada.json");
    const obj = JSON.parse(b64dec(ent.content));
    mutate(obj);
    const res = await fetch(API + "entrada.json", {
      method: "PUT",
      headers: { Authorization: `Bearer ${S.token}`, Accept: "application/vnd.github+json" },
      body: JSON.stringify({ message: `Web: ${message}`, content: b64enc(JSON.stringify(obj, null, 2)), sha: ent.sha }),
    });
    if (res.ok) { S.entrada = obj; S.sha = (await res.json()).content.sha; return true; }
    if (res.status !== 409 && res.status !== 422) throw new Error(`GitHub ${res.status}`);
    await new Promise((r) => setTimeout(r, 400 + i * 400));
  }
  throw new Error("Conflicto al guardar");
}

function toast(msg, undo) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = document.createElement("div"); t.className = "toast";
  const span = document.createElement("span"); span.textContent = msg; t.appendChild(span);
  if (typeof undo === "function") {
    const b = document.createElement("button"); b.className = "btn ghost small"; b.textContent = "Deshacer";
    b.onclick = async () => { t.remove(); try { await undo(); render(); toast("Deshecho"); } catch { toast("No se pudo deshacer"); } };
    t.appendChild(b);
  }
  document.body.appendChild(t); setTimeout(() => t.remove(), undo ? 7000 : 3200);
}

// ---------- Datos derivados ----------
const L = () => S.latest || {};
const today = () => ymd(new Date());
/** Texto con saltos de línea → párrafos (los análisis de Claude vienen en varios párrafos). */
const paras = (t) => String(t || "").split(/\n\s*\n|\n/).filter((x) => x.trim()).map((x) => `<p>${esc(x.trim())}</p>`).join("");
/** «datos de ayer» / «datos del jue 3» para lo que viene de una copia de otro día. */
const staleTag = (f) => f === ymd(addDays(new Date(), -1)) ? "datos de ayer" : `datos del ${esc(dayName(parseYmd(f), { weekday: "short", day: "numeric" }))}`;
const generated = () => L().generado ? new Date(L().generado) : null;

function foodToday() {
  const c = (L().hoy || {}).comida || {};
  const logged = (L().fecha === today() ? c.apuntado_en_halo : []) || [];
  const pend = queued("comidas", (x) => x.fecha && x.fecha.startsWith(today()));
  const base = L().fecha === today() ? c : {};
  // Borrados y cambios que aún no ha aplicado Halo
  const orig = Object.fromEntries((((L().comidas_14d || {})[today()]) || []).map((x) => [x.id, x]));
  const adj = { kcal: 0, proteina_g: 0, hidratos_g: 0, grasa_g: 0 };
  queued("correcciones", (x) => (x.tipo === "borrar_comida" || x.tipo === "editar_comida") && orig[x.entrada]).forEach((x) => {
    const o = orig[x.entrada]; Object.keys(adj).forEach((k) => { adj[k] += x.tipo === "borrar_comida" ? -(o[k] || 0) : x[k] != null ? x[k] - (o[k] || 0) : 0; });
  });
  const sum = (k1, k2) => (base[k1] || 0) + (adj[k2] || 0) + pend.reduce((a, x) => a + (x[k2] || 0), 0);
  return {
    logged, pend,
    kcal: sum("kcal", "kcal"), protein: sum("proteina_g", "proteina_g"),
    carbs: sum("hidratos_g", "hidratos_g"), fat: sum("grasa_g", "grasa_g"),
    goals: base.objetivos || null,
  };
}
function goals() {
  const g = foodToday().goals || {};
  return { kcal: g.kcal || g.calorias || GOALS.kcal, protein: g.proteina_g || g.proteina || GOALS.protein, carbs: g.hidratos_g || GOALS.carbs, fat: g.grasa_g || GOALS.fat };
}

function shiftsMap() {
  const types = L().tipos_turno || [];
  const m = {};
  (L().turnos || []).forEach((t) => { m[t.fecha] = t; });
  // Cambios hechos en la web que la app aún no ha recogido
  const ts = generated();
  ((S.entrada || {}).turnos || []).filter((x) => x.origen === "web").forEach((x) => {
    const created = x.creado ? new Date(x.creado) : null;
    if (ts && created && created < ts) return; // ya sincronizado por la app
    if (!x.turno) { delete m[x.fecha]; return; }
    const t = types.find((y) => y.abrev === x.turno || y.nombre === x.turno);
    if (t) m[x.fecha] = { ...t, fecha: x.fecha, turno: t.nombre, pending: true };
  });
  Object.entries(S.shiftEdits).forEach(([d, abbr]) => {
    if (!abbr) { m[d] = { fecha: d, cleared: true }; return; }
    const t = types.find((y) => y.abrev === abbr);
    if (t) m[d] = { ...t, fecha: d, turno: t.nombre, editing: true };
  });
  return m;
}
const typeIndex = (abbr) => (L().tipos_turno || []).findIndex((t) => t.abrev === abbr);

function trend(weights) {
  const w = [...weights].sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!w.length) return null;
  let t = w[0].kg; const pts = [{ fecha: w[0].fecha, v: t }];
  for (let i = 1; i < w.length; i++) {
    const days = Math.max((parseYmd(w[i].fecha) - parseYmd(w[i - 1].fecha)) / 864e5, 0.5);
    t += (1 - Math.exp(-days / 10)) * (w[i].kg - t);
    pts.push({ fecha: w[i].fecha, v: t });
  }
  return { pts, current: t };
}

// ---------- Componentes ----------
function gauge(value, max, color, label, sub) {
  const r = 70, c = 2 * Math.PI * r, arc = 0.75, frac = Math.max(0, Math.min(1, (value || 0) / max));
  return `<div class="gauge"><svg viewBox="0 0 168 168">
    <defs><linearGradient id="g${label}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>
    <circle cx="84" cy="84" r="${r}" fill="none" stroke="${C.line}" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * arc} ${c}" transform="rotate(135 84 84)"/>
    <circle cx="84" cy="84" r="${r}" fill="none" stroke="url(#g${label})" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * arc * frac} ${c}" transform="rotate(135 84 84)" style="transition:stroke-dasharray .8s"/>
  </svg><div class="center"><div class="num" ${value == null ? "" : `data-count="${value}" data-key="gauge-${label}"`}>${value == null ? "—" : fmt(value)}</div><div class="label" style="color:${color}">${esc(sub || "")}</div></div></div>`;
}
const ring = (frac, color, size = 64, stroke = 8, inner = "") => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<div style="position:relative;width:${size}px;height:${size}px;flex:none"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${C.line}" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><div style="position:absolute;inset:0;display:grid;place-items:center;font-size:12px;font-weight:800">${inner}</div></div>`;
};
const bar = (frac, color) => `<div class="bar"><i style="width:${Math.max(0, Math.min(1, frac)) * 100}%;--c:${color}"></i></div>`;
const card = (cls, title, accent, body, right = "", icon = "") => `<section class="card ${cls}" style="--accent:${accent}"><h3>${icon ? plate(icon, accent) : ""}${esc(title)}${right ? `<span class="right">${right}</span>` : ""}</h3>${body}</section>`;
const tile = (label, value, unit, color, sub) => `<div class="tile"><div class="label">${esc(label)}</div><div class="num" style="color:${color}">${value}<span class="unit">${esc(unit || "")}</span></div>${sub ? `<div class="faint" style="margin-top:2px">${esc(sub)}</div>` : ""}</div>`;
const readinessColor = (v) => v == null ? C.dim : v >= 75 ? C.green : v >= 50 ? C.yellow : v >= 25 ? C.orange : C.red;
const cleanName = (raw) => {
  let p = String(raw || "").split(" - ").map((s) => s.trim());
  const notPlaces = ["fuerza", "carrera", "rodaje", "series", "gimnasio", "tirada", "caminata", "paseo", "cinta"];
  if (p.length > 1 && !/\s|\d/.test(p[0]) && !notPlaces.includes(p[0].toLowerCase())) p.shift();
  while (p.length > 1 && (p[p.length - 1].length < 14 || /^(anda|si )/i.test(p[p.length - 1]))) p.pop();
  return p.join(" - ") || raw;
};
const paceStr = (s) => s ? `${Math.floor(s / 60)}:${pad(Math.round(s % 60))}` : "—";
const paceSec = (str) => { if (!str) return null; const [m, s] = str.split(":").map(Number); return m * 60 + (s || 0); };

function chart(id, cfg) {
  const el = document.getElementById(id); if (!el || !window.Chart) return;
  charts.push(new Chart(el, cfg));
}
function chartDefaults() {
  if (!window.Chart) return;
  Chart.defaults.color = C.dim; Chart.defaults.borderColor = C.line;
  Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
  Chart.defaults.plugins.legend.labels.boxWidth = 10; Chart.defaults.plugins.legend.labels.boxHeight = 10;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.tooltip.backgroundColor = C.tooltip; Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 10; Chart.defaults.maintainAspectRatio = false;
}

// ---------- Iconos ----------
const I = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
  hoy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 12l5-5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  sueno: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
  carrera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="14" cy="4" r="2"/><path d="M6 20l4-6 3 2 1 5M10 14l1-5 4 2 3 1M11 9l-3 2-2 3"/></svg>',
  fuerza: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/></svg>',
  dieta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 1-3 3-3 6s1 4 3 4v8"/></svg>',
  turnos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  mes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16v16H4z"/><path d="M4 9h16M9 9v11"/></svg>',
  alimentos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V5a3 3 0 0 1 6 0v3"/></svg>',
  historia: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M8.5 15l2 2 4-4"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};
const TABS = [["hoy", "Hoy"], ["plan", "Plan"], ["mes", "Mes"], ["historia", "Tendencias"], ["sueno", "Sueño"], ["carrera", "Carrera"], ["fuerza", "Fuerza"], ["dieta", "Dieta"], ["menu", "Menú"], ["alimentos", "Alimentos"], ["turnos", "Turnos"], ["ajustes", "Ajustes"]];

// ---------- Bandeja: lo que la web manda y Halo aún no ha leído ----------
let _procSrc = null, _proc = new Set();
const processedSet = () => { if (_procSrc !== S.latest) { _procSrc = S.latest; _proc = new Set(L().bandeja_procesada || []); } return _proc; };
function isQueued(x) {
  if (!x || !x.id) return false;
  if (L().bandeja_procesada) return !processedSet().has(x.id);
  const g = generated(); return !g || !x.creado || new Date(x.creado) > g;
}
const queued = (key, pred = () => true) => ((S.entrada || {})[key] || []).filter((x) => isQueued(x) && pred(x));
const QUEUE_KEYS = { comidas: "Comida", pesos_gym: "Peso de gimnasio", habitos: "Hábito", turnos: "Turno", pesadas: "Pesada", objetivos: "Objetivos", garmin: "Calendario de Garmin", correcciones: "Corrección" };
const stamp = (item, p) => ({ id: uid(p), ...item, origen: "web", creado: new Date().toISOString() });

async function enqueue(key, item, label) {
  const it = stamp(item, key.slice(0, 3));
  await send((o) => { (o[key] = o[key] || []).push(it); }, label);
  return it;
}
async function unqueue(key, ids, label = "deshacer") {
  const set = new Set([].concat(ids));
  await send((o) => { o[key] = (o[key] || []).filter((x) => !set.has(x.id)); }, label);
}
/** Guarda, avisa y ofrece deshacer. `run` devuelve la función de deshacer (o nada). */
async function act(btn, run, okMsg) {
  if (btn) btn.disabled = true;
  try { const undo = await run(); render(); toast(okMsg, undo); }
  catch (e) { console.error(e); toast("No se pudo guardar. Prueba otra vez."); if (btn) btn.disabled = false; }
}

// ---------- Ajustes de la app (con lo pendiente encima) ----------
function queuedSetting(key) { return queued("correcciones", (x) => x.tipo === "ajuste" && x.clave === key).pop(); }
function appSetting(key) { const q = queuedSetting(key); return q ? q.valor : (L().ajustes_app || {})[key]; }
async function setSetting(key, value, label) {
  const it = stamp({ tipo: "ajuste", clave: key, ...(value === undefined ? {} : { valor: value }) }, "aj");
  await send((o) => { o.correcciones = (o.correcciones || []).filter((x) => !(x.tipo === "ajuste" && x.clave === key && isQueued(x))); o.correcciones.push(it); }, label);
  return () => unqueue("correcciones", it.id);
}
const fixItem = (obj, label) => enqueue("correcciones", obj, label);

// Descansos
const defaultRest = (date) => [0, 3].includes(parseYmd(date).getDay());
function isRest(date) {
  const q = queuedSetting("rest.manual." + date);
  if (q) return typeof q.valor === "boolean" ? q.valor : defaultRest(date);
  const v = (L().ajustes_app || {})["rest.manual." + date];
  if (typeof v === "boolean") return v;
  const base = L().fecha || today(), d14 = L().descansos_14d;
  if (d14 && date >= base && date < ymd(addDays(parseYmd(base), 14))) return d14.includes(date);
  return defaultRest(date);
}
async function toggleRest(date, btn) {
  const on = !isRest(date), d = dayName(parseYmd(date), { weekday: "long", day: "numeric" });
  await act(btn, () => setSetting("rest.manual." + date, on, `${on ? "descanso" : "entreno"} ${date}`), on ? `${d}: descanso` : `${d}: día de entreno`);
}

// Hábitos
// Los que ya marcaste hoy: los guardados en la app (o, si la copia no los trae, los «hecho» de habitos_hoy).
function habitsDone(key) {
  const d = L(), saved = appSetting(key);
  if (Array.isArray(saved)) return new Set(saved);
  const fromApp = d.fecha === today() && Array.isArray(d.habitos_hoy) ? d.habitos_hoy.filter((x) => !x.auto && x.hecho).map((x) => x.id) : [];
  return new Set([...fromApp, ...((d.hoy && d.fecha === today() && d.hoy.habitos_marcados) || [])]);
}
function habitList() {
  const d = L(), f = foodToday(), g = goals(), h = d.hoy || {};
  const base = d.fecha === today() && d.habitos_hoy ? d.habitos_hoy : [
    { id: "creatina", titulo: "Creatina con el café" }, ...(new Date().getDay() === 3 ? [{ id: "pesada", titulo: "Pesada en ayunas" }] : []),
    { id: "proteina", titulo: `Proteína ≥ ${g.protein} g`, auto: true }, { id: "pasos", titulo: "10.000 pasos", auto: true },
    { id: "magnesio", titulo: "Magnesio (2 cápsulas)" }, { id: "dormir", titulo: "En la cama a su hora" }];
  const key = "habits." + today(), q = queuedSetting(key);
  const manual = habitsDone(key);
  queued("habitos", (x) => x.fecha === today()).forEach((x) => manual.add(x.habito));
  const emoji = { creatina: "☕️", pesada: "⚖️", proteina: "🍗", pasos: "🚶", magnesio: "💊", dormir: "🛏️" };
  return base.map((x) => {
    const auto = x.auto ?? ["proteina", "pasos"].includes(x.id);
    const on = x.id === "proteina" ? f.protein >= g.protein : x.id === "pasos" ? L().fecha === today() && (h.pasos || 0) >= (h.objetivo_pasos || GOALS.steps) : auto ? L().fecha === today() && !!x.hecho : manual.has(x.id);
    return { ...x, auto, on, emoji: emoji[x.id] || "✓", pending: !!q && !auto };
  });
}
async function toggleHabit(id, btn) {
  const key = "habits." + today();
  const set = habitsDone(key);
  queued("habitos", (x) => x.fecha === today()).forEach((x) => set.add(x.habito));
  const on = !set.has(id); on ? set.add(id) : set.delete(id);
  await act(btn, () => setSetting(key, [...set], `hábito ${id}`), on ? "Hábito hecho ✓" : "Hábito desmarcado");
}

// ---------- Calendario de Garmin ----------
const isRunName = (n) => /rodaje|carrera|z2|series|tirada|run|progresiv|calidad/i.test(n || "");
const canEditGarmin = () => Array.isArray(L().entrenos_garmin) && (L().garmin_programado || []).every((g) => "programado_id" in g);
function garminWeek() {
  const lib = L().entrenos_garmin || [];
  let items = (L().garmin_programado || []).map((g) => ({ ...g, nombre: cleanName(g.entreno), carrera: g.carrera ?? isRunName(g.entreno), key: "g" + (g.programado_id ?? g.fecha + g.entreno) }));
  queued("garmin").forEach((a) => {
    if (a.accion === "quitar") items = items.map((x) => x.programado_id === a.programado ? { ...x, removed: true, queueId: a.id } : x);
    else if (a.accion === "mover") items = items.map((x) => x.programado_id === a.programado ? { ...x, from: x.fecha, fecha: a.fecha, pending: true, queueId: a.id } : x);
    else if (a.accion === "programar") {
      const w = lib.find((w) => w.id === a.entreno) || {}, n = w.nombre || a.nombre || "Entreno";
      items.push({ fecha: a.fecha, entreno: n, nombre: cleanName(n), entreno_id: a.entreno, carrera: w.carrera ?? isRunName(n), pending: true, queueId: a.id, isNew: true, key: "q" + a.id });
    }
  });
  return items;
}
const findWk = (key) => garminWeek().find((x) => x.key === key);
async function scheduleWorkout(w, date, btn) {
  await act(btn, async () => { const it = await enqueue("garmin", { accion: "programar", entreno: w.id, fecha: date, nombre: w.nombre, carrera: w.carrera }, `programar ${w.nombre}`); return () => unqueue("garmin", it.id); },
    `${cleanName(w.nombre)} → ${dayName(parseYmd(date), { weekday: "long", day: "numeric" })}`);
}
async function removeWorkout(x, btn) {
  if (x.isNew) return act(btn, async () => { await unqueue("garmin", x.queueId, "quitar"); }, "Quitado");
  await act(btn, async () => {
    const it = stamp({ accion: "quitar", programado: x.programado_id, entreno: x.entreno_id, nombre: x.nombre, desde: x.fecha }, "gar");
    await send((o) => { o.garmin = (o.garmin || []).filter((a) => !(isQueued(a) && a.programado === x.programado_id)); o.garmin.push(it); }, `quitar ${x.nombre}`);
    return () => unqueue("garmin", it.id);
  }, `${x.nombre}: se quitará de Garmin`);
}
async function moveWorkout(x, date, btn) {
  if (x.fecha === date) return;
  const label = `${x.nombre} → ${dayName(parseYmd(date), { weekday: "long", day: "numeric" })}`;
  if (x.isNew) return act(btn, async () => { await send((o) => { (o.garmin || []).forEach((a) => { if (a.id === x.queueId) a.fecha = date; }); }, label); }, label);
  const original = x.from || x.fecha;
  await act(btn, async () => {
    const it = stamp({ accion: "mover", programado: x.programado_id, entreno: x.entreno_id, fecha: date, nombre: x.nombre, desde: original }, "gar");
    await send((o) => {
      o.garmin = (o.garmin || []).filter((a) => !(isQueued(a) && a.accion === "mover" && a.programado === x.programado_id));
      if (date !== original) o.garmin.push(it);
    }, label);
    return date !== original ? () => unqueue("garmin", it.id) : null;
  }, label);
}

// ---------- Hojas (modales) ----------
function sheet(html, onMount, cls = "") {
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="sheet ${cls}">${html}</div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.onclick = (e) => { if (e.target === m) close(); };
  m.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  m.querySelectorAll("[data-close]").forEach((b) => b.onclick = close);
  onMount && onMount(m, close);
  return m;
}
const next8 = () => [...Array(8)].map((_, i) => ymd(addDays(new Date(), i)));
const shortDay = (date) => date === today() ? "Hoy" : date === ymd(addDays(new Date(), 1)) ? "Mañana" : dayName(parseYmd(date), { weekday: "short", day: "numeric" });

function openLibrary(date, hint = "all", query = "") {
  const lib = L().entrenos_garmin || [];
  if (!lib.length) return toast("Actualiza Halo a la 2.11 para programar entrenos desde aquí");
  let filter = hint, q = query, day = date || today();
  sheet(`<h2>Programar entreno</h2><div class="faint" style="margin-bottom:12px">De tus entrenos guardados en Garmin. Halo lo pone en tu calendario al abrirse.</div>
    <label class="label">Día</label><select id="lbDay" style="margin:4px 0 12px">${next8().map((d) => `<option value="${d}" ${d === day ? "selected" : ""}>${shortDay(d)}${isRest(d) ? " · descanso" : ""}</option>`).join("")}</select>
    <div class="row" style="gap:8px;margin-bottom:10px"><input type="search" id="lbQ" placeholder="Buscar…" value="${esc(q)}"><div class="seg" id="lbF">${[["all", "Todos"], ["run", "Carrera"], ["gym", "Fuerza"]].map(([k, l]) => `<button data-f="${k}" class="${k === filter ? "on" : ""}">${l}</button>`).join("")}</div></div>
    <div class="list" id="lbList" style="max-height:46vh;overflow:auto"></div>
    <button class="btn ghost" data-close style="width:100%;margin-top:12px">Cerrar</button>`, (m, close) => {
    const draw = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const list = lib.filter((w) => (filter === "all" || (filter === "run") === !!w.carrera) && words.every((x) => w.nombre.toLowerCase().includes(x)));
      $("#lbList", m).innerHTML = list.map((w) => `<button class="item pick" data-w="${w.id}"><span class="icon">${w.carrera ? "🏃" : "🏋️"}</span><div class="grow t" style="text-align:left">${esc(cleanName(w.nombre))}</div><span class="faint">Programar</span></button>`).join("") || `<div class="empty">No hay entrenos con eso.</div>`;
      m.querySelectorAll("[data-w]").forEach((b) => b.onclick = async () => { const w = lib.find((x) => String(x.id) === b.dataset.w); close(); await scheduleWorkout(w, $("#lbDay", m)?.value || day, null); });
    };
    $("#lbQ", m).oninput = (e) => { q = e.target.value; draw(); };
    $("#lbDay", m).onchange = (e) => { day = e.target.value; };
    m.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { filter = b.dataset.f; m.querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("on", x === b)); draw(); });
    draw(); setTimeout(() => $("#lbQ", m).focus(), 40);
  });
}
function openDayPicker(x) {
  const map = shiftsMap();
  sheet(`<h2>Mover «${esc(x.nombre)}»</h2><div class="faint" style="margin-bottom:12px">Elige el nuevo día.</div>
    <div class="daypick">${next8().map((d) => { const t = map[d]; return `<button data-d="${d}" class="${d === x.fecha ? "on" : ""}"><b>${shortDay(d)}</b>${t && !t.cleared ? `<span class="chip" style="background:${shiftColor(t.abrev, typeIndex(t.abrev))}">${esc(t.abrev)}</span>` : ""}${isRest(d) ? '<span class="faint">descanso</span>' : ""}</button>`; }).join("")}</div>
    <button class="btn ghost" data-close style="width:100%;margin-top:12px">Cancelar</button>`, (m, close) => {
    m.querySelectorAll("[data-d]").forEach((b) => b.onclick = () => { close(); moveWorkout(x, b.dataset.d, null); });
  });
}
async function saveWeight(kg, btn) {
  await act(btn, async () => { const it = await enqueue("pesadas", { kg, fecha: nowISO() }, `pesada ${kg} kg`); return () => unqueue("pesadas", it.id); }, `Pesada de ${fmt(kg, 1)} kg guardada. Halo la sube a Garmin.`);
}
function openWeight() {
  sheet(`<h2>Pesarme</h2><div class="faint" style="margin-bottom:12px">Se guarda en Garmin cuando Halo la recoge.</div>
    <div class="qty"><input type="number" id="wv" step="0.1" inputmode="decimal" placeholder="91,5"><span class="muted">kg</span></div>
    <div class="row" style="gap:10px;margin-top:16px"><button class="btn ghost" data-close style="flex:1">Cancelar</button><button class="btn green" id="wok" style="flex:2">Guardar</button></div>`, (m, close) => {
    const v = $("#wv", m); setTimeout(() => v.focus(), 40);
    const go = () => { const kg = parseFloat((v.value || "").replace(",", ".")); if (!(kg > 30 && kg < 250)) return toast("Escribe tu peso en kg"); close(); saveWeight(kg); };
    $("#wok", m).onclick = go; v.onkeydown = (e) => { if (e.key === "Enter") go(); };
  });
}

// ---------- Vista: Plan de la semana ----------
function viewPlan() {
  const days = next8(), items = garminWeek(), map = shiftsMap(), sug = L().plan_semana || [];
  const editable = canEditGarmin();
  const live = items.filter((x) => !x.removed && days.slice(0, 7).includes(x.fecha));
  const runs = live.filter((x) => x.carrera).length, gyms = live.length - runs, rests = days.slice(0, 7).filter(isRest).length;
  const goal = (n, a, b, label) => `<div class="tile"><div class="label">${label}</div><div class="num" style="color:${n >= a && n <= b ? C.green : C.yellow}">${n}<span class="unit">${a === b ? `/ ${a}` : `/ ${a}–${b}`}</span></div></div>`;
  const pend = queued("garmin").length + queued("correcciones", (x) => x.tipo === "ajuste" && /^rest\.manual\./.test(x.clave)).length;
  const wk = (x) => `<div class="wk ${x.carrera ? "run" : "gym"} ${x.pending ? "pend" : ""} ${x.removed ? "gone" : ""}" ${editable && !x.removed ? `draggable="true" data-wk="${esc(x.key)}"` : ""}>
      <span class="e">${x.carrera ? "🏃" : "🏋️"}</span><div class="grow"><div class="t">${esc(x.nombre)}</div>${x.removed ? '<div class="pending">se quitará</div>' : x.pending ? `<div class="pending">${x.isNew ? "nuevo" : "movido"} · pendiente</div>` : ""}</div>
      ${x.removed ? `<div class="acts"><button class="ic" data-undo-g="${esc(x.queueId)}" title="Deshacer">↶</button></div>` : editable ? `<div class="acts"><button class="ic" data-move="${esc(x.key)}" title="Mover a otro día">⇄</button><button class="ic" data-del="${esc(x.key)}" title="Quitar">✕</button></div>` : ""}</div>`;
  const col = (date) => {
    const list = items.filter((x) => x.fecha === date), t = map[date], rest = isRest(date);
    const s = sug.find((p) => p.fecha === date && (p.tipo === "run" || p.tipo === "strength"));
    const restQ = !!queuedSetting("rest.manual." + date);
    return `<div class="daycol ${rest ? "rest" : ""} ${date === today() ? "today" : ""}" data-drop="${date}">
      <div class="dh"><div><b>${shortDay(date)}</b>${date !== today() && date !== ymd(addDays(new Date(), 1)) ? "" : ` <span class="faint">${parseYmd(date).getDate()}</span>`}</div>
        ${t && !t.cleared ? `<span class="chip" title="${esc(t.turno || "")}" style="background:${shiftColor(t.abrev, typeIndex(t.abrev))}">${esc(t.abrev)}</span>` : ""}</div>
      ${t && t.trabaja && t.inicio ? `<div class="faint">${esc(t.inicio)}–${esc(t.fin)}</div>` : `<div class="faint">${t && !t.cleared ? esc(t.turno || "") : "Libre"}</div>`}
      <div class="slots">${list.map(wk).join("")}
        ${!list.some((x) => !x.removed) && rest ? `<div class="restnote">😴 Descanso</div>` : ""}
        ${!list.some((x) => !x.removed) && !rest && s ? `<button class="ghostwk" data-sug="${date}" data-kind="${s.tipo === "run" ? "run" : "gym"}" data-q="${esc(s.tipo === "run" ? "" : (s.titulo || "").replace(/^Fuerza:\s*/, "").split(" + ")[0])}"><span>💡 ${esc(s.titulo)}</span><small>${esc(s.cuando || "")}</small></button>` : ""}</div>
      <div class="dfoot">${editable ? `<button class="btn ghost small" data-add="${date}">+ Añadir</button>` : ""}
        <button class="toggle ${rest ? "on" : ""}" data-rest="${date}" title="Marcar como día de descanso">${rest ? "Descanso ✓" : "Descanso"}${restQ ? " ·" : ""}</button></div></div>`;
  };
  return `<div class="grid">
    ${card("c12", "Hoy y los 7 días siguientes", C.orange, `<div class="row wrap between" style="gap:14px">
      <div class="tiles" style="flex:1;min-width:280px;grid-template-columns:repeat(3,1fr)">${goal(runs, 3, 3, "Rodajes")}${goal(gyms, 2, 3, "Fuerza")}${goal(rests, 2, 2, "Descansos")}</div>
      <div class="muted" style="max-width:420px">${editable ? "Mueve un entreno con ⇄ (o arrástralo, en el ordenador), quítalo con ✕ o añade con «+ Añadir». 💡 = lo que te propone Halo según tus turnos." : "Para mover entrenos desde aquí, actualiza Halo a la 2.11 y ábrela una vez. Los descansos ya los puedes marcar."}</div></div>
      ${pend ? `<div class="pending" style="margin-top:12px">${pend} cambio${pend > 1 ? "s" : ""} pendiente${pend > 1 ? "s" : ""}: Halo los aplica en Garmin al abrirse.</div>` : ""}`)}
    <div class="c12 board">${days.map(col).join("")}</div>
  </div>`;
}
function afterPlan() {
  let dragKey = null;
  document.querySelectorAll("[data-wk]").forEach((el) => {
    el.addEventListener("dragstart", (e) => { dragKey = el.dataset.wk; el.classList.add("dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragKey); });
    el.addEventListener("dragend", () => { el.classList.remove("dragging"); document.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); });
  });
  document.querySelectorAll("[data-drop]").forEach((el) => {
    el.addEventListener("dragover", (e) => { if (!dragKey) return; e.preventDefault(); el.classList.add("over"); });
    el.addEventListener("dragleave", () => el.classList.remove("over"));
    el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("over"); const x = findWk(dragKey || e.dataTransfer.getData("text/plain")); dragKey = null; if (x) moveWorkout(x, el.dataset.drop, null); });
  });
  document.querySelectorAll("[data-move]").forEach((b) => b.onclick = () => { const x = findWk(b.dataset.move); x && openDayPicker(x); });
  document.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { const x = findWk(b.dataset.del); x && removeWorkout(x, b); });
  document.querySelectorAll("[data-undo-g]").forEach((b) => b.onclick = () => act(b, async () => { await unqueue("garmin", b.dataset.undoG); }, "Deshecho"));
  document.querySelectorAll("[data-add]").forEach((b) => b.onclick = () => openLibrary(b.dataset.add));
  document.querySelectorAll("[data-sug]").forEach((b) => b.onclick = () => openLibrary(b.dataset.sug, b.dataset.kind, b.dataset.q));
}

// ---------- Dieta: comidas de hoy (editar y borrar) y despensa ----------
function mealsToday() {
  const d = L(), list = (d.comidas_14d || {})[today()];
  const base = (list || (d.fecha === today() ? ((d.hoy || {}).comida || {}).apuntado_en_halo : []) || []).map((x) => ({ ...x, src: "app" }));
  const fx = queued("correcciones", (x) => x.tipo === "borrar_comida" || x.tipo === "editar_comida");
  const out = base.map((x) => {
    const del = fx.find((f) => f.tipo === "borrar_comida" && f.entrada === x.id), ed = fx.filter((f) => f.tipo === "editar_comida" && f.entrada === x.id).pop();
    return del ? { ...x, deleted: true, fixId: del.id } : ed ? { ...x, ...Object.fromEntries(["nombre", "kcal", "proteina_g", "hidratos_g", "grasa_g"].filter((k) => ed[k] != null).map((k) => [k, ed[k]])), edited: true, fixId: ed.id } : x;
  });
  queued("comidas", (x) => x.fecha && x.fecha.startsWith(today())).forEach((x) => { const t = new Date(x.fecha); out.push({ ...x, hora: `${t.getHours()}:${pad(t.getMinutes())}`, src: "web", queueId: x.id }); });
  return out.sort((a, b) => (a.hora || "").padStart(5, "0").localeCompare((b.hora || "").padStart(5, "0")));
}
function openEditMeal(e) {
  sheet(`<h2>Editar comida</h2><div class="faint" style="margin-bottom:12px">${e.src === "web" ? "Aún no ha llegado a Halo: se cambia aquí mismo." : "Halo la cambiará en Apple Salud al abrirse."}</div>
    <div class="stack"><input type="text" id="en" value="${esc(e.nombre)}">
    <div class="row"><label class="grow"><span class="label">kcal</span><input type="number" id="ek" value="${e.kcal ?? ""}" inputmode="decimal"></label><label class="grow"><span class="label">Proteína g</span><input type="number" id="ep" value="${e.proteina_g ?? ""}" inputmode="decimal"></label></div>
    <div class="row"><label class="grow"><span class="label">Hidratos g</span><input type="number" id="ec" value="${e.hidratos_g ?? ""}" inputmode="decimal"></label><label class="grow"><span class="label">Grasa g</span><input type="number" id="ef" value="${e.grasa_g ?? ""}" inputmode="decimal"></label></div></div>
    <div class="row" style="gap:10px;margin-top:16px"><button class="btn ghost" id="edel" style="flex:1;color:${C.red}">Borrar</button><button class="btn ghost" data-close style="flex:1">Cancelar</button><button class="btn green" id="eok" style="flex:2">Guardar</button></div>`, (m, close) => {
    const num = (id) => { const v = $(id, m).value; return v === "" ? null : parseFloat(v.replace(",", ".")); };
    $("#eok", m).onclick = () => {
      const ch = { nombre: $("#en", m).value.trim() || e.nombre, kcal: num("#ek"), proteina_g: num("#ep"), hidratos_g: num("#ec"), grasa_g: num("#ef") };
      close();
      if (e.src === "web") return act(null, async () => { await send((o) => { (o.comidas || []).forEach((x) => { if (x.id === e.queueId) Object.assign(x, ch); }); }, "editar comida"); }, "Comida cambiada");
      act(null, async () => { const it = await fixItem({ tipo: "editar_comida", entrada: e.id, ...ch }, "editar comida"); return () => unqueue("correcciones", it.id); }, "Comida cambiada · Halo la actualiza al abrirse");
    };
    $("#edel", m).onclick = () => { close(); deleteMeal(e); };
  });
}
function deleteMeal(e, btn) {
  if (e.src === "web") return act(btn, async () => { await unqueue("comidas", e.queueId, "borrar comida"); }, "Borrada");
  act(btn, async () => { const it = await fixItem({ tipo: "borrar_comida", entrada: e.id }, "borrar comida"); return () => unqueue("correcciones", it.id); }, `«${e.nombre}» se borrará al abrir Halo`);
}
function pantry() {
  const p = L().despensa || {}, deltas = {};
  queued("correcciones", (x) => x.tipo === "despensa").forEach((x) => { const cur = deltas[x.producto] || { d: 0 }; if (x.raciones != null) deltas[x.producto] = { set: x.raciones, d: 0 }; else cur.d += x.cambio || 0, deltas[x.producto] = cur; });
  queued("comidas", (x) => x.producto && x.raciones).forEach((x) => { const cur = deltas[x.producto] || { d: 0 }; cur.d -= x.raciones; deltas[x.producto] = cur; });
  const items = (p.productos || []).map((x) => { const dl = deltas[x.id]; const n = dl ? (dl.set ?? x.raciones) + dl.d : x.raciones; return { ...x, raciones: Math.max(0, +n.toFixed(2)), pending: !!dl }; });
  Object.entries(deltas).forEach(([id, dl]) => { if (dl.set != null && !items.some((x) => x.id === id)) { const c = CAT.find((c) => c.id === id) || {}; items.push({ id, nombre: c.name || id, racion: c.unit, raciones: dl.set + dl.d, pending: true }); } });
  return { items: items.sort((a, b) => (a.raciones <= 0) - (b.raciones <= 0) || a.nombre.localeCompare(b.nombre)), sinControl: p.sin_control || [] };
}
function pantryCard() {
  const { items, sinControl } = pantry();
  const add = CAT.filter((c) => sinControl.includes(c.id) || !items.some((x) => x.id === c.id));
  return card("c6", "Despensa", C.yellow, `${items.length ? `<div class="list">${items.map((x) => { const c = CAT.find((c) => c.id === x.id); return `<div class="item ${x.raciones <= 0 ? "dimmed" : ""}"><span class="icon">${c ? c.emoji : "🥫"}</span><div class="grow"><div class="t">${esc(x.nombre)}</div><div class="faint">${esc(x.racion || "")}${x.pending ? ' · <span class="pending">pendiente</span>' : ""}</div></div>
      <div class="stepper"><button data-pd="${esc(x.id)}" data-v="-1" title="Quitar una">−</button><b class="num">${fmt(x.raciones, x.raciones % 1 ? 1 : 0)}</b><button data-pd="${esc(x.id)}" data-v="1" title="Añadir una">+</button></div>
      ${c && x.raciones > 0 ? `<button class="btn ghost small" data-eat="${esc(x.id)}" title="Apuntar que te lo comes">Comer</button>` : ""}</div>`; }).join("")}</div>` : `<div class="empty">La despensa está vacía.</div>`}
    <div class="row" style="gap:8px;margin-top:12px"><select id="pAdd"><option value="">Añadir a la despensa…</option>${add.map((c) => `<option value="${esc(c.id)}">${c.emoji} ${esc(c.name)}</option>`).join("")}</select><input type="number" id="pN" value="1" min="0" step="0.5" style="width:80px"><button class="btn ghost" id="pAddB">Añadir</button></div>
    <div class="faint" style="margin-top:8px">Los cambios llegan a Halo al abrirla. Comer algo de aquí también lo descuenta.</div>`);
}
function afterPantry() {
  document.querySelectorAll("[data-pd]").forEach((b) => b.onclick = () => act(b, async () => { const it = await fixItem({ tipo: "despensa", producto: b.dataset.pd, cambio: Number(b.dataset.v) }, "despensa"); return () => unqueue("correcciones", it.id); }, Number(b.dataset.v) > 0 ? "Añadida una ración" : "Quitada una ración"));
  document.querySelectorAll("[data-eat]").forEach((b) => b.onclick = () => openQty(CAT.find((c) => c.id === b.dataset.eat)));
  const ab = $("#pAddB");
  if (ab) ab.onclick = () => { const id = $("#pAdd").value, n = parseFloat($("#pN").value); if (!id || !(n >= 0)) return toast("Elige un producto"); act(ab, async () => { const it = await fixItem({ tipo: "despensa", producto: id, raciones: n }, "despensa"); return () => unqueue("correcciones", it.id); }, "Añadido a la despensa"); };
}

// ---------- Propuesta de comida (un toque) ----------
function suggestionCard(cls = "c4") {
  const s = L().sugerencia_comida;
  if (!s || L().fecha !== today() || !(s.propuesta || []).length) return "";
  const items = s.propuesta.map((p) => ({ ...p, cat: CAT.find((c) => c.id === p.id) || CAT.find((c) => c.name === p.producto) }));
  const tk = items.reduce((a, x) => a + (x.kcal || 0), 0), tp = items.reduce((a, x) => a + (x.proteina_g || 0), 0);
  return card(cls, `Para ${/^desayuno/i.test(s.comida) ? "el" : "la"} ${s.comida}`, C.green, `<div class="list">${items.map((x) => `<div class="item"><span class="icon">${x.cat ? x.cat.emoji : "🍽️"}</span><div class="grow"><div class="t">${esc(x.producto)}</div><div class="faint">${fmt(x.raciones, x.raciones % 1 ? 1 : 0)} × ${esc(x.cat ? x.cat.unit : "ración")}</div></div><b class="num">${fmt(x.kcal)}</b></div>`).join("")}</div>
    <div class="row between" style="margin-top:10px"><span class="muted">${fmt(tk)} kcal · ${fmt(tp)} g proteína</span><button class="btn green small" id="sugAll">Apuntar todo</button></div>
    <div class="faint" style="margin-top:6px">Con lo que tienes en la despensa, para llegar a tu objetivo.</div>`);
}
function afterSuggestion() {
  const b = $("#sugAll"); if (!b) return;
  b.onclick = () => act(b, async () => {
    const s = L().sugerencia_comida, when = nowISO();
    const its = s.propuesta.map((p) => { const c = CAT.find((c) => c.id === p.id) || CAT.find((c) => c.name === p.producto); const r = p.raciones || 1;
      return stamp({ fecha: when, nombre: r === 1 ? p.producto : `${fmt(r, 1)} × ${p.producto}`, kcal: Math.round(p.kcal), proteina_g: +(p.proteina_g || 0).toFixed(1), hidratos_g: c ? +(c.carbs * r).toFixed(1) : 0, grasa_g: c ? +(c.fat * r).toFixed(1) : 0, ...(c ? { producto: c.id, raciones: r } : {}) }, "c"); });
    await send((o) => { (o.comidas = o.comidas || []).push(...its); }, `${s.comida}: propuesta`);
    return () => unqueue("comidas", its.map((x) => x.id));
  }, "Apuntado todo");
}

// ---------- Sueño: ¿a qué hora me acuesto? ----------
function bedtimeCard() {
  const c = L().cama_esta_noche || {};
  const wake = (c.despertar || "7:45").split(":").map(Number), wakeMin = wake[0] * 60 + (wake[1] || 0);
  const rec = (c.acostarse || "23:00").split(":").map(Number), recMin = rec[0] * 60 + (rec[1] || 0);
  if (S.bed == null) S.bed = recMin;
  const bed = S.bed, sleepMin = ((wakeMin - bed + 1440) % 1440) - 15, cycles = sleepMin / 90;
  const col = sleepMin >= 450 ? C.green : sleepMin >= 390 ? C.yellow : C.red;
  const t = (m) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
  return card("c6", "Esta noche", C.purple, `<div class="row wrap between" style="gap:14px"><div><div class="label">Si te acuestas a las</div><div class="num big">${t(bed)}</div></div>
      <div style="text-align:right"><div class="label">Dormirías unas</div><div class="num mid" style="color:${col}">${hm(sleepMin / 60)}</div><div class="faint">${fmt(cycles, 1)} ciclos · despertador ${t(wakeMin)}</div></div></div>
    <input type="range" id="bedR" min="${21 * 60}" max="${25 * 60 + 30}" step="15" value="${bed < 12 * 60 ? bed + 1440 : bed}" style="width:100%;margin:16px 0 6px">
    <div class="row between faint"><span>21:00</span><span style="color:${C.purple}">Halo recomienda ${esc(c.acostarse || "—")}</span><span>01:30</span></div>
    ${c.motivo ? `<div class="faint" style="margin-top:10px">${esc(c.motivo)}</div>` : ""}`, L().fecha && L().fecha !== today() ? `<span class="pending">${staleTag(L().fecha)}</span>` : "");
}
function afterBedtime() {
  const r = $("#bedR"); if (!r) return;
  r.oninput = () => { S.bed = Number(r.value) % 1440; const y = window.scrollY; render(); window.scrollTo(0, y); const n = $("#bedR"); n && n.focus(); };
}

// ---------- Carrera: calculadora de ritmos ----------
function paceCard() {
  const p = S.pace || (S.pace = { dist: 10, min: 60 });
  const pace = p.min * 60 / p.dist;
  const dists = [["5 km", 5], ["10 km", 10], ["Media", 21.0975], ["Maratón", 42.195]];
  const t = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; };
  return card("c7", "Calculadora de ritmo", C.cyan, `<div class="row wrap" style="gap:10px">
      <label class="grow"><span class="label">Distancia (km)</span><input type="number" id="pcD" value="${p.dist}" step="0.1" min="0.4"></label>
      <label class="grow"><span class="label">Tiempo (min)</span><input type="number" id="pcM" value="${p.min}" step="1" min="1"></label>
      <div><div class="label">Ritmo</div><div class="num mid" style="color:${C.cyan}">${paceStr(pace)}<span class="unit">/km</span></div></div></div>
    <input type="range" id="pcR" min="240" max="540" step="5" value="${Math.round(pace)}" style="width:100%;margin:14px 0 4px">
    <div class="row between faint"><span>4:00/km</span><span>arrastra para cambiar el ritmo</span><span>9:00/km</span></div>
    <div class="tiles" style="margin-top:12px">${dists.map(([l, d]) => tile(l, t(pace * d), "", C.cyan)).join("")}</div>`);
}
function afterPace() {
  const upd = (fn) => { fn(S.pace); const y = window.scrollY; render(); window.scrollTo(0, y); };
  const d = $("#pcD"), m = $("#pcM"), r = $("#pcR"); if (!d) return;
  d.onchange = () => upd((p) => { const pace = p.min * 60 / p.dist; p.dist = Math.max(0.4, parseFloat(d.value) || p.dist); p.min = Math.round(pace * p.dist / 60); });
  m.onchange = () => upd((p) => { p.min = Math.max(1, parseFloat(m.value) || p.min); });
  r.oninput = () => upd((p) => { p.min = +(Number(r.value) * p.dist / 60).toFixed(1); });
}

// ---------- Ajustes: objetivos, widget y cola ----------
const METRICS = { recuperacion: "Recuperación", bodyBattery: "Body Battery", sueno: "Horas de sueño", puntuacionSueno: "Puntuación de sueño", vfc: "VFC", pasos: "Pasos", kcal: "Calorías comidas", kcalRestantes: "Calorías que te quedan", proteina: "Proteína" };
function goalsCard() {
  const o = { ...(L().objetivos || {}) }; const q = queued("objetivos").pop(); if (q) Object.assign(o, q);
  const f = (k, l, step, u) => `<label><span class="label">${l}</span><div class="row" style="gap:6px"><input type="number" data-goal="${k}" value="${o[k] ?? ""}" step="${step}"><span class="faint">${u}</span></div></label>`;
  return card("c6", "Objetivos", C.green, `<div class="formgrid">${f("peso_kg", "Peso objetivo", 0.5, "kg")}${f("kcal", "Calorías al día", 10, "kcal")}${f("proteina_g", "Proteína", 5, "g")}${f("hidratos_g", "Hidratos", 5, "g")}${f("grasa_g", "Grasa", 5, "g")}${f("sueno_h", "Sueño", 0.25, "h")}</div>
    <div class="row between" style="margin-top:12px">${q ? '<span class="pending">Pendiente de que abras Halo</span>' : '<span class="faint">Halo y el widget usan estos objetivos.</span>'}<button class="btn green" id="goalSave">Guardar</button></div>`);
}
function widgetCard() {
  const cur = appSetting("widget.prefs") || {}, w = L().widget || {};
  const pr = cur.principal || w.principal || "recuperacion", datos = cur.datos || w.datos || [], plan = cur.mostrarPlan ?? w.mostrar_plan ?? true;
  S.wdg = S.wdg || { principal: pr, datos: [...datos], mostrarPlan: plan };
  const s = S.wdg;
  return card("c6", "Widget", C.cyan, `<label class="label">Dato principal (el círculo)</label><select id="wgP" style="margin:4px 0 12px">${Object.entries(METRICS).map(([k, l]) => `<option value="${k}" ${k === s.principal ? "selected" : ""}>${l}</option>`).join("")}</select>
    <div class="label">Datos al lado (hasta 4, en este orden)</div><div class="chips" style="margin:6px 0 12px">${Object.entries(METRICS).map(([k, l]) => { const i = s.datos.indexOf(k); return `<button data-wd="${k}" class="${i >= 0 ? "on" : ""}">${i >= 0 ? `<b>${i + 1}</b>` : ""}${l}</button>`; }).join("")}</div>
    <label class="row" style="gap:8px"><input type="checkbox" id="wgPlan" ${s.mostrarPlan ? "checked" : ""}> <span>Enseñar el entreno de hoy</span></label>
    <div class="row between" style="margin-top:12px">${queuedSetting("widget.prefs") ? '<span class="pending">Pendiente de que abras Halo</span>' : '<span class="faint">El widget se actualiza tras abrir Halo.</span>'}<button class="btn" id="wgSave">Guardar</button></div>`);
}
function queueCard() {
  const rows = Object.entries(QUEUE_KEYS).flatMap(([k, l]) => queued(k).map((x) => ({ k, l, x })));
  const meals = Object.values(L().comidas_14d || {}).flat(), meal = (id) => (meals.find((m) => m.id === id) || {}).nombre || "comida";
  const dd = (d) => d ? shortDay(d).toLowerCase() : "";
  const prod = (id) => (CAT.find((c) => c.id === id) || {}).name || id;
  const desc = ({ k, x }) => {
    if (k === "comidas") return `${x.nombre} · ${fmt(x.kcal)} kcal`;
    if (k === "pesadas") return `Pesada de ${fmt(x.kg, 1)} kg`;
    if (k === "pesos_gym") return `${x.ejercicio}: ${fmt(x.kg, 1)} kg`;
    if (k === "turnos") return `${dd(x.fecha)}: ${x.turno || "sin turno"}`;
    if (k === "objetivos") return "Nuevos objetivos";
    if (k === "habitos") return `Hábito: ${x.habito}`;
    if (k === "garmin") return x.accion === "programar" ? `Añadir ${cleanName(x.nombre || "entreno")} el ${dd(x.fecha)}` : x.accion === "quitar" ? `Quitar ${x.nombre || "entreno"}${x.desde ? " del " + dd(x.desde) : ""}` : `Mover ${x.nombre || "entreno"} al ${dd(x.fecha)}`;
    if (x.tipo === "borrar_comida") return `Borrar «${meal(x.entrada)}»`;
    if (x.tipo === "editar_comida") return `Cambiar «${meal(x.entrada)}»${x.kcal != null ? ` → ${fmt(x.kcal)} kcal` : ""}`;
    if (x.tipo === "despensa") return `Despensa: ${prod(x.producto)} ${x.raciones != null ? "= " + fmt(x.raciones, 1) : (x.cambio > 0 ? "+" : "") + fmt(x.cambio, 1)}`;
    if (x.tipo === "ajuste") { const c = x.clave || "";
      if (c.startsWith("rest.manual.")) return `${cap(dd(c.slice(12)))}: ${x.valor ? "descanso" : "día de entreno"}`;
      if (c.startsWith("habits.")) return `Hábitos del ${dd(c.slice(7))}`;
      if (c === "widget.prefs") return "Ajustes del widget";
      return `Ajuste ${c}`; }
    return x.tipo || "";
  };
  return card("c12", "Pendiente de llegar a Halo", C.yellow, rows.length ? `<div class="list">${rows.map((r) => `<div class="item"><span class="pill">${esc(r.l)}</span><div class="grow t">${esc(desc(r))}</div><span class="faint">${r.x.creado ? new Date(r.x.creado).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</span><button class="btn ghost small" data-cancel="${esc(r.k)}|${esc(r.x.id)}">Cancelar</button></div>`).join("")}</div>` : `<div class="empty">Nada pendiente: Halo ya tiene todo lo que has hecho aquí.</div>`);
}
function logCard() {
  const log = L().registro;
  if (!Array.isArray(log)) return "";
  const col = { error: C.red, aviso: C.yellow, info: C.cyan };
  return card("c12", "Registro de fallos de Halo", C.red, log.length ? `<div class="list">${log.slice(0, 25).map((e) => `<div class="item"><span class="pill" style="color:${col[e.nivel] || C.dim}">${esc(e.area)}</span><div class="grow t">${esc(e.mensaje)}${e.veces > 1 ? ` <span class="faint">×${e.veces}</span>` : ""}</div><span class="faint">${new Date(e.fecha).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>`).join("")}</div>
    <div class="faint" style="margin-top:8px">Claude lo revisa para ir arreglando cosas. Se borra solo a los 7 días.</div>` : `<div class="empty">Sin fallos en los últimos 7 días 🎉</div>`);
}
function afterSettingsCards() {
  const gs = $("#goalSave");
  if (gs) gs.onclick = () => { const o = {}; document.querySelectorAll("[data-goal]").forEach((i) => { const v = parseFloat(i.value.replace(",", ".")); if (v > 0) o[i.dataset.goal] = v; });
    act(gs, async () => { const it = await enqueue("objetivos", o, "objetivos"); return () => unqueue("objetivos", it.id); }, "Objetivos guardados"); };
  const wp = $("#wgP"); if (wp) wp.onchange = () => { S.wdg.principal = wp.value; };
  document.querySelectorAll("[data-wd]").forEach((b) => b.onclick = () => { const d = S.wdg.datos, k = b.dataset.wd, i = d.indexOf(k); if (i >= 0) d.splice(i, 1); else if (d.length < 4) d.push(k); else return toast("Como mucho 4"); const y = window.scrollY; render(); window.scrollTo(0, y); });
  const wpl = $("#wgPlan"); if (wpl) wpl.onchange = () => { S.wdg.mostrarPlan = wpl.checked; };
  const ws = $("#wgSave"); if (ws) ws.onclick = () => act(ws, () => setSetting("widget.prefs", { ...S.wdg }, "widget"), "Widget guardado");
  document.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => { const [k, id] = b.dataset.cancel.split("|"); act(b, async () => { await unqueue(k, id, "cancelar"); }, "Cancelado"); });
}

// ---------- Detalle de una carrera ----------
var ZC = [C.zone1, C.green, C.yellow, C.orange, C.red];
const zoneOf = (hr) => hr == null ? null : hr < 142 ? 1 : hr <= 156 ? 2 : hr <= 166 ? 3 : hr <= 176 ? 4 : 5;
const durStr = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; };
S.runCache = S.runCache || {};

async function openRun(id) {
  S.runId = String(id); S.runView = S.runView || "pace";
  if (S.tab !== "carrera") S.tab = "carrera";
  try { history.pushState({ run: S.runId }, "", "#carrera/" + S.runId); } catch {}
  render(); window.scrollTo(0, 0);
  if (S.runCache[S.runId]) return;
  S.runCache[S.runId] = "loading";
  try { S.runCache[S.runId] = await gh(`carreras/${S.runId}.json`, { raw: true }); }
  catch (e) { S.runCache[S.runId] = e.status === 404 ? "missing" : "error"; }
  if (S.runId && S.tab === "carrera") render();
}
function closeRun() {
  S.runId = null;
  try { if (location.hash.startsWith("#carrera/")) history.pushState({}, "", location.pathname); } catch {}
  render(); window.scrollTo(0, 0);
}
window.addEventListener("popstate", () => { const m = location.hash.match(/^#carrera\/(\d+)/); if (m) { S.runId = m[1]; S.tab = "carrera"; } else S.runId = null; render(); });

function viewRun() {
  const id = S.runId, sum = runsList().find((r) => String(r.id) === id) || {};
  const det = typeof S.runCache[id] === "object" ? S.runCache[id] : null, state = S.runCache[id];
  const r = { ...sum, ...(det || {}) };
  const ai = det ? det.analisis || {} : (L().analisis_carreras || []).find((x) => String(x.id) === id) || {};
  const splits = det ? det.parciales || [] : (sum.parciales || []).map((p, i) => ({ n: i + 1, km: p.km, ritmo: p.ritmo, ritmo_s: paceSec(p.ritmo), fc: p.fc }));
  const durS = r.duracion_s || (r.duracion_min || 0) * 60;
  const d = r.inicio ? new Date(r.inicio) : null;
  const z2 = r.pct_z2 ?? r.pct_tiempo_z2, over = r.pct_sobre_z2 ?? r.pct_tiempo_sobre_z2;
  const full = splits.filter((p) => p.km >= 0.95 && p.ritmo_s);
  const fast = full.length ? Math.min(...full.map((p) => p.ritmo_s)) : null, slow = full.length ? Math.max(...full.map((p) => p.ritmo_s)) : null;
  const zones = det ? det.zonas || [] : [], zTot = zones.reduce((a, z) => a + z.s, 0);
  const cinta = r.cinta ?? (r.tipo === "treadmill_running" || /cinta|treadmill/i.test(r.nombre || ""));
  const runs = runsList(), idx = runs.findIndex((x) => String(x.id) === id);
  const prev = runs[idx + 1], next = runs[idx - 1];
  const note = state === "loading" ? `<div class="muted">Cargando el detalle…</div>` : state === "missing" ? `<div class="pending">El detalle completo (gráficas, recorrido y zonas) llega con Halo 2.11: ábrela una vez y aparecerá aquí.</div>` : state === "error" ? `<div class="pending">No se pudo cargar el detalle. Prueba a actualizar.</div>` : "";

  return `<div class="grid">
    <div class="c12 row between wrap" style="gap:10px">
      <button class="btn ghost" id="runBack">‹ Todas las carreras</button>
      <div class="row" style="gap:8px">${prev ? `<button class="btn ghost small" data-run="${prev.id}">‹ Anterior</button>` : ""}${next ? `<button class="btn ghost small" data-run="${next.id}">Siguiente ›</button>` : ""}</div>
    </div>
    <section class="card hero c12" style="--accent:${C.cyan}">
      <div class="row between wrap" style="gap:12px;align-items:flex-start">
        <div><div class="label">${d ? dayName(d, { weekday: "long", day: "numeric", month: "long" }) + " · " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : ""}</div>
          <h2 style="margin:4px 0 6px;font-size:26px">${esc(cleanName(r.nombre || "Carrera"))}</h2>
          <div class="faint">${[r.zapatillas && "👟 " + esc(r.zapatillas), r.dispositivo && "⌚️ " + esc(r.dispositivo), r.temperatura != null && "🌡️ " + fmt(r.temperatura) + " °C"].filter(Boolean).join(" · ")}</div></div>
        ${z2 != null ? `<div class="pill" style="color:${z2 >= 50 ? C.green : C.yellow};font-size:14px;padding:8px 12px">${z2} % en Z2${over ? ` · ${over} % por encima` : ""}</div>` : ""}
      </div>
      <div class="tiles runstats" style="margin-top:16px">
        ${tile("Distancia", fmt(r.km, 2), "km", C.cyan)}${tile("Tiempo", durStr(durS), "", C.text)}${tile("Ritmo medio", esc(r.ritmo_medio || r.ritmo_min_km || "—"), "/km", C.cyan, r.ritmo_max && !cinta ? `máx. ${esc(r.ritmo_max)}/km` : cinta ? "en cinta" : "")}
        ${tile("Pulso medio", fmt(r.fc_media), "ppm", ZC[(zoneOf(r.fc_media) || 1) - 1], r.fc_max ? `máx. ${fmt(r.fc_max)}` : "")}${tile("Desnivel", r.desnivel_m != null ? "+" + fmt(r.desnivel_m) : "—", r.desnivel_m != null ? "m" : "", C.yellow, r.desnivel_bajada_m != null ? `−${fmt(r.desnivel_bajada_m)} m` : "")}
        ${tile("Cadencia", fmt(r.cadencia), "ppm", C.purple, r.zancada_cm ? `zancada ${fmt(r.zancada_cm)} cm` : "")}${tile("Efecto aeróbico", fmt(r.efecto_aerobico, 1), "", C.green, r.efecto_anaerobico ? `anaeróbico ${fmt(r.efecto_anaerobico, 1)}` : "")}${tile("Calorías", fmt(r.kcal), "kcal", C.orange, r.carga || r.carga_garmin ? `carga ${fmt(r.carga || r.carga_garmin)}` : "")}
      </div>
      ${note ? `<div style="margin-top:12px">${note}</div>` : ""}
    </section>
    ${det && (det.recorrido || []).length > 1 ? card("c6", "Recorrido", C.orange, `<div id="runMap" class="runmap"></div><div class="faint" style="margin-top:8px">Pasa el dedo o el ratón por la gráfica para ver dónde ibas.</div>`) : ""}
    ${det && (det.muestras || {}).km?.length ? card(det.recorrido?.length > 1 ? "c6" : "c12", "Gráfica", C.cyan, `<div class="seg" style="margin-bottom:10px">${[["pace", "Ritmo y pulso"], ["alt", "Altitud"]].map(([k, l]) => `<button data-rv="${k}" class="${S.runView === k ? "on" : ""}">${l}</button>`).join("")}</div><div class="chart tall"><canvas id="chRun"></canvas></div><div id="runHover" class="faint" style="min-height:18px;margin-top:6px"></div>`) : ""}
    ${splits.length ? card(zones.length ? "c8" : "c12", "Parciales", C.cyan, `<div class="splits"><div class="sp head"><span>Km</span><span>Ritmo</span><span></span><span>Pulso</span><span>Desn.</span></div>
      ${splits.map((p) => { const w = p.ritmo_s && fast && slow ? Math.max(0.12, Math.min(1, slow === fast ? 1 : 0.35 + 0.65 * (slow - p.ritmo_s) / (slow - fast))) : 0.5; const z = zoneOf(p.fc);
        return `<div class="sp ${!cinta && p.ritmo_s === fast && full.length > 1 ? "best" : ""}" data-split="${p.n}"><span class="faint">${p.km < 0.95 ? fmt(p.km, 2) : p.n}</span><b class="num">${esc(p.ritmo)}</b><span class="spbar"><i style="width:${Math.round(w * 100)}%"></i></span><span style="color:${z ? ZC[z - 1] : C.dim}">${fmt(p.fc)}</span><span class="faint">${p.desnivel != null ? "+" + fmt(p.desnivel) : ""}</span></div>`; }).join("")}</div>
      ${cinta ? `<div class="faint" style="margin-top:8px">ⓘ En cinta el reloj estima el ritmo de cada parcial con la muñeca y no es fiable: el ritmo real es el medio (${esc(r.ritmo_medio || "—")}/km).</div>`
        : fast ? `<div class="faint" style="margin-top:8px">Km más rápido ${paceStr(fast)}/km · más lento ${paceStr(slow)}/km · diferencia ${fmt(slow - fast)} s</div>` : ""}`) : ""}
    ${zones.length ? card("c4", "Zonas de pulso", C.green, `${zones.slice().reverse().map((z) => `<div style="margin-bottom:10px"><div class="row between"><span><b style="color:${ZC[z.zona - 1]}">Z${z.zona}</b> <span class="faint">${z.desde ? "desde " + fmt(z.desde) + " ppm" : ""}</span></span><span class="num">${durStr(z.s)} <span class="faint">${zTot ? Math.round(100 * z.s / zTot) : 0} %</span></span></div>${bar(zTot ? z.s / zTot : 0, ZC[z.zona - 1])}</div>`).join("")}<div class="faint">Tu Z2 para rodajes: 142–156 ppm.</div>`) : ""}
    ${ai.claude || ai.iphone ? card("c12", "Análisis", C.purple, `${ai.claude ? `<div class="aiblock"><div class="label">Claude</div>${paras(ai.claude)}</div>` : ""}${ai.iphone ? `<div class="aiblock"><div class="label">Halo (en tu iPhone)</div>${paras(ai.iphone)}</div>` : ""}`) : ""}
  </div>`;
}

function loadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (S._leaflet) return S._leaflet;
  S._leaflet = new Promise((ok, ko) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    js.onload = () => ok(window.L); js.onerror = ko; document.head.appendChild(js);
  });
  return S._leaflet;
}

function afterRun() {
  $("#runBack").onclick = closeRun;
  document.querySelectorAll("[data-run]").forEach((b) => b.onclick = () => openRun(b.dataset.run));
  document.querySelectorAll("[data-rv]").forEach((b) => b.onclick = () => { S.runView = b.dataset.rv; const y = window.scrollY; render(); window.scrollTo(0, y); });
  const det = S.runCache[S.runId];
  if (typeof det !== "object" || !det) return;
  const track = (det.recorrido || []).filter((p) => p[0] != null);
  let marker = null;
  const mapEl = $("#runMap");
  if (mapEl && track.length > 1) {
    const svgFallback = () => {
      const lats = track.map((p) => p[0]), lons = track.map((p) => p[1]);
      const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
      const k = Math.cos(((a + b) / 2) * Math.PI / 180), W = (d - c) * k || 1e-6, H = b - a || 1e-6, sc = 300 / Math.max(W, H);
      const pts = track.map((p) => `${((p[1] - c) * k * sc + 10).toFixed(1)},${((b - p[0]) * sc + 10).toFixed(1)}`).join(" ");
      mapEl.innerHTML = `<svg viewBox="0 0 ${W * sc + 20} ${H * sc + 20}" style="width:100%;height:100%"><polyline points="${pts}" fill="none" stroke="${C.cyan}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
    };
    loadLeaflet().then((Lf) => {
      if (!document.body.contains(mapEl)) return;
      const map = Lf.map(mapEl, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
      Lf.tileLayer("https://{s}.basemaps.cartocdn.com/${C.tiles}/{z}/{x}/{y}{r}.png", { maxZoom: 19, attribution: "© OpenStreetMap · © CARTO" }).addTo(map);
      const line = Lf.polyline(track, { color: C.cyan, weight: 5, opacity: .95 }).addTo(map);
      Lf.circleMarker(track[0], { radius: 7, color: "#fff", weight: 2, fillColor: C.green, fillOpacity: 1 }).addTo(map).bindTooltip("Salida");
      Lf.circleMarker(track[track.length - 1], { radius: 7, color: "#fff", weight: 2, fillColor: C.red, fillOpacity: 1 }).addTo(map).bindTooltip("Llegada");
      marker = Lf.circleMarker(track[0], { radius: 8, color: "#fff", weight: 3, fillColor: C.orange, fillOpacity: 1, opacity: 0, fillOpacity: 0 }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [20, 20] });
      S._runMarker = marker;
    }).catch(svgFallback);
  }
  const m = det.muestras || {};
  if (!(m.km || []).length) return;
  const kmTot = m.km[m.km.length - 1] || det.km || 1;
  const hover = (i) => {
    const el = $("#runHover"); if (!el || i == null) return;
    el.innerHTML = `Km <b>${fmt(m.km[i], 2)}</b> · ${durStr(m.s[i])} · ritmo <b style="color:${C.cyan}">${paceStr(m.ritmo[i])}</b>/km · pulso <b style="color:${ZC[(zoneOf(m.fc[i]) || 1) - 1]}">${fmt(m.fc[i])}</b>${m.alt[i] != null ? ` · ${fmt(m.alt[i])} m` : ""}`;
    const mk = S._runMarker;
    if (mk && track.length) { const p = track[Math.min(track.length - 1, Math.round((m.km[i] / kmTot) * (track.length - 1)))]; mk.setLatLng(p); mk.setStyle({ opacity: 1, fillOpacity: 1 }); }
  };
  const labels = m.km.map((k) => fmt(k, 1));
  // Ritmo suavizado (media móvil) para que no salgan picos al parar
  const smooth = (arr, n = 4) => arr.map((_, i) => { const w = arr.slice(Math.max(0, i - n), i + n + 1).filter((v) => v != null && v < 900); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null; });
  const cfgCommon = { animation: false, interaction: { mode: "index", intersect: false }, onHover: (e, els) => { if (els.length) hover(els[0].index); },
    plugins: { legend: { display: S.runView === "pace" }, tooltip: { enabled: false } }, elements: { point: { radius: 0 } } };
  if (S.runView === "alt") {
    chart("chRun", { type: "line", data: { labels, datasets: [{ label: "Altitud", data: m.alt, borderColor: C.yellow, backgroundColor: "rgba(255,199,51,.15)", fill: true, tension: .3, borderWidth: 2 }] },
      options: { ...cfgCommon, scales: { x: { ticks: { maxTicksLimit: 8, callback: function (v) { return this.getLabelForValue(v) + " km"; } }, grid: { display: false } }, y: { ticks: { callback: (v) => v + " m" } } } } });
  } else {
    chart("chRun", { type: "line", data: { labels, datasets: [
      { label: "Ritmo", data: smooth(m.ritmo), borderColor: C.cyan, yAxisID: "y", tension: .3, borderWidth: 2.5 },
      { label: "Pulso", data: m.fc, borderColor: C.red, yAxisID: "y1", tension: .3, borderWidth: 1.8 }] },
      options: { ...cfgCommon, scales: { x: { ticks: { maxTicksLimit: 8, callback: function (v) { return this.getLabelForValue(v) + " km"; } }, grid: { display: false } },
        y: { reverse: true, ticks: { callback: (v) => paceStr(v) }, title: { display: true, text: "ritmo /km", color: C.cyan } },
        y1: { position: "right", grid: { display: false }, ticks: { color: C.red }, title: { display: true, text: "ppm", color: C.red } } } } });
  }
  hover(0);
  document.querySelectorAll("[data-split]").forEach((row) => row.onclick = () => {
    const n = Number(row.dataset.split), target = n - 0.5, i = m.km.reduce((best, k, j) => Math.abs(k - target) < Math.abs(m.km[best] - target) ? j : best, 0);
    document.querySelectorAll("[data-split]").forEach((x) => x.classList.toggle("sel", x === row)); hover(i);
  });
}

// ---------- Vistas ----------
// ---------- Lo nuevo de Halo 2.37–2.40 en la web ----------
// Resumen de hoy, «De un vistazo» con mini gráficas y vista ampliada, orden según la hora,
// edad física, recuperación explicada, «Para ti» y la carga de 7 días con su rango.
const SVGI = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const GI = {
  readiness: SVGI('<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/>'),
  sleep: SVGI('<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'),
  battery: SVGI('<rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M22 11v2M6 10.5v3M9.5 10.5v3M13 10.5v3"/>'),
  steps: SVGI('<path d="M8 3c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5zM16 9c2 0 3 2 3 5s-1 5-3 5-3-2-3-5 1-5 3-5zM6.5 16.5h3M14.5 21h3"/>'),
  kcal: SVGI('<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 1-3 3-3 6s1 4 3 4v8"/>'),
  protein: SVGI('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  hrv: SVGI('<path d="M2 12h4l2-5 4 10 2-5h8"/>'),
  week: SVGI('<circle cx="14" cy="4" r="2"/><path d="M6 20l4-6 3 2 1 5M10 14l1-5 4 2 3 1M11 9l-3 2-2 3"/>'),
  weight: SVGI('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 10a5 5 0 0 1 8 0M12 10l1.6-2.2"/>'),
  age: SVGI('<path d="M6 2h12M6 22h12M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10"/>'),
  spark: SVGI('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>'),
  thumb: SVGI('<path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/>'),
  load: SVGI('<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>'),
  rain: SVGI('<path d="M7 15a5 5 0 1 1 1-9.9A6 6 0 0 1 19 9a4 4 0 0 1-1 7.9H7"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>'),
  warn: SVGI('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
  bed: SVGI('<path d="M3 18V6M3 14h18v4M21 14v-3a3 3 0 0 0-3-3h-8v6"/><circle cx="7" cy="11" r="2"/>'),
  night: SVGI('<path d="M18 13.5A6.5 6.5 0 1 1 10.5 6a5 5 0 0 0 7.5 7.5z"/><path d="M4 20h16"/>'),
  heart: SVGI('<path d="M12 20s-8-4.5-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 10-8 10z"/>'),
  lungs: SVGI('<path d="M12 4v8M12 12c-2 0-3-1-4-3-2 1-4 5-4 9 0 2 2 2 4 1s4-3 4-7zM12 12c2 0 3-1 4-3 2 1 4 5 4 9 0 2-2 2-4 1s-4-3-4-7z"/>'),
  cal: SVGI('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  sun: SVGI('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  check: SVGI('<path d="M4 12l5 5L20 6"/>'),
  food: SVGI('<path d="M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4"/>'),
  gauge: SVGI('<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/>'),
  shoe: SVGI('<path d="M3 16l2-8 4 2 3-1 1 3 7 2a2 2 0 0 1 1 2v1H3z"/>'),
};
const plate = (icon, color, size = 26) => `<span class="plate" style="--c:${color};width:${size}px;height:${size}px">${icon}</span>`;
const sumOf = (xs, f = (x) => x) => xs.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const toMin = (s) => { if (!s) return null; const [h, m] = String(s).split(":").map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
const isTodayData = () => L().fecha === today();
const foodUnlogged = () => (L().dias_sin_registro_comida || []).includes(today());
const emptyState = (icon, title, msg, color = C.orange) => `<div class="estate">${plate(icon, color, 40)}<div><b>${esc(title)}</b><div class="faint">${esc(msg)}</div></div></div>`;
const secLabel = (title, right = "") => `<div class="seclabel"><span>${esc(title)}</span>${right ? `<span class="right">${right}</span>` : ""}</div>`;

/** Momento del día, como en la app: mañana, en el turno, tarde libre o cierre del día. */
function dayMoment(now = new Date()) {
  const map = shiftsMap(), t = map[today()], y = map[ymd(addDays(now, -1))];
  const m = now.getHours() * 60 + now.getMinutes();
  const span = (x) => x && !x.cleared && x.trabaja && toMin(x.inicio) != null && toMin(x.fin) != null ? [toMin(x.inicio), toMin(x.fin)] : null;
  const st = span(t), sy = span(y);
  if (sy && sy[1] < sy[0] && m < sy[1] + 20) return "atWork";                 // noche que empezó ayer
  if (st && st[1] < st[0]) return m >= st[0] ? "atWork" : m >= 12 * 60 ? "afterWork" : "morning";  // esta noche entras
  const bed = toMin((L().cama_esta_noche || {}).acostarse), bedMin = bed == null ? 24 * 60 : bed < 4 * 60 ? bed + 1440 : bed;
  if (m >= bedMin - 150 || m >= 21 * 60 || m < 4 * 60) return "evening";
  if (st) {
    if (m < st[0]) return st[0] >= 12 * 60 && m >= 11 * 60 ? "afterWork" : "morning";
    if (m < st[1] + 20) return "atWork";
    return "afterWork";
  }
  return m < 12 * 60 ? "morning" : "afterWork";
}

/** Carga de 7 días (el «Load Impact» de COROS): lo que llevas frente a tu rango (0,8–1,3 × tu fitness). */
function loadWeek() {
  const d = L(), ctl = (d.forma || {}).fitness_ctl;
  if (!(ctl > 1)) return null;
  const ld = (a) => a.carga_ajustada ?? a.carga_garmin ?? 0;
  const days = [...Array(7)].map((_, i) => {
    const ds = ymd(addDays(new Date(), i - 6)), acts = (d.actividades_28d || []).filter((a) => (a.inicio || "").slice(0, 10) === ds);
    const run = acts.filter((a) => /running|treadmill/.test(a.tipo || "")), str = acts.filter((a) => /strength/.test(a.tipo || ""));
    return { date: ds, run: sumOf(run, ld), strength: sumOf(str, ld), other: sumOf(acts.filter((a) => !run.includes(a) && !str.includes(a)), ld) };
  });
  days.forEach((x) => { x.total = x.run + x.strength + x.other; });
  const total = sumOf(days, (x) => x.total), base = ctl * 7, low = base * 0.8, high = base * 1.3, ratio = total / base;
  const room = Math.max(0, high - sumOf(days.slice(1), (x) => x.total));
  const [label, color, advice] = ratio < 0.8 ? ["Por debajo", C.cyan, "Llevas menos de lo habitual: hay margen para meter el rodaje o la sesión que toque."]
    : ratio < 1.3 ? ["En rango", C.green, "Carga bien medida: es la que hace progresar sin pasarse. Sigue el plan."]
    : ratio < 1.5 ? ["Alta", C.yellow, "Por encima de lo que estás acostumbrado. Mañana mejor suave o descanso."]
    : ["Muy alta", C.red, "Muy por encima de tu base: es cuando más fácil es lesionarse. Prioriza descanso y sueño."];
  return { days, total, base, low, high, ratio, room, label, color, advice,
    tomorrow: room < 15 ? "Mañana: descanso o algo muy suave." : `Mañana puedes sumar hasta ${fmt(room)} de carga (un rodaje Z2 de 40′ ronda 40–60).` };
}
function rangeBar(value, low, high, color) {
  const maxV = Math.max(high * 1.6, value * 1.08, 1), x = (v) => Math.max(0, Math.min(1, v / maxV)) * 100;
  return `<div class="rbar"><i class="track"></i><i class="ok" style="left:${x(low)}%;width:${Math.max(x(high) - x(low), 1)}%"></i>
    <i class="fill" style="width:${Math.max(x(value), 1)}%;--c:${color}"></i><i class="knob" style="left:${x(value)}%;--c:${color}"></i></div>`;
}
function loadCard(cls, full) {
  const w = loadWeek(); if (!w) return "";
  return card(cls, "Carga de 7 días", w.color, `<div class="row between" style="align-items:flex-end">
      <div><div class="label">Últimos 7 días</div><div class="num big" style="color:${w.color}" data-count="${Math.round(w.total)}" data-key="load">${fmt(w.total)}</div></div>
      <div style="text-align:right"><span class="pill" style="color:${w.color};background:color-mix(in srgb, ${w.color} 16%, transparent)">${esc(w.label.toUpperCase())}</span><div class="faint" style="margin-top:6px">Rango ${fmt(w.low)}–${fmt(w.high)}</div></div></div>
    ${rangeBar(w.total, w.low, w.high, w.color)}
    ${full ? `<div class="chart short" style="margin-top:10px"><canvas id="chLoad"></canvas></div>` : ""}
    <div style="margin-top:10px">${esc(w.advice)}</div>
    <div class="row" style="gap:8px;margin-top:8px;font-weight:600"><span style="color:${C.orange}">➜</span><span>${esc(w.tomorrow)}</span></div>
    ${full ? `<div class="faint" style="margin-top:8px">Carga de cada entreno según Garmin (en fuerza, minutos × tu esfuerzo ÷ 6). El rango sale de tu fitness: 0,8–1,3 veces lo que llevas de media.</div>` : ""}`,
    full ? "" : `<button class="linkbtn" data-go="carrera">Detalle ›</button>`, GI.load);
}
function afterLoadChart() {
  const w = loadWeek(); if (!w || !$("#chLoad")) return;
  const ds = (k, label, color) => ({ label, data: w.days.map((x) => +x[k].toFixed(1)), backgroundColor: color, borderRadius: 4, stack: "l" });
  chart("chLoad", { type: "bar", data: { labels: w.days.map((x) => parseYmd(x.date).toLocaleDateString("es-ES", { weekday: "narrow" })), datasets: [ds("run", "Carrera", C.cyan), ds("strength", "Fuerza", C.orange), ds("other", "Otros", C.green)].filter((x) => x.data.some((v) => v > 0)) },
    options: { plugins: { legend: { position: "bottom" } }, scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true } } } });
}

// --- Series diarias para las mini gráficas (latest.json + historial guardado en el navegador) ---
let _dailySrc = null, _dailyHist = null, _daily = {};
function daily() {
  if (_dailySrc === S.latest && _dailyHist === S.hist) return _daily;
  const out = {}; Object.entries(S.hist || {}).forEach(([d, v]) => { out[d] = { ...v }; });
  if (S.latest) Object.entries(digest(S.latest)).forEach(([d, v]) => { out[d] = { ...(out[d] || {}), ...v }; });
  _dailySrc = S.latest; _dailyHist = S.hist; _daily = out; return out;
}
const lastDays = (n) => [...Array(n)].map((_, i) => ymd(addDays(new Date(), i - n + 1)));
const series = (k, n = 7) => { const dd = daily(); return lastDays(n).map((d) => ({ x: d, v: (dd[d] || {})[k] ?? null })); };
function kmWeeks(n = 4) {
  const mon = addDays(new Date(), -((new Date().getDay() + 6) % 7));
  return [...Array(n)].map((_, i) => { const s = addDays(mon, -7 * (n - 1 - i)), e = addDays(s, 7);
    return { x: ymd(s), v: +sumOf(runsList().filter((r) => { const t = new Date(r.inicio); return t >= s && t < e; }), (r) => r.km).toFixed(1) }; });
}

/** Mini gráfica dibujada a mano (como la 2.39): línea con área o barras, y el punto de hoy. */
function spark(pts, color, { bars = false, goal = null } = {}) {
  const v = pts.map((p) => p.v == null || isNaN(p.v) ? null : Number(p.v)), ok = v.filter((x) => x != null);
  if (ok.length < 2) return `<div class="sparkw"></div>`;
  let lo = Math.min(...ok, ...(goal != null && !bars ? [goal] : [])), hi = Math.max(...ok, ...(goal != null ? [goal] : []));
  if (bars) lo = 0;
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const H = 36, n = v.length, y = (val) => 3 + (H - 6) * (1 - (val - lo) / (hi - lo));
  if (bars) {
    const w = 100 / n;
    return `<div class="sparkw"><svg class="spark" viewBox="0 0 100 ${H}" preserveAspectRatio="none">${v.map((val, i) => val == null ? "" :
      `<rect x="${(i * w + w * .18).toFixed(2)}" y="${y(val).toFixed(2)}" width="${(w * .64).toFixed(2)}" height="${Math.max(1.5, H - 3 - y(val)).toFixed(2)}" rx="1.5" fill="${color}" fill-opacity="${i === n - 1 ? 1 : .4}"/>`).join("")}
      ${goal != null ? `<line x1="0" x2="100" y1="${y(goal)}" y2="${y(goal)}" stroke="${color}" stroke-opacity=".6" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ""}</svg></div>`;
  }
  const xs = (i) => n === 1 ? 50 : i * 100 / (n - 1);
  const p = v.map((val, i) => val == null ? null : [xs(i), y(val)]).filter(Boolean);
  const line = p.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join("");
  const gid = "sg" + Math.random().toString(36).slice(2, 8), last = p[p.length - 1];
  return `<div class="sparkw"><svg class="spark" viewBox="0 0 100 ${H}" preserveAspectRatio="none"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".32"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${goal != null ? `<line x1="0" x2="100" y1="${y(goal)}" y2="${y(goal)}" stroke="${color}" stroke-opacity=".5" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ""}
    <path d="${line}L${last[0].toFixed(2)} ${H}L${p[0][0].toFixed(2)} ${H}Z" fill="url(#${gid})"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
    <i class="sdot" style="left:${last[0]}%;top:${(last[1] / H) * 100}%;--c:${color}"></i></div>`;
}

// --- «De un vistazo» ---
const GLANCE_PRIORITY = {
  morning: ["sleep", "readiness", "hrv", "battery", "weight", "age", "week", "steps", "kcal", "protein"],
  atWork: ["battery", "steps", "kcal", "protein", "readiness", "sleep", "hrv", "week", "weight", "age"],
  afterWork: ["readiness", "battery", "steps", "kcal", "protein", "week", "sleep", "hrv", "weight", "age"],
  evening: ["kcal", "protein", "steps", "battery", "sleep", "readiness", "week", "hrv", "weight", "age"],
};
const GLANCE_FIXED = ["readiness", "sleep", "battery", "steps", "kcal", "hrv", "protein", "week", "weight", "age"];
const glanceByMoment = () => store.get("halo.glance.byMoment") !== "0";
function glanceTiles() {
  const d = L(), h = isTodayData() ? d.hoy || {} : {}, n = (d.sueno_7_noches || []).slice(-1)[0] || {}, v = d.vfc || {};
  const f = foodToday(), g = goals(), unl = foodUnlogged(), stepGoal = h.objetivo_pasos || (d.objetivos || {}).pasos || GOALS.steps;
  const tw = d.tendencia_peso || {}, lastW = (d.peso || []).slice(-1)[0], goalKg = d.objetivo_peso_kg || (d.objetivos || {}).peso_kg;
  const wk = kmWeeks(4), lvl = ES.level[h.recuperacion_nivel];
  const kin = series("kin"); if (!unl) kin[6].v = f.kcal; const prot = series("prot"); if (!unl) prot[6].v = f.protein;
  const T = {
    readiness: { title: "Recuperación", icon: GI.readiness, color: readinessColor(h.recuperacion), value: h.recuperacion, sub: lvl || "—", extra: h.recuperacion != null ? `<div class="scale"><i class="knob" style="left:${h.recuperacion}%"></i></div>` : spark(series("recup", 14), C.yellow), hist: "recup" },
    sleep: { title: "Sueño", icon: GI.sleep, color: C.purple, text: n.horas ? hm(n.horas) : "—", sub: n.puntuacion ? `nota ${n.puntuacion}${n.siesta_min ? ` · siesta ${n.siesta_min}′` : ""}` : "", pts: series("sueno"), goal: (d.objetivos || {}).sueno_h || GOALS.sleep, tab: "sueno", hist: "sueno" },
    battery: { title: "Body Battery", icon: GI.battery, color: C.cyan, value: h.body_battery, sub: h.body_battery_al_despertar ? `${h.body_battery_al_despertar} al despertar` : "", pts: series("bb", 14), hist: "bb" },
    steps: { title: "Pasos", icon: GI.steps, color: C.orange, value: h.pasos, sub: `de ${fmt(stepGoal)}`, pts: series("pasos"), bars: true, goal: stepGoal, hist: "pasos" },
    kcal: { title: "Kcal restantes", icon: GI.kcal, color: unl ? C.dim : g.kcal - f.kcal >= 0 ? C.green : C.yellow, value: unl ? null : Math.abs(g.kcal - f.kcal), pre: !unl && g.kcal - f.kcal < 0 ? "+" : "", sub: unl ? "hoy sin llevar la cuenta" : g.kcal - f.kcal >= 0 ? `de ${fmt(g.kcal)} kcal` : "te has pasado", pts: kin, bars: true, goal: g.kcal, tab: "dieta", hist: "kin" },
    protein: { title: "Proteína", icon: GI.protein, color: C.cyan, value: unl ? null : Math.round(f.protein), unit: "g", sub: `de ${fmt(g.protein)} g`, pts: prot, bars: true, goal: g.protein, tab: "dieta", hist: "prot" },
    hrv: { title: "VFC", icon: GI.hrv, color: v.estado === "BALANCED" ? C.green : v.estado ? C.yellow : C.green, value: v.anoche_ms, unit: "ms", sub: ES.hrv[v.estado] || "", pts: series("vfc"), tab: "sueno", hist: "vfc" },
    week: { title: "Km semana", icon: GI.week, color: C.cyan, value: wk[3].v, dec: 1, unit: "km", sub: `${runsList().filter((r) => new Date(r.inicio) >= parseYmd(wk[3].x)).length} carreras`, pts: wk, bars: true, tab: "carrera", hist: "km" },
    weight: { title: "Peso", icon: GI.weight, color: C.orange, value: tw.tendencia_kg ?? (lastW || {}).kg, dec: 1, unit: "kg", sub: tw.kg_semana != null ? `${tw.kg_semana > 0 ? "+" : ""}${fmt(tw.kg_semana, 1)} kg/sem${goalKg ? ` · meta ${goalKg}` : ""}` : goalKg ? `meta ${goalKg} kg` : "", pts: (d.peso || []).slice(-8).map((p) => ({ x: p.fecha, v: p.kg })), goal: null, hist: "peso" },
    age: { title: "Edad física", icon: GI.age, color: C.green, value: h.edad_fisica ?? (d.hoy || {}).edad_fisica, dec: 0, unit: "años", sub: (d.hoy || {}).edad_fisica_alcanzable ? `alcanzable ${fmt(d.hoy.edad_fisica_alcanzable, 1)}` : "" },
  };
  const order = glanceByMoment() ? GLANCE_PRIORITY[dayMoment()] : GLANCE_FIXED;
  return order.map((k) => ({ key: k, ...T[k] })).filter((t) => t.key !== "age" || t.value != null);
}
function glanceTile(t) {
  const val = t.text != null ? `<span class="num gv">${esc(t.text)}</span>`
    : `<span class="num gv">${t.pre || ""}<span data-count="${t.value ?? ""}" data-dec="${t.dec || 0}" data-key="g-${t.key}">${fmt(t.value, t.dec || 0)}</span></span>${t.unit && t.value != null ? `<span class="unit">${esc(t.unit)}</span>` : ""}`;
  return `<button class="gtile" data-glance="${t.key}" style="--accent:${t.color}" title="Toca para ver la gráfica grande">
    <div class="gh">${plate(t.icon, t.color, 24)}<span>${esc(t.title)}</span></div>
    <div class="gval" style="color:${t.color}">${val}</div><div class="faint gsub">${esc(t.sub || "")}</div>
    ${t.extra || (t.pts ? spark(t.pts, t.color, { bars: t.bars, goal: t.goal }) : `<div class="sparkw"></div>`)}</button>`;
}
function glanceSection() {
  const tiles = glanceTiles(), byM = glanceByMoment();
  const mName = { morning: "la mañana", atWork: "el turno", afterWork: "la tarde", evening: "la noche" }[dayMoment()];
  return `<div class="c12">${secLabel("De un vistazo", `<button class="linkbtn" id="glOrder" title="Cambiar el orden">${byM ? `Ordenado para ${mName} ⇄` : "Orden fijo ⇄"}</button>`)}
    <div class="glance">${tiles.map(glanceTile).join("")}</div></div>`;
}

/** Vista ampliada de un mosaico: su gráfica grande con la media y tu meta, y atajos. */
function openGlance(key) {
  if (key === "age") return openFitnessAge();
  if (key === "readiness") return openReadiness();
  const t = glanceTiles().find((x) => x.key === key) || {};
  if (!S.hist) loadHistory(false, true);
  const pts = t.key === "week" ? kmWeeks(4) : t.key === "weight" ? (L().peso || []).slice(-12).map((p) => ({ x: p.fecha, v: p.kg }))
    : (() => { const s = series(t.hist, 30); const first = s.findIndex((p) => p.v != null); return s.slice(Math.max(0, Math.min(first, 23))); })();
  const vals = pts.map((p) => p.v).filter((x) => x != null), mean = avg(t.key === "kcal" || t.key === "protein" ? vals.slice(0, -1) : vals);
  const unit = t.unit || (t.key === "sleep" ? "h" : t.key === "kcal" ? "kcal" : "");
  const dec = t.key === "sleep" || t.key === "weight" || t.key === "week" ? 1 : 0;
  const acts = [];
  if (t.key === "kcal" || t.key === "protein") acts.push(`<button class="btn green small" data-gact="dieta">Apuntar comida</button>`);
  if (t.key === "weight") acts.push(`<button class="btn small" data-gact="pesada">Nueva pesada</button>`);
  if (t.tab) acts.push(`<button class="btn ghost small" data-gact="tab:${t.tab}">Abrir ${esc({ sueno: "Sueño", dieta: "Dieta", carrera: "Carrera" }[t.tab] || t.tab)}</button>`);
  acts.push(`<button class="btn ghost small" data-gact="hist:${t.hist || ""}">Ver en Tendencias</button>`);
  const note = { sleep: "Tu meta son 8 h. La siesta no cuenta aquí: sale aparte en Sueño.", battery: "Es la energía que te queda. Por debajo de 25 conviene bajar la intensidad; por encima de 60 puedes apretar.",
    hrv: L().vfc && L().vfc.rango_bajo ? `Tu rango normal: ${L().vfc.rango_bajo}–${L().vfc.rango_alto} ms. Si la media de 7 días cae por debajo, prioriza dormir y rodajes suaves.` : "",
    steps: "La línea discontinua es tu objetivo diario.", kcal: "Kcal comidas cada día (solo los días que llevas la cuenta). La línea es tu objetivo.", protein: "Gramos de proteína cada día. La línea es tu objetivo de 110 g.",
    week: "Kilómetros corriendo por semana (de lunes a domingo).", weight: "Tus últimas pesadas. Las de referencia son las del miércoles en ayunas." }[t.key] || "";
  const m = sheet(`<div class="row between"><div class="row" style="gap:10px">${plate(t.icon, t.color, 34)}<h2>${esc(t.title)}</h2></div><button class="ic" data-close>✕</button></div>
    <div class="tiles" style="margin:16px 0 12px">${tile("Ahora", t.text ? esc(t.text) : `${t.pre || ""}${fmt(t.value, t.dec || 0)}`, t.text ? "" : unit, t.color, t.sub)}
      ${tile(t.key === "week" ? "Media 4 semanas" : t.key === "weight" ? "Media" : "Media", t.key === "sleep" ? hm(mean) : fmt(mean, dec), t.key === "sleep" ? "" : unit, C.text)}
      ${t.goal != null ? tile("Meta", t.key === "sleep" ? hm(t.goal) : fmt(t.goal), t.key === "sleep" ? "" : unit, C.text) : ""}</div>
    <div class="chart" style="height:240px"><canvas id="glChart"></canvas></div>
    ${note ? `<div class="faint" style="margin-top:10px">${esc(note)}</div>` : ""}
    <div class="row wrap" style="gap:8px;margin-top:14px">${acts.join("")}</div>`, (mm, close) => {
    mm.querySelectorAll("[data-gact]").forEach((b) => b.onclick = () => {
      const a = b.dataset.gact; close();
      if (a === "pesada") return openWeight();
      if (a === "dieta") { S.tab = "dieta"; } else if (a.startsWith("tab:")) { S.tab = a.slice(4); }
      else if (a.startsWith("hist:")) { S.tab = "historia"; const k = a.slice(5); if (k && HMET[k]) { S.histMetrics = [k]; store.set("halo.histMetrics", k); } }
      store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 });
    });
  }, "wide");
  const el = m.querySelector("#glChart"); if (!el || !window.Chart) return;
  const labels = pts.map((p) => t.key === "week" ? "Sem. " + parseYmd(p.x).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : parseYmd(p.x).toLocaleDateString("es-ES", { day: "numeric", month: "short" }));
  const line = (val, label, color) => ({ type: "line", label, data: pts.map(() => val), borderColor: color, borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0, fill: false });
  const main = t.bars
    ? { type: "bar", label: t.title, data: pts.map((p) => p.v), backgroundColor: pts.map((p, i) => i === pts.length - 1 ? t.color : t.color + "66"), borderRadius: 6 }
    : { type: "line", label: t.title, data: pts.map((p) => p.v), borderColor: t.color, backgroundColor: t.color + "33", fill: true, tension: .35, pointRadius: 3, spanGaps: true };
  const c = new Chart(el, { data: { labels, datasets: [main, ...(mean != null ? [line(mean, "Media", C.dim)] : []), ...(t.goal != null ? [line(t.goal, "Meta", C.green)] : [])] },
    options: { plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (x) => `${x.dataset.label}: ${t.key === "sleep" ? hm(x.raw) : fmt(x.raw, dec)}` } } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: !!t.bars, ticks: { callback: (x) => t.key === "sleep" ? x + " h" : fmt(x) } } } } });
  new MutationObserver((_, o) => { if (!m.isConnected) { c.destroy(); o.disconnect(); } }).observe(document.body, { childList: true });
}

// --- Recuperación explicada ---
const FEEDBACK = { BOOSTED_BY_NAPPING: "La siesta te ha ayudado a recuperar.", GOOD_SLEEP_HISTORY: "Buen historial de sueño.", POOR_SLEEP_HISTORY: "Arrastras poco sueño estos días.", GOOD_SLEEP_LAST_NIGHT: "Buen sueño anoche.", POOR_SLEEP_LAST_NIGHT: "Anoche dormiste poco o mal.", HIGH_TRAINING_LOAD: "Carga de entrenamiento alta.", RECOVERING_FROM_TRAINING: "Aún recuperando del último entreno.", WELL_RECOVERED: "Bien recuperado.", LOW_HRV: "VFC baja.", HRV_BALANCED: "VFC equilibrada." };
const FWORD = { VERY_GOOD: "Muy bien", EXCELLENT: "Muy bien", GOOD: "Bien", MODERATE: "Regular", FAIR: "Regular", POOR: "Flojo", VERY_POOR: "Muy flojo" };
const FICON = (t) => /sueño de anoche/i.test(t) ? GI.sleep : /sueño/i.test(t) ? GI.bed : /recuperación/i.test(t) ? GI.readiness : /vfc/i.test(t) ? GI.hrv : /carga/i.test(t) ? GI.load : /estrés/i.test(t) ? GI.heart : GI.check;
function factorsHtml(fs) {
  return `<div class="factors">${fs.map((f) => { const p = f.pct ?? 0, c = p >= 70 ? C.green : p >= 40 ? C.yellow : C.red;
    return `<div class="factor"><div class="row" style="gap:8px"><span style="color:${c};width:18px;height:18px;display:inline-flex">${FICON(f.factor || "")}</span><b class="grow" style="flex:1">${esc(f.factor)}</b><span class="fw" style="color:${c}">${esc(FWORD[(f.feedback || "").toUpperCase()] || `${Math.round(p)} %`)}</span></div>
      <div class="fbar" style="--c:${c}"><i style="width:${Math.max(3, Math.min(100, p))}%"></i></div></div>`; }).join("")}</div>`;
}
function readinessCard(cls) {
  const d = L(), h = d.hoy || {}, rc = readinessColor(h.recuperacion), fs = h.recuperacion_factores || [];
  const fb = FEEDBACK[(h.recuperacion_feedback || "").toUpperCase()];
  return `<section class="card hero ${cls}" style="--accent:${rc}"><h3>${plate(GI.readiness, rc)}Recuperación explicada${!isTodayData() ? `<span class="right pending">${staleTag(d.fecha)}</span>` : ""}</h3>
    <div class="row wrap" style="gap:22px;align-items:center">
      <div class="stack" style="align-items:center;gap:6px">${gauge(h.recuperacion, 100, rc, "r", ES.level[h.recuperacion_nivel] || "")}${fb ? `<div class="faint" style="max-width:170px;text-align:center">${esc(fb)}</div>` : ""}</div>
      <div style="flex:1;min-width:260px">${fs.length ? factorsHtml(fs) : `<div class="muted">Garmin aún no ha mandado el detalle de hoy.</div>`}
        <div class="row wrap minis" style="margin-top:14px">
          <span>${plate(GI.heart, C.red, 22)} FC reposo <b>${fmt(h.fc_reposo)}</b> ppm</span>
          <span>${plate(GI.gauge, h.estres_medio > 40 ? C.orange : C.green, 22)} Estrés <b>${fmt(h.estres_medio)}</b></span>
          <span>${plate(GI.kcal, C.orange, 22)} Gastado <b>${fmt(h.kcal_gastadas)}</b> kcal</span></div></div>
    </div></section>`;
}
function openReadiness() {
  const h = L().hoy || {}, rc = readinessColor(h.recuperacion);
  if (!S.hist) loadHistory(false, true);
  const pts = series("recup", 30).filter((p, i, a) => i >= a.findIndex((q) => q.v != null));
  const m = sheet(`<div class="row between"><div class="row" style="gap:10px">${plate(GI.readiness, rc, 34)}<h2>Recuperación</h2></div><button class="ic" data-close>✕</button></div>
    <div class="row" style="gap:16px;margin:14px 0"><div class="num big" style="color:${rc}">${fmt(h.recuperacion)}</div><div><b>${esc(ES.level[h.recuperacion_nivel] || "")}</b><div class="faint">${esc(FEEDBACK[(h.recuperacion_feedback || "").toUpperCase()] || "")}</div></div></div>
    ${factorsHtml(h.recuperacion_factores || [])}
    ${pts.filter((p) => p.v != null).length >= 2 ? `<div class="chart short" style="margin-top:14px"><canvas id="rdChart"></canvas></div>` : ""}
    <div class="faint" style="margin-top:10px">Cada barra es cómo está hoy ese factor según Garmin. Lo que más pesa suele ser el sueño de anoche y la VFC.</div>`, null, "wide");
  const el = m.querySelector("#rdChart"); if (!el || !window.Chart) return;
  const c = new Chart(el, { type: "line", data: { labels: pts.map((p) => parseYmd(p.x).toLocaleDateString("es-ES", { day: "numeric", month: "short" })), datasets: [{ data: pts.map((p) => p.v), borderColor: rc, backgroundColor: rc + "33", fill: true, tension: .35, spanGaps: true, pointRadius: 3 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { min: 0, max: 100 } } } });
  new MutationObserver((_, o) => { if (!m.isConnected) { c.destroy(); o.disconnect(); } }).observe(document.body, { childList: true });
}

// --- Edad física ---
function openFitnessAge() {
  const d = L(), h = d.hoy || {}, age = h.edad_fisica, best = h.edad_fisica_alcanzable;
  const tw = d.tendencia_peso || {}, kg = tw.tendencia_kg ?? ((d.peso || []).slice(-1)[0] || {}).kg, goalKg = d.objetivo_peso_kg || (d.objetivos || {}).peso_kg;
  const row = (icon, color, title, value, unit, hint) => `<div class="item">${plate(icon, color, 30)}<div class="grow"><div class="row between"><b>${esc(title)}</b><span><span class="num" style="font-size:18px;color:${color}">${value}</span> <span class="unit">${esc(unit)}</span></span></div><div class="faint">${esc(hint)}</div></div></div>`;
  sheet(`<div class="row between"><div class="row" style="gap:10px">${plate(GI.age, C.green, 34)}<h2>Edad física</h2></div><button class="ic" data-close>✕</button></div>
    ${age == null ? emptyState(GI.age, "Garmin aún no da tu edad física", "Necesita tu VO2 máx: sale tras unas cuantas carreras con el Fénix al aire libre.", C.green) : `
    <div class="row wrap" style="gap:26px;margin:16px 0 6px;align-items:flex-end">
      <div><div class="label">Tu edad física</div><div class="num big" style="color:${C.green}">${fmt(age, age % 1 ? 1 : 0)}<span class="unit">años</span></div></div>
      ${h.edad_real ? `<div><div class="label">Tu edad</div><div class="num mid">${fmt(h.edad_real)}<span class="unit">años</span></div></div>` : ""}
      ${best != null && best < age - 0.1 ? `<div><div class="label">Alcanzable</div><div class="num mid" style="color:${C.cyan}">${fmt(best, 1)}<span class="unit">años</span></div></div>` : ""}</div>
    ${(h.edad_fisica_historial || []).length >= 2 ? `<div class="chart short" style="margin:8px 0"><canvas id="ageChart"></canvas></div>` : ""}
    <div class="faint">La calcula Garmin con tu VO2 máx, tu FC en reposo, tu peso y los minutos intensos de cada semana. Es una tendencia, no un diagnóstico.</div>
    ${secLabel("Qué la mueve")}
    <div class="list">${(h.edad_fisica_factores || []).length ? h.edad_fisica_factores.map((x) => {
      const dec = /bmi|bodyFat|vigorousDaysAvg/.test(x.clave) ? 1 : 0, ok = x.en_objetivo !== false, c = ok ? C.green : C.yellow;
      const icon = { vigorousDaysAvg: GI.cal, vigorousMinutesAvg: GI.load, rhr: GI.heart, bmi: GI.weight, bodyFat: GI.weight }[x.clave] || GI.check;
      const unit = x.unidad || "";
      let hint = x.objetivo == null ? (ok ? "Bien." : "") : ok ? `En tu objetivo (${fmt(x.objetivo, dec)}). Mantenlo.` : `Objetivo ${fmt(x.objetivo, dec)} ${unit}.`;
      if (!ok && x.clave === "bmi" && x.valor > 0 && kg) hint = `Objetivo ${fmt(x.objetivo, 1)}: unos ${fmt(kg * x.objetivo / x.valor, 1)} kg. Cada kilo que bajas te acerca a la edad alcanzable.`;
      else if (!ok && /vigorous/.test(x.clave)) hint += " La calidad del jueves y los últimos km de los rodajes en Z3 suman aquí.";
      else if (!ok && x.clave === "rhr") hint += " Baja con rodajes en Z2 constantes y buen sueño.";
      return row(icon, c, x.factor, x.valor == null ? "—" : fmt(x.valor, dec), unit, hint); }).join("") : `
      ${row(GI.heart, C.red, "FC en reposo", fmt(h.fc_reposo), "ppm", "Baja con rodajes en Z2 constantes y buen sueño.")}
      ${row(GI.lungs, C.purple, "VO2 máx", fmt(d.vo2max, 1), "", "Sube con la calidad del jueves y con más kilómetros suaves.")}
      ${row(GI.weight, kg && goalKg && kg <= goalKg ? C.green : C.yellow, "Peso (tendencia)", fmt(kg, 1), "kg", goalKg ? `Objetivo ${goalKg} kg: cada kilo que bajas te acerca a la edad alcanzable.` : "")}
      <div class="faint" style="padding:8px 0">El detalle de Garmin (minutos intensos, IMC…) llegará cuando actualices Halo a la 2.41.</div>`}
    </div>`}`, (m) => {
    const el = m.querySelector("#ageChart"); if (!el || !window.Chart) return;
    const hh = h.edad_fisica_historial;
    const c = new Chart(el, { type: "line", data: { labels: hh.map((p) => parseYmd(p.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "short" })), datasets: [{ data: hh.map((p) => p.edad), borderColor: C.green, backgroundColor: C.green + "33", fill: true, tension: .35, pointRadius: 2 }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => fmt(v, 1) } } } } });
    new MutationObserver((_, o) => { if (!m.isConnected) { c.destroy(); o.disconnect(); } }).observe(document.body, { childList: true });
  }, "wide");
}

// --- Resumen de hoy ---
function summaryCard(cls) {
  const d = L(), h = isTodayData() ? d.hoy || {} : {}, n = (d.sueno_7_noches || []).slice(-1)[0] || {}, mo = dayMoment();
  const c = isTodayData() ? d.consejo_hoy || {} : {}, col = h.recuperacion != null ? readinessColor(h.recuperacion) : C.orange;
  const f = foodToday(), g = goals(), unl = foodUnlogged(), w = loadWeek(), v = d.vfc || {};
  const stepGoal = h.objetivo_pasos || GOALS.steps;
  const sleep = n.horas && n.noche === today() ? `has dormido ${hm(n.horas)}${n.puntuacion ? ` (nota ${n.puntuacion})` : ""}` : null;
  const ready = h.recuperacion != null ? `recuperación ${h.recuperacion}, ${(ES.level[h.recuperacion_nivel] || "").toLowerCase()}` : null;
  const food = unl ? null : (() => { const k = g.kcal - f.kcal, p = g.protein - f.protein; return k < 0 ? `te has pasado ${fmt(-k)} kcal` : `te quedan ${fmt(k)} kcal` + (p > 5 ? ` y ${fmt(p)} g de proteína` : " y la proteína ya está"); })();
  const steps = h.pasos ? `${fmt(h.pasos)} pasos de ${fmt(stepGoal)}` : null;
  const parts = [];
  if (mo === "morning") { const a = [sleep, ready].filter(Boolean).join(", "); if (a) parts.push(cap(a) + "."); if (w) parts.push(`Carga de 7 días ${w.label.toLowerCase()}.`); }
  else if (mo === "evening") { if (food) parts.push(cap(food) + "."); if (steps) parts.push(cap(steps) + "."); const bed = (d.cama_esta_noche || {}).acostarse; if (bed) parts.push(`A la cama a las ${bed}.`); }
  else { const a = [steps, ready].filter(Boolean).join(" · "); if (a) parts.push(cap(a) + "."); if (food) parts.push(cap(food) + "."); }
  const headline = c.titular || ({ morning: "Para empezar el día", atWork: "Mientras trabajas", afterWork: "Tu tarde", evening: "Cierre del día" }[mo]);
  const chips = [];
  if (n.horas) { const sc = n.puntuacion || 0; chips.push(["sueno", GI.sleep, `Sueño ${hm(n.horas)}`, !n.puntuacion ? C.purple : sc >= 80 ? C.green : sc >= 60 ? C.yellow : C.red]); }
  if (h.recuperacion != null) chips.push(["@readiness", GI.readiness, `Recup. ${h.recuperacion}`, readinessColor(h.recuperacion)]);
  if (w) chips.push(["carrera", GI.load, `Carga ${w.label.toLowerCase()}`, w.color]);
  if (!unl) { const left = g.kcal - f.kcal; chips.push(["dieta", GI.kcal, left >= 0 ? `Quedan ${fmt(left)} kcal` : `+${fmt(-left)} kcal`, left >= 0 ? C.green : C.yellow]); }
  if (v.estado) chips.push(["sueno", GI.hrv, `VFC ${(ES.hrv[v.estado] || "").toLowerCase()}`, v.estado === "BALANCED" ? C.green : C.yellow]);
  const pts = c.puntos || [], open = store.get("halo.fold.consejo") === "1";
  return `<section class="card summary ${cls}" style="--accent:${col}"><h3>${plate(GI.spark, col)}Resumen de hoy<span class="right faint">${generated() ? generated().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : ""}</span></h3>
    <div class="headline">${esc(headline)}</div>
    <p class="sum">${esc(parts.join(" ") || "Abre Halo en el iPhone para traer tus datos de Garmin.")}</p>
    <div class="schips">${chips.map(([go, ic, l, cc]) => `<button class="schip" style="--c:${cc}" data-schip="${go}">${ic}<span>${esc(l)}</span></button>`).join("")}</div>
    ${pts.length ? `<button class="linkbtn fold" id="sumFold" style="color:${col}">${open ? "Ocultar consejos" : `Ver consejos (${pts.length})`} <span style="display:inline-block;transform:rotate(${open ? 180 : 0}deg)">⌄</span></button>
      ${open ? `<div class="stack tips" style="margin-top:8px">${pts.map((p) => `<div class="row" style="align-items:baseline;gap:10px"><i class="bul" style="background:${col}"></i><span>${esc(p)}</span></div>`).join("")}</div>` : ""}` : ""}
  </section>`;
}

// --- Para ti ---
function forYouTips() {
  const d = L(), out = [], map = shiftsMap(), tmr = ymd(addDays(new Date(), 1)), t1 = map[tmr];
  const gw = garminWeek().filter((x) => !x.removed);
  const planT = gw.filter((x) => x.fecha === tmr), planToday = gw.filter((x) => x.fecha === today());
  const doneToday = (d.actividades_28d || []).some((a) => (a.inicio || "").slice(0, 10) === today() && /running|treadmill/.test(a.tipo || ""));
  if (t1 && !t1.cleared && t1.trabaja && toMin(t1.fin) < toMin(t1.inicio) && planT.length)
    out.push([GI.night, C.purple, `Mañana tienes turno de noche y toca «${cleanName(planT[0].nombre)}». Hazlo por la mañana, antes de la siesta, o adelántalo a hoy si estás fresco.`]);
  const th = d.tiempo_hoy || {}, tm = d.tiempo_manana || {};
  if (th.fecha === today() && th.lluvia_pct >= 60 && planToday.some((x) => x.carrera) && !doneToday) out.push([GI.rain, C.blue, `Se espera lluvia hoy (${th.lluvia_pct} %) y tienes rodaje. Muévelo en Plan o hazlo en cinta.`]);
  else if (tm.fecha === tmr && tm.lluvia_pct >= 60 && planT.some((x) => x.carrera)) out.push([GI.rain, C.blue, `Se espera lluvia mañana (${tm.lluvia_pct} %) y tienes rodaje. Muévelo al día de antes o después en Plan, o hazlo en cinta.`]);
  const last3 = (d.sueno_7_noches || []).slice(-3).filter((n) => n.horas > 0);
  if (last3.length === 3) { const a = sumOf(last3, (n) => n.horas) / 3; if (a < 6.5) out.push([GI.bed, C.purple, `Llevas 3 noches cortas (media ${hm(a)}). Hoy, pantalla fuera 30′ antes y a la cama a las ${(d.cama_esta_noche || {}).acostarse || "23:00"}. Si toca calidad, que sea rodaje suave.`]); }
  const w = loadWeek(); if (w && w.ratio >= 1.3) out.push([GI.warn, w.color, `Tu carga de 7 días está ${w.label.toLowerCase()} (${Math.round(w.ratio * 100)} % de lo habitual). Mañana, descanso o algo muy suave.`]);
  if (new Date().getHours() >= 17 && !foodUnlogged()) { const left = goals().protein - foodToday().protein; if (left >= 30) out.push([GI.protein, C.cyan, `Te faltan ${fmt(left)} g de proteína. Una cena con pollo, atún o huevos a la plancha y un yogur proteico te lo cierran.`]); }
  return out.slice(0, 3);
}
function forYouCard(cls, tips) {
  return card(cls, "Para ti", C.cyan, `<div class="stack" style="gap:12px">${tips.map(([ic, c, t]) => `<div class="row" style="align-items:flex-start;gap:10px">${plate(ic, c, 28)}<div style="padding-top:3px">${esc(t)}</div></div>`).join("")}</div>`, "", GI.thumb);
}

function viewHoy() {
  const d = L(), h = d.hoy || {};
  const f = foodToday(), g = goals();
  const map = shiftsMap(), t0 = map[today()], t1 = map[ymd(addDays(new Date(), 1))];
  const sem = d.semana || {};
  const habits = habitList(), restToday = isRest(today());
  const gw = garminWeek();
  const shiftLine = (t, label) => t && !t.cleared ? `<div class="row"><span class="chip" style="background:${shiftColor(t.abrev, typeIndex(t.abrev))}">${esc(t.abrev)}</span><div><div class="label">${label}</div><b>${t.trabaja ? esc(`${t.inicio || ""}–${t.fin || ""}`) : esc(t.turno)}</b>${t.pending || t.editing ? ' <span class="pending">· pendiente</span>' : ""}</div></div>` : `<div class="row"><span class="chip" style="background:#3a4560;color:#fff">–</span><div><div class="label">${label}</div><b class="muted">Sin turno</b></div></div>`;
  const plan = (date) => { const l = gw.filter((x) => x.fecha === date && !x.removed);
    return l.length ? l.map((x) => `<div class="row"><span class="icon">${x.carrera ? "🏃" : "🏋️"}</span><div><b>${esc(x.nombre)}</b>${x.pending ? ' <span class="pending">· pendiente</span>' : ""}</div></div>`).join("")
      : `<div class="row"><span class="icon">${isRest(date) ? "😴" : "·"}</span><span class="muted">${isRest(date) ? "Descanso" : "Nada programado en Garmin"}</span></div>`; };
  const tray = d.trayecto && d.trayecto.minutos ? `<div class="row"><span class="icon">${d.trayecto.modo === "andando" ? "🚶" : "🚗"}</span><div><div class="label">Trayecto al trabajo</div><b>${fmt(d.trayecto.minutos)} min ${d.trayecto.modo === "andando" ? "andando" : "en coche"}</b></div></div>` : "";
  const tips = forYouTips();
  const wx = d.tiempo_manana && d.tiempo_manana.fecha === ymd(addDays(new Date(), 1)) ? d.tiempo_manana : null;

  return `<div class="grid">
    ${summaryCard(tips.length ? "c7" : "c12")}
    ${tips.length ? forYouCard("c5", tips) : ""}
    <div class="c12 quick">
      <button class="qa" data-go="dieta"><span class="e">🍽️</span><span>Apuntar comida</span></button>
      <button class="qa" id="qaWeight"><span class="e">⚖️</span><span>Pesarme</span></button>
      <button class="qa ${restToday ? "on" : ""}" data-rest="${today()}"><span class="e">😴</span><span>${restToday ? "Hoy descanso ✓" : "Hoy descanso"}</span></button>
      <button class="qa" data-go="plan"><span class="e">📅</span><span>Planificar semana</span></button>
    </div>
    ${glanceSection()}
    ${readinessCard("c8")}
    ${loadCard("c4", false) || card("c4", "Forma física", C.cyan, `<div class="muted">Aún sin datos de forma.</div>`)}

    ${card("c4", "Hoy", C.orange, `<div class="stack">${shiftLine(t0, "Turno")}${plan(today())}</div>`, `<button class="linkbtn" data-go="plan">Cambiar ›</button>`, GI.cal)}
    ${card("c4", "Mañana · " + dayName(addDays(new Date(), 1), { weekday: "long", day: "numeric" }), C.yellow, `<div class="stack">${shiftLine(t1, "Turno")}${plan(ymd(addDays(new Date(), 1)))}${t1 && t1.trabaja ? tray : ""}
      ${wx ? `<div class="row"><span class="icon">${wx.lluvia_pct >= 50 ? "🌧️" : "🌤️"}</span><div><div class="label">${esc((d.tiempo_hoy || {}).lugar || "Tiempo")}</div><b>${esc(wx.cielo || "")} · ${fmt(wx.min)}–${fmt(wx.max)}°</b>${wx.lluvia_pct ? ` <span class="faint">· lluvia ${wx.lluvia_pct} %</span>` : ""}</div></div>` : ""}</div>`, "", GI.sun)}
    ${card("c4", "Comida de hoy", C.green, `<div class="row" style="gap:16px">${ring(f.kcal / g.kcal, C.green, 96, 11, `<span class="num" style="font-size:15px">${fmt(Math.max(0, g.kcal - f.kcal))}</span>`)}
      <div style="flex:1"><div class="num mid"><span data-count="${Math.round(f.kcal)}" data-key="food-kcal">${fmt(f.kcal)}</span><span class="unit">/ ${fmt(g.kcal)} kcal</span></div><div class="label">${fmt(Math.max(0, g.kcal - f.kcal))} kcal te quedan</div>
      <div style="margin-top:10px" class="label">Proteína ${fmt(f.protein)} / ${fmt(g.protein)} g</div>${bar(f.protein / g.protein, C.cyan)}</div></div>
      ${f.pend.length ? `<div class="pending" style="margin-top:10px">${f.pend.length} apuntado${f.pend.length > 1 ? "s" : ""} en la web, pendiente de que abras Halo</div>` : ""}
      <button class="btn green small" style="margin-top:12px" data-go="dieta">Apuntar comida</button>`, "", GI.food)}

    ${card(suggestionCard() ? "c4" : "c6", "Hábitos de hoy", C.green, `<div class="list">${habits.map((x) => `<button class="item check ${x.on ? "on" : ""}" ${x.auto ? "disabled" : `data-htog="${esc(x.id)}"`}>
      <span class="box">${x.on ? "✓" : ""}</span><span class="icon">${x.emoji}</span><div class="grow t" style="text-align:left">${esc(x.titulo)}</div>${x.auto ? '<span class="faint">automático</span>' : ""}</button>`).join("")}</div>
      <div class="faint" style="margin-top:8px">${habits.filter((x) => x.on).length} de ${habits.length} · toca para marcar o desmarcar${habits.some((x) => x.pending) ? ' · <span class="pending">pendiente de Halo</span>' : ""}</div>`, `<span class="pill" style="color:${C.green}">${Math.round(100 * habits.filter((x) => x.on).length / Math.max(1, habits.length))}%</span>`, GI.check)}

    ${suggestionCard()}

    ${card(suggestionCard() ? "c4" : "c6", "Tu semana", C.orange, `<div class="stack">
      ${(sem.lo_mejor || []).map((x) => `<div class="row"><span style="color:${C.green}">●</span>${esc(cap(x))}</div>`).join("")}
      ${(sem.para_mejorar || []).length ? `<div class="label" style="margin-top:4px">SIGUIENTE PASO</div>` : ""}
      ${(sem.para_mejorar || []).slice(0, 3).map((x) => `<div class="row"><span style="color:${C.yellow}">→</span>${esc(cap(x))}</div>`).join("")}</div>`, "", GI.spark)}
  </div>`;
}

function afterHoy() {
  afterSuggestion();
  document.querySelectorAll("[data-glance]").forEach((b) => b.onclick = () => openGlance(b.dataset.glance));
  document.querySelectorAll("[data-schip]").forEach((b) => b.onclick = () => {
    const go = b.dataset.schip;
    if (go === "@readiness") return openReadiness();
    S.tab = go; store.set("halo.tab", go); render(); window.scrollTo({ top: 0 });
  });
  const fo = $("#sumFold"); if (fo) fo.onclick = () => { store.set("halo.fold.consejo", store.get("halo.fold.consejo") === "1" ? null : "1"); render(); };
  const go = $("#glOrder"); if (go) go.onclick = () => { store.set("halo.glance.byMoment", glanceByMoment() ? "0" : null); render(); toast(glanceByMoment() ? "Los mosaicos se ordenan según el momento del día" : "Orden fijo"); };
  // Las mini gráficas de recuperación y Body Battery tiran del historial (se guarda en el navegador).
  if (!S.hist && !S.histLoading) loadHistory(false, true);
}

function viewSueno() {
  const nights = L().sueno_7_noches || [], n = nights.slice(-1)[0] || {}, v = L().vfc || {};
  const avg = (k) => nights.length ? nights.reduce((a, x) => a + (x[k] || 0), 0) / nights.length : null;
  const tot = (n.profundo_min || 0) + (n.rem_min || 0) + (n.ligero_min || 0) + (n.despierto_min || 0) || 1;
  const phase = (label, m, color) => `<div><div class="row between"><span class="label">${label}</span><b>${minsToH(m)}</b></div>${bar(m / tot, color)}</div>`;
  return `<div class="grid">
    ${card("c5 hero", "Última noche · " + (n.noche ? dayName(parseYmd(n.noche), { weekday: "long", day: "numeric" }) : ""), C.purple, `
      <div class="row wrap" style="gap:20px">${gauge(n.puntuacion, 100, C.purple, "s", ES.quality[n.calidad] || "")}
      <div class="stack" style="flex:1;min-width:190px"><div class="num big">${hm(n.horas)}</div>
        <div class="muted">${esc(n.inicio || "")} → ${esc(n.fin || "")}</div>
        ${n.siesta_min ? `<div style="color:${C.yellow};font-weight:700">☀︎ Siesta ${minsToH(n.siesta_min)} · total ${hm((n.horas || 0) + n.siesta_min / 60)}</div>` : ""}
        <div class="row" style="gap:16px"><div><div class="label">VFC</div><b>${fmt(n.vfc_ms)} ms</b></div><div><div class="label">FC reposo</div><b>${fmt(n.fc_reposo)}</b></div></div></div></div>
      <div class="stack" style="margin-top:16px">${phase("Profundo", n.profundo_min, "#5b6bff")}${phase("REM", n.rem_min, C.purple)}${phase("Ligero", n.ligero_min, "#7fb2ff")}${phase("Despierto", n.despierto_min, C.orange)}</div>`)}
    ${card("c7", "7 noches", C.purple, `<div class="chart tall"><canvas id="chSleep"></canvas></div>`, `media ${hm(avg("horas"))} · nota ${fmt(avg("puntuacion"))}`)}
    ${card("c6", "VFC (variabilidad cardiaca)", C.green, `<div class="row" style="gap:18px"><div><div class="num big" style="color:${v.estado === "BALANCED" ? C.green : C.red}">${fmt(v.anoche_ms)}<span class="unit">ms</span></div><div class="label">anoche · media 7 días ${fmt(v.media_7d_ms)} ms</div></div>
      <div style="flex:1"><div class="label">Tu rango normal: ${fmt(v.rango_bajo)}–${fmt(v.rango_alto)} ms</div>
      <div style="position:relative;height:14px;margin-top:8px;border-radius:99px;background:linear-gradient(90deg,${C.red}55,${C.green}55 30%,${C.green}55 70%,${C.yellow}55)">
      ${v.anoche_ms && v.rango_bajo ? `<div style="position:absolute;top:-3px;width:4px;height:20px;border-radius:3px;background:${C.text};left:${Math.max(0, Math.min(100, ((v.anoche_ms - (v.rango_bajo - 25)) / ((v.rango_alto + 15) - (v.rango_bajo - 25))) * 100))}%"></div>` : ""}</div>
      <div class="faint" style="margin-top:8px">${esc(ES.hrv[v.estado] || "")}: ${v.estado === "BALANCED" ? "tu sistema nervioso está recuperado." : "prioriza dormir bien y entrenos suaves hasta que vuelva a tu rango."}</div></div></div>`)}
    ${bedtimeCard()}
    ${card("c6", "Horarios", C.blue, `<div class="list">${nights.slice().reverse().map((x) => `<div class="item"><div class="grow"><div class="t">${dayName(parseYmd(x.noche), { weekday: "short", day: "numeric" })}</div><div class="faint">${esc(x.inicio)} → ${esc(x.fin)}${x.siesta_min ? ` · siesta ${x.siesta_min}′` : ""}</div></div><b>${hm(x.horas)}</b><span class="pill" style="color:${x.puntuacion >= 80 ? C.green : x.puntuacion >= 60 ? C.yellow : C.red}">${fmt(x.puntuacion)}</span></div>`).join("")}</div>`)}
  </div>`;
}
function afterSueno() {
  afterBedtime();
  const nights = L().sueno_7_noches || [];
  const ds = (k, label, color) => ({ label, data: nights.map((x) => (x[k] || 0) / 60), backgroundColor: color, borderRadius: 4, stack: "s" });
  chart("chSleep", { type: "bar", data: { labels: nights.map((x) => parseYmd(x.noche).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" })),
    datasets: [ds("profundo_min", "Profundo", "#5b6bff"), ds("rem_min", "REM", C.purple), ds("ligero_min", "Ligero", "#7fb2ff"), ds("despierto_min", "Despierto", C.orange), ds("siesta_min", "Siesta", C.yellow)] },
    options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => v + " h" } } },
      plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${hm(c.raw)}` } } } } });
}

function runsList() { return (L().actividades_28d || []).filter((a) => /running|treadmill/.test(a.tipo || "")); }
function viewCarrera() {
  if (S.comparing) return viewCompare();
  if (S.runId) return viewRun();
  const runs = runsList(), shoes = (L().zapatillas || []).filter((z) => z.activa), pred = L().predicciones || {};
  const km = runs.reduce((a, r) => a + (r.km || 0), 0);
  const z2 = runs.filter((r) => r.fc_media >= 138 && r.fc_media <= 158).length;
  return `<div class="grid">
    ${card("c4 hero", "Últimas 4 semanas", C.cyan, `<div class="num big">${fmt(km, 1)}<span class="unit">km</span></div><div class="label">${runs.length} carreras · ${z2} en zona 2</div>
      <div class="tiles" style="margin-top:14px">${tile("VO2 máx", fmt(L().vo2max, 1), "", C.purple)}${tile("Ritmo medio", paceStr(runs.length ? runs.reduce((a, r) => a + (paceSec(r.ritmo_min_km) || 0), 0) / runs.length : null), "/km", C.cyan)}</div>`)}
    ${card("c8", "Km por semana", C.cyan, `<div class="chart"><canvas id="chKm"></canvas></div>`, "", GI.week)}
    ${loadCard("c7", true)}
    ${(() => { const forma = L().forma || {}; return card("c5", "Forma y fatiga", C.cyan, `<div class="tiles">
      ${tile("Fitness (CTL)", fmt(forma.fitness_ctl, 1), "", C.cyan)}
      ${tile("Fatiga (ATL)", fmt(forma.fatiga_atl, 1), "", C.orange)}
      ${tile("Forma (TSB)", (forma.forma_tsb > 0 ? "+" : "") + fmt(forma.forma_tsb, 1), "", forma.forma_tsb >= -10 ? C.green : C.yellow)}
      ${tile("VO2 máx", fmt(L().vo2max, 1), "", C.purple)}</div>
      <div class="faint" style="margin-top:10px">Forma entre −10 y +5: entrenas bien sin acumular fatiga. Por debajo de −20, la fatiga manda: toca soltar.</div>`, "", GI.gauge); })()}
    ${paceCard()}
    ${card("c5", "Próximos rodajes", C.orange, (() => { const up = garminWeek().filter((x) => x.carrera && !x.removed && x.fecha >= today()).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 4);
      return `${up.length ? `<div class="list">${up.map((x) => `<div class="item"><span class="icon">🏃</span><div class="grow"><div class="t">${esc(x.nombre)}</div><div class="faint">${shortDay(x.fecha)}${x.pending ? ' · <span class="pending">pendiente</span>' : ""}</div></div></div>`).join("")}</div>` : `<div class="muted">No tienes rodajes programados esta semana.</div>`}
      <button class="btn" style="margin-top:12px;width:100%" data-go="plan">Cambiar en el plan de la semana</button>
      <div class="faint" style="margin-top:10px">Para rutas desde casa, usa Halo en el iPhone (Carrera → Rutas).</div>`; })())}
    ${card("c7", "Carreras", C.cyan, (S.selectMode ? `<div class="pending" style="margin-bottom:8px">Elige dos carreras para compararlas (${S.compare.length}/2)</div>` : "") + (runs.length ? `<div class="list">${runs.map((r) => {
      const d = new Date(r.inicio), inZ2 = r.fc_media >= 138 && r.fc_media <= 158;
      return `<button class="item runrow ${S.compare.includes(String(r.id)) ? "sel" : ""}" data-run="${r.id}"><span class="icon">🏃</span><div class="grow" style="text-align:left"><div class="t">${esc(cleanName(r.nombre))}</div><div class="faint">${dayName(d, { weekday: "short", day: "numeric", month: "short" })} · ${fmt(r.duracion_min)}′ · TE ${fmt(r.efecto_aerobico, 1)}</div></div>
        <div style="text-align:right"><div class="num" style="font-size:18px">${fmt(r.km, 2)} km</div><div class="faint">${esc(r.ritmo_min_km)} /km · <span style="color:${inZ2 ? C.green : C.yellow}">${fmt(r.fc_media)} ppm</span></div>${r.rendimiento_pct ? `<span class="pill perf" style="color:${r.rendimiento_pct >= 100 ? C.green : r.rendimiento_pct >= 95 ? C.yellow : C.orange}" title="Rendimiento: tu ritmo con este pulso frente a tus 6 semanas anteriores">Rend. ${r.rendimiento_pct} %</span>` : ""}</div><span class="chev">›</span></button>`;
    }).join("")}</div>` : emptyState(GI.week, "Sin carreras en las últimas 4 semanas", "Cuando corras con el Fénix, aparecerán aquí con su ritmo, pulso y rendimiento.", C.cyan)), runs.length > 1 ? `<button class="linkbtn" id="cmpMode">${S.selectMode ? "Cancelar" : "Comparar dos ⇄"}</button>` : "")}
    <div class="c5 stack" style="gap:16px">
      ${card("", "Eficiencia aeróbica", C.green, `<div class="chart short"><canvas id="chEff"></canvas></div><div class="faint">Ritmo de los kilómetros corriendo (sin calentar ni enfriar andando, sin cinta) llevado a 150 ppm. Más arriba = más rápido con el mismo pulso.</div>`)}
      ${card("", "Zapatillas", C.orange, shoes.length ? shoes.map((z) => `<div style="margin-bottom:12px"><div class="row between"><b>${esc(z.nombre)}</b><span class="muted">${fmt(z.km, 1)} / ${fmt(z.max_km)} km</span></div>${bar(z.km / (z.max_km || 700), z.km / (z.max_km || 700) > .85 ? C.red : C.orange)}</div>`).join("") : `<div class="muted">Sin zapatillas activas.</div>`)}
      ${card("", "Predicciones de carrera", C.purple, `<div class="tiles">${Object.entries(pred).map(([k, v]) => tile(k, esc(v), "", C.purple)).join("")}</div>`)}
      ${(() => { const u = L().umbral; if (!u || !u.ritmo_min_km) return ""; const zc = [C.dim, C.green, C.yellow, C.orange, C.red];
        return card("", "Umbral y zonas de ritmo", C.orange, `<div class="tiles">${tile("Ritmo umbral", esc(u.ritmo_min_km), "/km", C.orange)}${tile("Pulso umbral", fmt(u.pulso), " ppm", C.red)}</div>
          <div class="list" style="margin-top:8px">${(u.zonas_ritmo || []).map((z, i) => { const [a, b] = z.split(": "); return `<div class="item"><span class="zdot" style="background:${zc[i] || C.dim}"></span><div class="grow t">${esc(a)}</div><b class="num">${esc(b || "")}</b></div>`; }).join("")}</div>
          <div class="faint" style="margin-top:6px">${u.medido_por_reloj ? "Medido por tu Fénix." : "Estimado con tu predicción de 10K (el reloj aún no lo ha medido)."} La calidad del jueves va en Z4.</div>`, "", GI.load); })()}
    </div>
  </div>`;
}
function afterCarrera() {
  if (S.comparing) return afterCompare();
  if (S.runId) return afterRun();
  afterPace(); afterLoadChart();
  document.querySelectorAll("[data-run]").forEach((b) => b.onclick = () => {
    if (!S.selectMode) return openRun(b.dataset.run);
    const id = b.dataset.run;
    S.compare = S.compare.includes(id) ? S.compare.filter((x) => x !== id) : [...S.compare, id].slice(-2);
    if (S.compare.length === 2) { S.selectMode = false; openCompare(); } else render();
  });
  const cm = $("#cmpMode"); if (cm) cm.onclick = () => { S.selectMode = !S.selectMode; S.compare = []; render(); };
  const runs = runsList().slice().reverse();
  const weeks = {};
  runs.forEach((r) => { const d = new Date(r.inicio), m = addDays(d, -((d.getDay() + 6) % 7)); const k = ymd(m); weeks[k] = (weeks[k] || 0) + r.km; });
  const keys = [0, 1, 2, 3].map((i) => ymd(addDays(new Date(), -((new Date().getDay() + 6) % 7) - 7 * (3 - i))));
  chart("chKm", { type: "bar", data: { labels: keys.map((k) => "Sem. " + parseYmd(k).toLocaleDateString("es-ES", { day: "numeric", month: "short" })), datasets: [{ data: keys.map((k) => +(weeks[k] || 0).toFixed(1)), backgroundColor: keys.map((k, i) => i === 3 ? C.cyan : "rgba(54,214,240,.35)"), borderRadius: 8 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => v + " km" } } } } });
  // Solo los kilómetros corriendo de verdad (sin calentar/enfriar andando) y sin cinta: si no, la media se hunde.
  const effOf = (r) => {
    if (/treadmill|cinta/i.test((r.tipo || "") + " " + (r.nombre || ""))) return null;
    const km = (r.parciales || []).filter((p) => p.km >= 0.9 && p.fc >= 120 && p.fc <= 175).map((p) => ({ s: paceSec(p.ritmo), fc: p.fc })).filter((p) => p.s && p.s < 540);
    if (km.length >= 2) return km.reduce((a, p) => a + p.s * p.fc / 150, 0) / km.length;
    return r.fc_media >= 128 && r.fc_media <= 168 && r.km >= 3 ? paceSec(r.ritmo_min_km) * r.fc_media / 150 : null;
  };
  const eff = runs.map((r) => ({ x: new Date(r.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" }), y: effOf(r) })).filter((e) => e.y);
  chart("chEff", { type: "line", data: { labels: eff.map((e) => e.x), datasets: [{ data: eff.map((e) => e.y), borderColor: C.green, backgroundColor: C.green, tension: .35, pointRadius: 4 }] },
    options: { plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => paceStr(c.raw) + " /km a 150 ppm" } } }, scales: { y: { reverse: true, ticks: { callback: (v) => paceStr(v) } }, x: { grid: { display: false } } } } });
}

function viewFuerza() {
  const acts = (L().actividades_28d || []).filter((a) => /strength/.test(a.tipo || ""));
  const prog = L().progresion_pesos || [];
  const muscles = {};
  acts.forEach((a) => (a.musculos || []).forEach((m) => { if (!muscles[m] || muscles[m] < a.inicio) muscles[m] = a.inicio; }));
  const groups = ["Pecho", "Espalda", "Hombro", "Bíceps", "Tríceps", "Pierna", "Core"];
  return `<div class="grid">
    ${card("c12", "Recuperación muscular", C.orange, `<div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))">${groups.map((g) => {
      const last = muscles[g], days = last ? Math.round((parseYmd(today()) - parseYmd(ymd(new Date(last)))) / 864e5) : null;   // días de calendario: lo de ayer es «Ayer» aunque no hayan pasado 24 h
      const color = days == null ? C.dim : days < 2 ? C.yellow : C.green;
      return `<button class="tilebtn" data-muscle="${esc(g)}">${tile(g, days == null ? "—" : days === 0 ? "Hoy" : days === 1 ? "Ayer" : `Hace ${days} d`, "", color, "programar ›")}</button>`;
    }).join("")}</div><div class="faint" style="margin-top:10px">Verde = listo (48 h o más). Amarillo = entrenado hace menos de 2 días. Toca un grupo para programar una sesión.</div>`)}
    ${card("c7", "Sesiones (4 semanas)", C.orange, acts.length ? `<div class="list">${acts.map((a) => `<div class="item"><span class="icon">🏋️</span><div class="grow"><div class="t">${esc(cleanName(a.nombre))}</div><div class="faint">${dayName(new Date(a.inicio), { weekday: "short", day: "numeric", month: "short" })} · ${fmt(a.duracion_min)}′ · FC ${fmt(a.fc_media)}${a.esfuerzo_percibido_1a10 ? ` · esfuerzo ${a.esfuerzo_percibido_1a10}/10` : ""}</div>${a.nota_de_angel ? `<div class="faint" style="font-style:italic">«${esc(a.nota_de_angel)}»</div>` : ""}</div><span class="pill">carga ${fmt(a.carga_ajustada)}</span></div>`).join("")}</div>` : emptyState(GI.load, "Sin sesiones de fuerza recientes", "Empieza la sesión en el modo gimnasio de Halo y saldrá aquí con su carga.", C.orange))}
    ${card("c5", "Apuntar peso del gimnasio", C.green, acts.length ? `<div class="stack">
      <label class="label">Sesión</label><select id="gymAct">${acts.map((a) => `<option value="${a.id}">${esc(cleanName(a.nombre))} · ${new Date(a.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</option>`).join("")}</select>
      <label class="label">Ejercicio</label><input type="text" id="gymEx" placeholder="p. ej. Press banca" list="exList"><datalist id="exList">${[...new Set(prog.map((p) => p.ejercicio))].map((e) => `<option value="${esc(e)}">`).join("")}</datalist>
      <label class="label">Peso (kg)</label><input type="number" id="gymKg" step="0.5" min="0" placeholder="20">
      <button class="btn green" id="gymSave">Guardar en Halo</button></div>` : `<div class="muted">Cuando tengas sesiones de fuerza podrás apuntar aquí los pesos.</div>`)}
    ${prog.length ? card("c12", "Progresión de pesos", C.green, `<div class="chart"><canvas id="chProg"></canvas></div>`) : ""}
  </div>`;
}
function afterFuerza() {
  document.querySelectorAll("[data-muscle]").forEach((b) => b.onclick = () => { const m = b.dataset.muscle; openLibrary(ymd(addDays(new Date(), 1)), "gym", m === "Hombro" ? "Hombro" : m); });
  const prog = L().progresion_pesos || [];
  if (prog.length) {
    const byEx = {}; prog.forEach((p) => { (byEx[p.ejercicio] = byEx[p.ejercicio] || []).push(p); });
    const colors = [C.orange, C.cyan, C.green, C.purple, C.yellow, C.red];
    const labels = [...new Set(prog.map((p) => p.fecha))].sort();
    chart("chProg", { type: "line", data: { labels, datasets: Object.entries(byEx).slice(0, 6).map(([ex, arr], i) => ({ label: ex, data: labels.map((l) => (arr.find((a) => a.fecha === l) || {}).kg ?? null), borderColor: colors[i], backgroundColor: colors[i], spanGaps: true, tension: .3 })) },
      options: { scales: { y: { ticks: { callback: (v) => v + " kg" } } } } });
  }
  const btn = $("#gymSave");
  if (btn) btn.onclick = async () => {
    const ex = $("#gymEx").value.trim(), kg = parseFloat($("#gymKg").value), act = Number($("#gymAct").value);
    if (!ex || !(kg > 0)) return toast("Escribe el ejercicio y el peso");
    btn.disabled = true;
    try {
      await send((o) => { (o.pesos_gym = o.pesos_gym || []).push({ id: uid("gym"), actividad_id: act, ejercicio: ex, kg, origen: "web", creado: new Date().toISOString() }); }, `peso ${ex} ${kg} kg`);
      toast(`Guardado: ${ex} ${fmt(kg, 1)} kg. Llegará a Halo al abrirla.`); $("#gymEx").value = ""; $("#gymKg").value = "";
    } catch { toast("No se pudo guardar. Prueba otra vez."); }
    btn.disabled = false;
  };
}

function viewDieta() {
  const f = foodToday(), g = goals(), d = L();
  const q = S.foodQuery.trim().toLowerCase();
  const cat = CAT.filter((c) => !q || c.name.toLowerCase().includes(q));
  const left = g.kcal - f.kcal;
  const tr = trend(d.peso || []);
  // Gasto del día completo: lo de hoy hasta ahora o tu media de la última semana, lo que sea mayor.
  const past = (d.gasto_7d || []).filter((x) => x.fecha !== today() && x.kcal > 0);
  const burn = Math.max(d.fecha === today() ? (d.hoy || {}).kcal_gastadas || 0 : 0, past.length ? Math.round(past.reduce((a, x) => a + x.kcal, 0) / past.length) : 0) || null;
  const macro = (label, v, goal, color) => `<div><div class="row between"><span class="label">${label}</span><span><b>${fmt(v)}</b><span class="faint"> / ${fmt(goal)} g</span></span></div>${bar(v / goal, color)}</div>`;
  const entries = mealsToday();
  S._meals = entries;
  return `<div class="grid">
    ${card("c4 hero", "Hoy", C.green, `<div class="row" style="gap:18px">${ring(f.kcal / g.kcal, C.green, 116, 13, `<div style="text-align:center"><div class="num" style="font-size:22px">${fmt(f.kcal)}</div><div class="faint">/ ${fmt(g.kcal)}</div></div>`)}
      <div><div class="label">Te quedan</div><div class="num big" style="color:${left >= 0 ? C.green : C.red}">${fmt(Math.abs(left))}<span class="unit">kcal${left < 0 ? " de más" : ""}</span></div>
      ${burn ? `<div class="label" style="margin-top:6px">Balance estimado del día: <b style="color:${f.kcal - burn < 0 ? C.green : C.yellow}">${f.kcal - burn > 0 ? "+" : ""}${fmt(f.kcal - burn)} kcal</b></div>` : ""}</div></div>
      <div class="stack" style="margin-top:16px">${macro("Proteína", f.protein, g.protein, C.cyan)}${macro("Hidratos", f.carbs, g.carbs, C.orange)}${macro("Grasa", f.fat, g.fat, C.yellow)}</div>
      <button class="btn ghost" style="width:100%;margin-top:14px" id="closeDay">Cerrar el día y ver previsión</button>`)}

    ${card("c8", "Apuntar comida", C.orange, `<div class="row" style="gap:10px;margin-bottom:12px"><input type="search" id="foodQ" placeholder="Buscar en tu despensa…" value="${esc(S.foodQuery)}"><button class="btn ghost" id="customFood" style="white-space:nowrap">+ Otra cosa</button></div>
      <div class="foodgrid">${cat.map((c) => `<button class="food" data-food="${esc(c.id)}"><div class="e">${c.emoji}</div><div class="n">${esc(c.name)}</div><div class="m">${esc(c.unit)} · ${fmt(c.kcal)} kcal · ${fmt(c.protein, 1)} g</div></button>`).join("") || `<div class="empty">Nada con «${esc(S.foodQuery)}». Usa «+ Otra cosa».</div>`}</div>`)}

    ${card("c6", "Apuntado hoy", C.green, entries.length ? `<div class="list">${entries.map((e, i) => `<div class="item meal ${e.deleted ? "gone" : ""}"><span class="faint" style="width:42px">${esc(e.hora || "")}</span>
        <button class="grow t linkish" ${e.deleted || (!e.id && e.src === "app") ? "disabled" : `data-meal="${i}"`} title="Editar">${esc(e.nombre)}</button>
        ${e.deleted ? `<span class="pending">se borrará</span><button class="ic" data-undofix="${esc(e.fixId)}" title="Deshacer">↶</button>` : `${e.src === "web" || e.edited ? `<span class="pending">${e.edited ? "cambiada" : "pendiente"}</span>` : ""}<b class="num">${fmt(e.kcal)}</b><span class="faint" style="width:40px;text-align:right">${fmt(e.proteina_g)} g</span>
        ${e.id || e.src === "web" ? `<button class="ic" data-mdel="${i}" title="Borrar">✕</button>` : ""}`}</div>`).join("")}</div>
      <div class="faint" style="margin-top:10px">Toca una comida para cambiarla. «Pendiente» = guardado aquí; llega a Halo y a Apple Salud al abrir la app.</div>` : emptyState(GI.food, "Aún no hay nada apuntado hoy", "Elige un alimento de arriba o usa «+ Otra cosa».", C.green))}
    ${pantryCard()}
    ${card("c6", "Cierra el día", C.cyan, projection(f, burn, tr, g))}
    ${card("c6", "Comido vs gastado (7 días)", C.orange, `<div class="chart"><canvas id="chFood"></canvas></div>`)}
    ${card("c12", "Peso", C.cyan, `<div class="row wrap between" style="margin-bottom:8px"><div class="row" style="gap:22px">
        <div><div class="label">Última pesada</div><div class="num mid">${fmt((d.peso || []).slice(-1)[0]?.kg, 1)}<span class="unit">kg</span></div></div>
        <div><div class="label">Tendencia</div><div class="num mid" style="color:${C.cyan}">${tr ? fmt(tr.current, 1) : "—"}<span class="unit">kg</span></div></div>
        <div><div class="label">Objetivo</div><div class="num mid" style="color:${C.green}">${fmt(d.objetivo_peso_kg || GOALS.weight)}<span class="unit">kg</span></div></div></div>
        <button class="btn" id="wSave">Pesarme</button></div>
      <div class="chart"><canvas id="chWeight"></canvas></div><div class="faint">La pesada se guarda en Garmin cuando Halo la recoge (versión 2.4 o posterior).</div>`)}

  </div>`;
}
function projection(f, burn, tr, g) {
  if (!burn || !tr) return `<div class="muted">Faltan datos de gasto o de peso.</div>`;
  const left = Math.max(0, Math.round((g.kcal - f.kcal) / 50) * 50);
  const extra = S.extra ?? left, total = f.kcal + extra, bal = total - burn, w = S.weeks;
  const a = tr.current + bal * w * 7 / 7700, b = tr.current + (total - burn * 0.85) * w * 7 / 7700;
  return `<div class="label">Lo que te queda por comer hoy</div>
    <div class="row between"><div class="num big">${fmt(extra)}<span class="unit">kcal</span></div><div style="text-align:right"><div class="label">Total del día</div><div class="num mid">${fmt(total)}<span class="unit">/ ${fmt(g.kcal)}</span></div></div></div>
    <input type="range" id="projR" min="0" max="2000" step="50" value="${extra}" style="width:100%;margin:12px 0 4px">
    <div class="row between faint"><span>nada más</span><button class="linkbtn" id="projReset">lo justo para tu objetivo (${fmt(left)})</button><span>2.000</span></div>
    <div class="row wrap between" style="margin-top:14px;gap:12px"><div><div class="label">Balance (gasto estimado ${fmt(burn)})</div><div class="num mid" style="color:${bal < -1000 ? C.yellow : bal < 0 ? C.green : C.red}">${bal > 0 ? "+" : ""}${fmt(bal)}<span class="unit">kcal</span></div></div>
      <div><div class="seg">${[2, 4, 8, 12].map((x) => `<button data-weeks="${x}" class="${x === w ? "on" : ""}">${x} sem</button>`).join("")}</div>
      <div class="num mid" style="color:${C.cyan};margin-top:6px;text-align:right">${fmt(Math.min(a, b), 1)}–${fmt(Math.max(a, b), 1)}<span class="unit">kg</span></div></div></div>
    <div style="margin-top:10px;color:${bal < -1000 ? C.yellow : bal < -250 ? C.green : C.dim}">${bal < -1000 ? "Déficit muy grande: cuesta mantenerlo y puede comerte músculo. Lo ideal, 300–600 kcal." : bal < -250 ? "Buen ritmo y sostenible. Mantén la proteína alta." : bal < 0 ? "Déficit pequeño: bajarás despacio." : "Así estarías por encima de lo que gastas."}</div>
    <div class="faint" style="margin-top:8px">Si todos los días fueran así. 7.700 kcal ≈ 1 kg; horquilla por si Garmin cuenta de más el gasto.</div>`;
}
function afterDieta() {
  const d = L(), food = d.comida_7d || [], burn = d.gasto_7d || [];
  const labels = food.map((x) => parseYmd(x.fecha).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" }));
  chart("chFood", { type: "bar", data: { labels, datasets: [
    { label: "Comido", data: food.map((x) => x.fecha === today() ? foodToday().kcal : x.kcal), backgroundColor: C.green, borderRadius: 6 },
    { label: "Gastado", data: food.map((x) => (burn.find((b) => b.fecha === x.fecha) || {}).kcal || null), backgroundColor: "rgba(255,106,43,.45)", borderRadius: 6 }] },
    options: { scales: { x: { grid: { display: false } } } } });
  const tr = trend(d.peso || []);
  if (tr) chart("chWeight", { type: "line", data: { labels: tr.pts.map((p) => parseYmd(p.fecha).toLocaleDateString("es-ES", { day: "numeric", month: "short" })), datasets: [
    { label: "Pesadas", data: (d.peso || []).slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((p) => p.kg), borderColor: C.orange, backgroundColor: C.orange, tension: .3, pointRadius: 4 },
    { label: "Tendencia", data: tr.pts.map((p) => +p.v.toFixed(2)), borderColor: C.cyan, borderDash: [6, 4], pointRadius: 0, tension: .3 },
    { label: "Objetivo", data: tr.pts.map(() => d.objetivo_peso_kg || GOALS.weight), borderColor: C.green, borderDash: [2, 4], pointRadius: 0 }] },
    options: { scales: { y: { ticks: { callback: (v) => v + " kg" } }, x: { grid: { display: false } } } } });

  const q = $("#foodQ");
  if (q) q.oninput = (e) => { S.foodQuery = e.target.value; const pos = e.target.selectionStart; render(); const n = $("#foodQ"); n.focus(); n.setSelectionRange(pos, pos); };
  document.querySelectorAll("[data-food]").forEach((b) => b.onclick = () => openQty(CAT.find((c) => c.id === b.dataset.food)));
  const cf = $("#customFood"); if (cf) cf.onclick = openCustom;
  const cd = $("#closeDay"); if (cd) cd.onclick = () => { const el = $("#projR"); el && el.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const keep = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  document.querySelectorAll("[data-weeks]").forEach((b) => b.onclick = () => { S.weeks = Number(b.dataset.weeks); keep(); });
  const pr = $("#projR"); if (pr) pr.oninput = () => { S.extra = Number(pr.value); keep(); const n = $("#projR"); n && n.focus(); };
  const rs = $("#projReset"); if (rs) rs.onclick = () => { S.extra = null; keep(); };
  const ws = $("#wSave"); if (ws) ws.onclick = openWeight;
  document.querySelectorAll("[data-meal]").forEach((b) => b.onclick = () => openEditMeal(S._meals[Number(b.dataset.meal)]));
  document.querySelectorAll("[data-mdel]").forEach((b) => b.onclick = () => deleteMeal(S._meals[Number(b.dataset.mdel)], b));
  document.querySelectorAll("[data-undofix]").forEach((b) => b.onclick = () => act(b, async () => { await unqueue("correcciones", b.dataset.undofix); }, "Deshecho"));
  afterPantry();
}

const gramsPerUnit = (item) => { const m = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/.exec(item.unit || ""); return m ? parseFloat(m[1].replace(",", ".")) : null; };
function openQty(item) {
  if (!item) return;
  const gpu = gramsPerUnit(item);
  let inGrams = !!gpu;
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="sheet"><div class="row"><span style="font-size:40px">${item.emoji}</span><div><h2>${esc(item.name)}</h2><div class="faint">${esc(item.unit)}: ${fmt(item.kcal)} kcal · ${fmt(item.protein, 1)} g prot</div></div></div>
    ${gpu ? `<div class="seg" style="margin:16px 0 6px"><button data-u="g" class="on">Gramos</button><button data-u="r">Raciones</button></div>` : `<div style="height:14px"></div>`}
    <div class="qty"><input type="number" id="qv" step="any" min="0" inputmode="decimal"><span class="muted" id="qu"></span></div>
    <div class="row" style="gap:8px;margin:12px 0">${[0.5, 1, 1.5, 2].map((r) => `<button class="btn ghost small" data-r="${r}">${r === .5 ? "½" : r === 1.5 ? "1½" : r}</button>`).join("")}</div>
    <div class="tiles" style="margin-bottom:14px"><div class="tile"><div class="label">Energía</div><div class="num" style="color:${C.green}" id="qk">—</div></div><div class="tile"><div class="label">Proteína</div><div class="num" style="color:${C.cyan}" id="qp">—</div></div></div>
    <label class="label">Hora</label><input type="datetime-local" id="qt" style="margin:4px 0 16px">
    <div class="row" style="gap:10px"><button class="btn ghost" style="flex:1" id="qc">Cancelar</button><button class="btn green" style="flex:2" id="qs">Apuntar</button></div></div>`;
  document.body.appendChild(m);
  const v = $("#qv", m), now = new Date();
  $("#qt", m).value = `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const units = () => { const x = parseFloat((v.value || "0").replace(",", ".")) || 0; return inGrams ? x / gpu : x; };
  const upd = () => { const u = units(); $("#qk", m).innerHTML = `${fmt(item.kcal * u)}<span class="unit">kcal</span>`; $("#qp", m).innerHTML = `${fmt(item.protein * u, 1)}<span class="unit">g</span>`; $("#qu", m).textContent = inGrams ? "g" : (u === 1 ? item.unit : "raciones"); };
  v.value = inGrams ? Math.round(gpu) : 1; upd(); setTimeout(() => { v.focus(); v.select(); }, 50);
  v.oninput = upd;
  m.querySelectorAll("[data-u]").forEach((b) => b.onclick = () => { const u = units(); inGrams = b.dataset.u === "g"; m.querySelectorAll("[data-u]").forEach((x) => x.classList.toggle("on", x === b)); v.value = inGrams ? Math.round(u * gpu) : +u.toFixed(2); upd(); });
  m.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => { const r = Number(b.dataset.r); v.value = inGrams ? Math.round(r * gpu) : r; upd(); });
  const close = () => m.remove();
  $("#qc", m).onclick = close; m.onclick = (e) => { if (e.target === m) close(); };
  v.onkeydown = (e) => { if (e.key === "Enter") $("#qs", m).click(); if (e.key === "Escape") close(); };
  $("#qs", m).onclick = async () => {
    const u = units(); if (!(u > 0)) return toast("Escribe una cantidad");
    const label = u === 1 ? item.name : gpu ? `${item.name} (${Math.round(u * gpu)} g)` : `${+u.toFixed(2)} × ${item.name}`;
    const when = new Date($("#qt", m).value);
    const o = -when.getTimezoneOffset(), iso = `${ymd(when)}T${pad(when.getHours())}:${pad(when.getMinutes())}:00${o >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(o) / 60))}:${pad(Math.abs(o) % 60)}`;
    $("#qs", m).disabled = true;
    try {
      await send((obj) => { (obj.comidas = obj.comidas || []).push({ id: uid("c"), fecha: iso, nombre: label, kcal: Math.round(item.kcal * u), proteina_g: +(item.protein * u).toFixed(1), hidratos_g: +(item.carbs * u).toFixed(1), grasa_g: +(item.fat * u).toFixed(1), producto: item.id, raciones: +u.toFixed(2), origen: "web", creado: new Date().toISOString() }); }, label);
      close(); toast(`Apuntado: ${label} · ${fmt(item.kcal * u)} kcal`); render();
    } catch { toast("No se pudo guardar. Prueba otra vez."); $("#qs", m).disabled = false; }
  };
}
function openCustom() {
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div class="sheet"><h2>Otra comida</h2><div class="faint" style="margin-bottom:14px">Para lo que no está en tu despensa.</div>
    <div class="stack"><input type="text" id="cn" placeholder="Qué has comido (p. ej. Menú del bar)">
    <div class="row"><input type="number" id="ck" placeholder="kcal" inputmode="decimal"><input type="number" id="cp" placeholder="Proteína g" inputmode="decimal"></div>
    <div class="row"><input type="number" id="cc" placeholder="Hidratos g" inputmode="decimal"><input type="number" id="cf" placeholder="Grasa g" inputmode="decimal"></div></div>
    <div class="row" style="gap:10px;margin-top:16px"><button class="btn ghost" style="flex:1" id="xc">Cancelar</button><button class="btn green" style="flex:2" id="xs">Apuntar</button></div></div>`;
  document.body.appendChild(m); $("#cn", m).focus();
  const close = () => m.remove(); $("#xc", m).onclick = close; m.onclick = (e) => { if (e.target === m) close(); };
  const num = (id) => parseFloat(($(id, m).value || "0").replace(",", ".")) || 0;
  $("#xs", m).onclick = async () => {
    const name = $("#cn", m).value.trim(), k = num("#ck"); if (!name || !(k > 0)) return toast("Pon el nombre y las kcal");
    $("#xs", m).disabled = true;
    try { await send((o) => { (o.comidas = o.comidas || []).push({ id: uid("c"), fecha: nowISO(), nombre: name, kcal: Math.round(k), proteina_g: num("#cp"), hidratos_g: num("#cc"), grasa_g: num("#cf"), origen: "web", creado: new Date().toISOString() }); }, name); close(); toast(`Apuntado: ${name}`); render(); }
    catch { toast("No se pudo guardar."); $("#xs", m).disabled = false; }
  };
}

function viewTurnos() {
  const types = L().tipos_turno || [];
  const base = S.shiftMonth ? parseYmd(S.shiftMonth) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const map = shiftsMap();
  const days = [...Array(42)].map((_, i) => addDays(start, i));
  const monthDays = days.filter((d) => d.getMonth() === first.getMonth());
  let hours = 0, work = 0;
  monthDays.forEach((d) => { const t = map[ymd(d)]; if (t && t.trabaja && t.inicio && t.fin) { work++; let [a, b] = [t.inicio, t.fin].map((x) => { const [h, m] = x.split(":").map(Number); return h * 60 + m; }); if (b <= a) b += 1440; hours += (b - a) / 60; } });
  const edits = Object.keys(S.shiftEdits).length;
  return `<div class="grid">
    ${card("c12", cap(first.toLocaleDateString("es-ES", { month: "long", year: "numeric" })), C.yellow, `
      <div class="row wrap between" style="margin-bottom:14px;gap:12px">
        <div class="row" style="gap:8px"><button class="btn ghost small" data-month="-1">‹</button><button class="btn ghost small" data-month="0">Hoy</button><button class="btn ghost small" data-month="1">›</button></div>
        <div class="row" style="gap:18px"><span class="muted">${work} días de trabajo · <b>${fmt(hours)} h</b></span>
        ${edits ? `<button class="btn ghost small" id="shUndo">Deshacer</button><button class="btn green small" id="shSave">Guardar ${edits} cambio${edits > 1 ? "s" : ""}</button>` : ""}</div></div>
      <div class="palette" style="margin-bottom:14px">${types.map((t, i) => `<button data-paint="${esc(t.abrev)}" class="${S.paint === t.abrev ? "on" : ""}"><span class="chip" style="background:${shiftColor(t.abrev, i)}">${esc(t.abrev)}</span>${esc(t.nombre)}</button>`).join("")}
        <button data-paint="" class="${S.paint === "" ? "on" : ""}"><span class="chip" style="background:#3a4560;color:#fff">✕</span>Borrar</button></div>
      <div class="faint" style="margin-bottom:12px">${S.paint == null ? "Elige un turno de arriba y toca los días para pintarlos. Luego, «Guardar»." : "Toca los días para ponerles ese turno."}</div>
      <div class="cal">${["L", "M", "X", "J", "V", "S", "D"].map((d) => `<div class="wd">${d}</div>`).join("")}
      ${days.map((d) => { const k = ymd(d), t = map[k], out = d.getMonth() !== first.getMonth();
        return `<div class="day ${out ? "out" : ""} ${k === today() ? "today" : ""}" data-day="${k}"><div class="row between"><span class="d">${d.getDate()}</span>${t && (t.pending || t.editing) ? '<span class="pending">●</span>' : ""}</div>
        ${t && !t.cleared ? `<span class="chip" style="background:${shiftColor(t.abrev, typeIndex(t.abrev))};align-self:flex-start">${esc(t.abrev)}</span><span class="s">${t.trabaja && t.inicio ? esc(t.inicio + "–" + t.fin) : esc(t.turno || "")}</span>` : ""}</div>`; }).join("")}</div>
      <div class="faint" style="margin-top:12px">● = cambio que llegará a Halo la próxima vez que la abras.</div>`)}
  </div>`;
}
function afterTurnos() {
  document.querySelectorAll("[data-month]").forEach((b) => b.onclick = () => {
    const dlt = Number(b.dataset.month), cur = S.shiftMonth ? parseYmd(S.shiftMonth) : new Date();
    const n = dlt === 0 ? new Date() : new Date(cur.getFullYear(), cur.getMonth() + dlt, 1);
    S.shiftMonth = ymd(new Date(n.getFullYear(), n.getMonth(), 1)); render();
  });
  document.querySelectorAll("[data-paint]").forEach((b) => b.onclick = () => { S.paint = S.paint === b.dataset.paint ? null : b.dataset.paint; render(); });
  document.querySelectorAll("[data-day]").forEach((el) => el.onclick = () => { if (S.paint == null) return toast("Primero elige un turno de la paleta"); S.shiftEdits[el.dataset.day] = S.paint; render(); });
  const u = $("#shUndo"); if (u) u.onclick = () => { S.shiftEdits = {}; render(); };
  const s = $("#shSave");
  if (s) s.onclick = async () => {
    s.disabled = true;
    const edits = { ...S.shiftEdits };
    try {
      await send((o) => { o.turnos = o.turnos || []; Object.entries(edits).sort().forEach(([fecha, abbr]) => o.turnos.push({ id: uid("tu-" + fecha), fecha, turno: abbr, origen: "web", creado: new Date().toISOString() })); }, `${Object.keys(edits).length} turnos`);
      S.shiftEdits = {}; S.paint = null; toast("Turnos guardados. Halo los recoge al abrirla."); render();
    } catch { toast("No se pudo guardar."); s.disabled = false; }
  };
}

function viewAjustes() {
  const g = generated();
  const pend = Object.keys(QUEUE_KEYS).reduce((a, k) => a + queued(k).length, 0);
  return `<div class="grid">
    ${card("c6", "Conexión", C.green, `<div class="stack"><div class="row"><span class="dot"></span><b>Conectado a tus datos de Halo</b></div>
      <div class="muted">Última sincronización de la app: ${g ? dayName(g, { weekday: "long", day: "numeric", month: "long" }) + ", " + g.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—"} · Halo ${esc(L().version || "")}</div>
      <div class="muted">${pend ? `${pend} cosa${pend > 1 ? "s" : ""} apuntada${pend > 1 ? "s" : ""} aquí, esperando a que abras Halo.` : "No hay nada pendiente de enviar a la app."}</div>
      <div class="row" style="gap:10px;margin-top:6px"><button class="btn ghost" id="reload">Actualizar ahora</button><button class="btn ghost" id="logout">Quitar la clave de este navegador</button></div></div>`)}
    ${card("c6", "Apariencia", C.purple, `<div class="stack"><div class="seg" id="themeSeg">${[["auto", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]].map(([k, l]) => `<button data-theme-pick="${k}" class="${themePref() === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <div class="muted">${themePref() === "auto" ? "Sigue el modo de tu ordenador o móvil (ahora está en " + (themeNow() === "light" ? "claro" : "oscuro") + ")." : "Se queda fijo en este navegador. También puedes cambiarlo con el botón de arriba o la tecla T."}</div></div>`)}
    ${goalsCard()}
    ${widgetCard()}
    ${card("c6", "Cómo funciona", C.orange, `<div class="stack muted">
      <div>• Halo (en tu iPhone) sube tus datos cada vez que la abres o se actualiza en segundo plano.</div>
      <div>• Esta web los lee de tu repositorio privado. Lo que haces aquí (comidas, pesadas, hábitos, despensa, turnos, objetivos, entrenos de Garmin…) se guarda en la «bandeja» de Halo y la app lo aplica al abrirse. Mientras tanto se ve como «pendiente» y lo puedes deshacer.</div>
      <div>• La clave se queda solo en este navegador. La web no guarda ningún dato tuyo.</div>
      <div>• Nueva versión de la app: <a href="https://github.com/angelperpoz-cmyk/entreno-app/releases/latest" target="_blank" rel="noopener">descargar Halo</a>.</div></div>`)}
    ${queueCard()}
    ${logCard()}
  </div>`;
}
function afterAjustes() {
  afterSettingsCards();
  document.querySelectorAll("[data-theme-pick]").forEach((b) => b.onclick = () => setTheme(b.dataset.themePick));
  const r = $("#reload"); if (r) r.onclick = () => load();
  const lo = $("#logout"); if (lo) lo.onclick = () => { if (confirm("¿Quitar la clave de este navegador?")) { store.set("halo.token", null); S.token = null; S.latest = null; render(); } };
}

function viewLogin() {
  return `<div class="login"><div class="brand" style="justify-content:center;padding-bottom:22px"><img src="apple-touch-icon.png" alt=""><div><b>Halo</b><small>tu entreno, sueño y dieta</small></div></div>
  <section class="card"><h3>Conectar con tus datos</h3>
    <p class="muted" style="margin-top:0">Pega tu clave de GitHub de Halo web (empieza por <code>github_pat_</code>). Se guarda solo en este navegador.</p>
    <input type="password" id="tok" placeholder="github_pat_…" autocomplete="off">
    ${S.error ? `<div style="color:${C.red};margin-top:10px">${esc(S.error)}</div>` : ""}
    <button class="btn green" id="tokSave" style="width:100%;margin-top:14px">Entrar</button></section></div>`;
}

// ---------- Render ----------
const VIEWS = { hoy: [viewHoy, afterHoy], mes: [viewMes, afterMes], menu: [viewMenu, afterMenu], alimentos: [viewAlimentos, afterAlimentos], historia: [viewHistoria, afterHistoria], plan: [viewPlan, afterPlan], sueno: [viewSueno, afterSueno], carrera: [viewCarrera, afterCarrera], fuerza: [viewFuerza, afterFuerza], dieta: [viewDieta, afterDieta], turnos: [viewTurnos, afterTurnos], ajustes: [viewAjustes, afterAjustes] };
const TITLES = { hoy: null, mes: "Calendario", menu: "Menú de la semana", alimentos: "Alimentos y despensa", historia: "Tendencias", plan: "Tu semana", sueno: "Sueño", carrera: "Carrera", fuerza: "Fuerza", dieta: "Dieta", turnos: "Turnos", ajustes: "Ajustes" };

// ---------- Tendencias: todo tu historial (lo que la app no puede enseñar en grande) ----------
// Junta los archivos diarios de halo-datos (dias/AAAA-MM-DD.json) y latest.json en una serie por día.
// Cada día se resume y se guarda en el navegador: solo se descargan los días nuevos.
S.hist = null; S.histLoading = false; S.histRange = Number(store.get("halo.histRange")) || 30;
S.histMetrics = (store.get("halo.histMetrics") || "peso,vfc").split(",").filter(Boolean);
S.compare = []; S.comparing = false;

const HMET = {
  peso: { label: "Peso", unit: "kg", get color() { return C.orange; }, dec: 1, axis: "kg" },
  sueno: { label: "Sueño", unit: "h", get color() { return C.purple; }, dec: 1, axis: "h" },
  nota: { label: "Nota de sueño", unit: "", color: "#c3a8ff", dec: 0, axis: "pts" },
  vfc: { label: "VFC", unit: "ms", get color() { return C.green; }, dec: 0, axis: "ms" },
  fcr: { label: "FC en reposo", unit: "ppm", get color() { return C.red; }, dec: 0, axis: "ppm" },
  recup: { label: "Recuperación", unit: "", get color() { return C.yellow; }, dec: 0, axis: "pts" },
  bb: { label: "Body Battery al despertar", unit: "", get color() { return C.cyan; }, dec: 0, axis: "pts" },
  pasos: { label: "Pasos", unit: "", color: "#ffb020", dec: 0, axis: "pasos" },
  kin: { label: "Kcal comidas", unit: "kcal", get color() { return C.green; }, dec: 0, axis: "kcal" },
  kout: { label: "Kcal gastadas", unit: "kcal", get color() { return C.orange; }, dec: 0, axis: "kcal" },
  prot: { label: "Proteína", unit: "g", get color() { return C.cyan; }, dec: 0, axis: "g" },
  km: { label: "Km corridos", unit: "km", get color() { return C.blue; }, dec: 1, axis: "km" },
  carga: { label: "Carga de entreno", unit: "", color: "#ff8a5b", dec: 0, axis: "carga" },
  estres: { label: "Estrés medio", unit: "", color: "#8c8c8c", dec: 0, axis: "pts" },
};

/** Resumen por día de un archivo completo de Halo. */
function digest(f) {
  const out = {}, put = (date, k, v) => { if (v == null || isNaN(v)) return; (out[date] = out[date] || {})[k] = Number(v); };
  const sinReg = new Set(f.dias_sin_registro_comida || []);
  (f.peso || []).forEach((p) => put(p.fecha, "peso", p.kg));
  (f.sueno_7_noches || []).forEach((n) => { put(n.noche, "sueno", n.horas); put(n.noche, "nota", n.puntuacion); put(n.noche, "vfc", n.vfc_ms); put(n.noche, "fcr", n.fc_reposo); });
  (f.pasos_7d || []).forEach((p) => put(p.fecha, "pasos", p.pasos));
  (f.gasto_7d || []).forEach((p) => put(p.fecha, "kout", p.kcal));
  (f.comida_7d || []).forEach((p) => { if (!sinReg.has(p.fecha) && p.kcal > 300) { put(p.fecha, "kin", p.kcal); put(p.fecha, "prot", p.proteina_g); } });
  const h = f.hoy || {};
  if (f.fecha) { put(f.fecha, "recup", h.recuperacion); put(f.fecha, "bb", h.body_battery_al_despertar); put(f.fecha, "estres", h.estres_medio); }
  const km = {}, carga = {};
  (f.actividades_28d || []).forEach((a) => { const d = (a.inicio || "").slice(0, 10); if (!d) return;
    if (/running|treadmill/.test(a.tipo || "")) km[d] = (km[d] || 0) + (a.km || 0);
    carga[d] = (carga[d] || 0) + (a.carga_garmin || 0); });
  Object.entries(km).forEach(([d, v]) => put(d, "km", v));
  Object.entries(carga).forEach(([d, v]) => put(d, "carga", v));
  return out;
}

async function loadHistory(force = false, quiet = false) {
  if (S.histLoading || (S.hist && !force)) return;
  S.histLoading = true; if (!quiet) render();
  const days = {};
  const merge = (dg, priority) => Object.entries(dg).forEach(([d, v]) => {
    days[d] = days[d] || {};
    Object.entries(v).forEach(([k, x]) => { if (priority || days[d][k] == null) days[d][k] = x; });
  });
  try {
    const list = (await gh("dias")).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x.name)).sort((a, b) => a.name.localeCompare(b.name));
    for (const file of list) {
      const key = "halo.hist." + file.name, cached = store.get(key);
      let dg = null;
      if (cached) { try { const c = JSON.parse(cached); if (c.sha === file.sha) dg = c.d; } catch {} }
      if (!dg) {
        try { dg = digest(await gh("dias/" + file.name, { raw: true })); store.set(key, JSON.stringify({ sha: file.sha, d: dg })); }
        catch { continue; }
      }
      merge(dg, true);   // los archivos más nuevos pisan a los viejos (datos más completos)
    }
  } catch {}
  if (S.latest) merge(digest(S.latest), true);
  S.hist = days; S.histLoading = false;
  if (!quiet || !document.querySelector(".modal")) render();
}

function histSeries(range) {
  const days = S.hist || {}, all = Object.keys(days).sort();
  if (!all.length) return [];
  const end = today(), start = range ? ymd(addDays(new Date(), -range + 1)) : all[0];
  const out = [];
  for (let d = parseYmd(start); ymd(d) <= end; d = addDays(d, 1)) out.push({ date: ymd(d), ...(days[ymd(d)] || {}) });
  return out;
}
const avg = (xs) => { const v = xs.filter((x) => x != null && !isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** Relaciones sencillas entre tus datos (solo si hay días suficientes para que signifique algo). */
function insights(rows) {
  const out = [], next = {};
  rows.forEach((r, i) => { next[r.date] = rows[i + 1]; });
  const cmp = (label, groupA, groupB, key, fmtV, better) => {
    const a = avg(groupA.map((r) => r[key])), b = avg(groupB.map((r) => r[key]));
    if (groupA.length < 4 || groupB.length < 4 || a == null || b == null) return;
    const diff = a - b; if (Math.abs(diff) < 0.02 * Math.abs(b || 1)) return;
    out.push({ text: label(fmtV(a), fmtV(b)), good: better(diff) });
  };
  const sleepy = rows.filter((r) => r.sueno >= 7), short = rows.filter((r) => r.sueno != null && r.sueno < 7);
  cmp((a, b) => `Las noches de 7 h o más tu VFC es de ${a} ms, frente a ${b} ms cuando duermes menos.`, sleepy, short, "vfc", (x) => fmt(x), (d) => d > 0);
  cmp((a, b) => `Con 7 h o más de sueño, la recuperación media es ${a}; con menos, ${b}.`, sleepy, short, "recup", (x) => fmt(x), (d) => d > 0);
  const runDays = rows.filter((r) => r.km > 0).map((r) => next[r.date]).filter(Boolean);
  const restDays = rows.filter((r) => !r.km && !r.carga).map((r) => next[r.date]).filter(Boolean);
  cmp((a, b) => `El día después de correr tu VFC media es ${a} ms; después de un día sin entreno, ${b} ms.`, runDays, restDays, "vfc", (x) => fmt(x), (d) => d >= 0);
  const active = rows.filter((r) => r.pasos >= 10000), lazy = rows.filter((r) => r.pasos != null && r.pasos < 10000);
  cmp((a, b) => `Los días de 10.000 pasos o más duermes ${a}; los demás, ${b}.`, active.map((r) => next[r.date]).filter(Boolean), lazy.map((r) => next[r.date]).filter(Boolean), "sueno", (x) => hm(x), (d) => d > 0);
  const kin = rows.filter((r) => r.kin != null && r.kout != null);
  if (kin.length >= 5) {
    const bal = avg(kin.map((r) => r.kin - r.kout));
    out.push({ text: `En los ${kin.length} días con comida apuntada, comes de media ${fmt(Math.abs(bal))} kcal ${bal < 0 ? "por debajo" : "por encima"} de lo que gastas: unos ${fmt(Math.abs(bal) * 7 / 7700, 2)} kg a la semana ${bal < 0 ? "menos" : "más"}.`, good: bal < 0 && bal > -1000 });
  }
  return out;
}

function weekRows(rows) {
  const weeks = {};
  rows.forEach((r) => { const d = parseYmd(r.date), mon = ymd(addDays(d, -((d.getDay() + 6) % 7))); (weeks[mon] = weeks[mon] || []).push(r); });
  return Object.entries(weeks).sort((a, b) => b[0].localeCompare(a[0])).map(([mon, rs]) => ({
    mon, km: rs.reduce((a, r) => a + (r.km || 0), 0), sueno: avg(rs.map((r) => r.sueno)), vfc: avg(rs.map((r) => r.vfc)),
    pasos: avg(rs.map((r) => r.pasos)), kin: avg(rs.map((r) => r.kin)), kout: avg(rs.map((r) => r.kout)),
    peso: avg(rs.map((r) => r.peso)), recup: avg(rs.map((r) => r.recup)) }))
    .filter((w) => w.km > 0 || [w.sueno, w.vfc, w.pasos, w.kin, w.kout, w.peso].some((x) => x != null));
}

function viewHistoria() {
  if (!S.hist) {
    setTimeout(() => loadHistory(), 0);
    return `<div class="grid"><div class="c12 skeleton" style="height:320px"></div><div class="c6 skeleton" style="height:200px"></div><div class="c6 skeleton" style="height:200px"></div></div>`;
  }
  const rows = histSeries(S.histRange), first = Object.keys(S.hist).sort()[0];
  const ranges = [[7, "7 días"], [30, "30 días"], [90, "3 meses"], [365, "1 año"], [0, "Todo"]];
  const chips = Object.entries(HMET).map(([k, m]) => `<button class="chipbtn ${S.histMetrics.includes(k) ? "on" : ""}" data-metric="${k}" style="--c:${m.color}">${esc(m.label)}</button>`).join("");
  const stats = S.histMetrics.map((k) => { const m = HMET[k], v = rows.map((r) => r[k]).filter((x) => x != null);
    const first = v[0], last = v[v.length - 1];
    return tile(m.label + " (media)", fmt(avg(v), m.dec), m.unit ? " " + m.unit : "", m.color, v.length > 1 ? `de ${fmt(first, m.dec)} a ${fmt(last, m.dec)} · ${v.length} días` : `${v.length} día${v.length === 1 ? "" : "s"}`); }).join("");
  const ins = insights(rows);
  const wk = weekRows(rows);
  return `<div class="grid">
    <section class="card c12" style="--accent:${C.cyan}"><h3>Compara tus datos<span class="right">
      ${ranges.map(([n, l]) => `<button class="btn small ${S.histRange === n ? "" : "ghost"}" data-range="${n}">${l}</button>`).join(" ")}</span></h3>
      <div class="mchips">${chips}</div>
      <div class="faint" style="margin:6px 0 10px">Elige hasta dos datos para verlos juntos. Historial desde el ${esc(dayName(parseYmd(first), { day: "numeric", month: "long", year: "numeric" }))}; crece solo cada día que Halo sube datos.</div>
      <div class="chart tall"><canvas id="chHist"></canvas></div>
      <div class="tiles" style="margin-top:14px">${stats}</div></section>

    ${card("c6", "Lo que dicen tus datos", C.green, ins.length ? `<div class="stack">${ins.map((x) => `<div class="row"><span style="color:${x.good ? C.green : C.yellow}">●</span><span>${esc(x.text)}</span></div>`).join("")}</div>
      <div class="faint" style="margin-top:10px">Se calcula con el periodo elegido. Cuantos más días, más fiable.</div>`
      : `<div class="muted">Aún no hay días suficientes en este periodo para sacar conclusiones fiables. Prueba con «Todo» o vuelve dentro de unos días.</div>`)}

    ${card("c6", "Semana a semana", C.orange, `<div class="tablewrap"><table class="tbl"><thead><tr><th>Semana</th><th>Km</th><th>Sueño</th><th>VFC</th><th>Pasos</th><th>Comido</th><th>Gastado</th><th>Peso</th></tr></thead><tbody>
      ${wk.map((w) => `<tr><td>${esc(dayName(parseYmd(w.mon), { day: "numeric", month: "short" }))}</td><td>${fmt(w.km, 1)}</td><td>${w.sueno ? hm(w.sueno) : "—"}</td><td>${fmt(w.vfc)}</td><td>${fmt(w.pasos)}</td><td>${fmt(w.kin)}</td><td>${fmt(w.kout)}</td><td>${fmt(w.peso, 1)}</td></tr>`).join("")}
      </tbody></table></div>`, `<button class="linkbtn" id="csv">Descargar CSV</button> <button class="linkbtn" id="print">Imprimir</button>`)}
  </div>`;
}

function afterHistoria() {
  if (!S.hist) return;
  const rows = histSeries(S.histRange);
  const ms = S.histMetrics.slice(0, 2), axes = [...new Set(ms.map((k) => HMET[k].axis))];
  chart("chHist", { type: "line", data: { labels: rows.map((r) => parseYmd(r.date).toLocaleDateString("es-ES", { day: "numeric", month: "short" })),
    datasets: ms.map((k) => { const m = HMET[k], bars = ["km", "carga", "pasos", "kin", "kout"].includes(k);
      return { type: bars && ms.length === 1 ? "bar" : "line", label: m.label + (m.unit ? ` (${m.unit})` : ""), data: rows.map((r) => r[k] ?? null), borderColor: m.color, backgroundColor: m.color + (bars ? "88" : "22"),
        yAxisID: "y" + axes.indexOf(m.axis), spanGaps: true, tension: .3, pointRadius: rows.length > 60 ? 0 : 3, borderWidth: 2, borderRadius: 4, fill: false }; }) },
    options: { interaction: { mode: "index", intersect: false }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 10 } },
      y0: { position: "left", grace: "5%" }, ...(axes.length > 1 ? { y1: { position: "right", grid: { display: false }, grace: "5%" } } : {}) } } });
  document.querySelectorAll("[data-range]").forEach((b) => b.onclick = () => { S.histRange = Number(b.dataset.range); store.set("halo.histRange", S.histRange); render(); });
  document.querySelectorAll("[data-metric]").forEach((b) => b.onclick = () => {
    const k = b.dataset.metric, on = S.histMetrics.includes(k);
    S.histMetrics = on ? S.histMetrics.filter((x) => x !== k) : [...S.histMetrics, k].slice(-2);
    if (!S.histMetrics.length) S.histMetrics = [k];
    store.set("halo.histMetrics", S.histMetrics.join(",")); render(); });
  $("#csv").onclick = () => {
    const keys = Object.keys(HMET), all = histSeries(0);
    const csv = ["fecha;" + keys.map((k) => HMET[k].label).join(";"), ...all.map((r) => r.date + ";" + keys.map((k) => r[k] == null ? "" : String(Math.round(r[k] * 100) / 100).replace(".", ",")).join(";"))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = `halo-historial-${today()}.csv`; a.click();
    toast("CSV descargado: se abre en Excel o Numbers");
  };
  $("#print").onclick = () => window.print();
}

// ---------- Comparar dos carreras ----------
async function openCompare() {
  const ids = S.compare.slice(0, 2);
  S.comparing = true; render();
  await Promise.all(ids.map(async (id) => {
    if (typeof S.runCache[id] === "object") return;
    try { S.runCache[id] = await gh(`carreras/${id}.json`, { raw: true }); } catch (e) { S.runCache[id] = e.status === 404 ? "missing" : "error"; }
  }));
  if (S.comparing) render();
}
function viewCompare() {
  const runs = S.compare.slice(0, 2).map((id) => ({ id, sum: runsList().find((r) => String(r.id) === id) || {}, det: typeof S.runCache[id] === "object" ? S.runCache[id] : null }));
  const cols = [C.cyan, C.orange];
  const name = (r) => `${esc(cleanName(r.sum.nombre || (r.det || {}).nombre || "Carrera"))} · ${r.sum.inicio ? esc(dayName(new Date(r.sum.inicio), { day: "numeric", month: "short" })) : ""}`;
  const row = (label, f, better) => { const v = runs.map((r) => f({ ...r.sum, ...(r.det || {}) }));
    return `<tr><td>${label}</td>${v.map((x, i) => `<td style="color:${cols[i]}">${x.text}</td>`).join("")}<td class="faint">${better && v[0].n != null && v[1].n != null ? better(v[1].n - v[0].n) : ""}</td></tr>`; };
  const p = (s) => ({ n: s, text: s ? paceStr(s) + " /km" : "—" });
  return `<div class="grid">
    <div class="c12 row between"><button class="btn ghost small" id="cmpBack">‹ Volver a carreras</button><span class="faint">${runs.some((r) => !r.det) ? "Cargando detalles…" : ""}</span></div>
    ${card("c12", "Comparación", C.cyan, `<div class="tablewrap"><table class="tbl"><thead><tr><th></th>${runs.map((r, i) => `<th style="color:${cols[i]}">${name(r)}</th>`).join("")}<th>Diferencia</th></tr></thead><tbody>
      ${row("Distancia", (r) => ({ n: r.km, text: fmt(r.km, 2) + " km" }), (d) => `${d > 0 ? "+" : ""}${fmt(d, 2)} km`)}
      ${row("Duración", (r) => ({ n: r.duracion_s || (r.duracion_min || 0) * 60, text: durStr(r.duracion_s || (r.duracion_min || 0) * 60) }))}
      ${row("Ritmo medio", (r) => p(paceSec(r.ritmo_min_km || r.ritmo_medio)), (d) => d ? `${d < 0 ? "−" : "+"}${Math.abs(Math.round(d))}″/km ${d < 0 ? "más rápido" : "más lento"}` : "igual")}
      ${row("FC media", (r) => ({ n: r.fc_media, text: fmt(r.fc_media) + " ppm" }), (d) => `${d > 0 ? "+" : ""}${fmt(d)} ppm`)}
      ${row("Tiempo en Z2", (r) => ({ n: r.pct_z2, text: r.pct_z2 != null ? fmt(r.pct_z2) + " %" : "—" }), (d) => `${d > 0 ? "+" : ""}${fmt(d)} puntos`)}
      ${row("Desnivel", (r) => ({ n: r.desnivel_m, text: fmt(r.desnivel_m) + " m" }))}
      ${row("Cadencia", (r) => ({ n: r.cadencia, text: fmt(r.cadencia) + " ppm" }))}
      ${row("Efecto aeróbico", (r) => ({ n: r.efecto_aerobico, text: fmt(r.efecto_aerobico, 1) }))}
      ${row("Ritmo a 150 ppm", (r) => { const s = paceSec(r.ritmo_min_km || r.ritmo_medio); return p(s && r.fc_media ? s * r.fc_media / 150 : null); }, (d) => d ? `${d < 0 ? "−" : "+"}${Math.abs(Math.round(d))}″/km ${d < 0 ? "más eficiente" : "menos eficiente"}` : "igual")}
      </tbody></table></div><div class="faint" style="margin-top:8px">«Ritmo a 150 ppm» lleva las dos carreras al mismo pulso: si baja, estás más en forma aunque hayas ido igual de rápido.</div>`)}
    ${card("c6", "Ritmo por kilómetro", C.cyan, `<div class="chart"><canvas id="cmpPace"></canvas></div>`)}
    ${card("c6", "Pulso por kilómetro", C.red, `<div class="chart"><canvas id="cmpHr"></canvas></div>`)}
  </div>`;
}
function afterCompare() {
  $("#cmpBack").onclick = () => { S.comparing = false; S.compare = []; render(); };
  const runs = S.compare.slice(0, 2).map((id) => S.runCache[id]).filter((x) => typeof x === "object");
  if (runs.length < 2) return;
  const n = Math.max(...runs.map((r) => (r.parciales || []).length));
  const labels = [...Array(n)].map((_, i) => `km ${i + 1}`), cols = [C.cyan, C.orange];
  const ds = (key) => runs.map((r, i) => ({ label: `${cleanName(r.nombre || "")} ${r.inicio ? new Date(r.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : ""}`,
    data: (r.parciales || []).map((p) => p[key] || null), borderColor: cols[i], backgroundColor: cols[i] + "33", tension: .3, pointRadius: 3, spanGaps: true }));
  chart("cmpPace", { type: "line", data: { labels, datasets: ds("ritmo_s") }, options: { scales: { y: { reverse: true, ticks: { stepSize: 30, callback: (v) => paceStr(v) } } },
    plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${paceStr(c.parsed.y)} /km` } } } } });
  chart("cmpHr", { type: "line", data: { labels, datasets: ds("fc") } });
}

// ---------- Calendario del mes: turnos + entrenos (arrastra para mover) ----------
S.calMonth = S.calMonth || ymd(new Date()).slice(0, 7);
function viewMes() {
  const [y, m] = S.calMonth.split("-").map(Number);
  const first = new Date(y, m - 1, 1), start = addDays(first, -((first.getDay() + 6) % 7));
  const map = shiftsMap(), gw = garminWeek().filter((x) => !x.removed), t = today();
  const acts = {};
  (L().actividades_28d || []).forEach((a) => { const d = (a.inicio || "").slice(0, 10); (acts[d] = acts[d] || []).push(a); });
  const cells = [...Array(42)].map((_, i) => {
    const d = addDays(start, i), ds = ymd(d), inMonth = d.getMonth() === m - 1;
    const sh = map[ds], past = ds < t;
    const done = (acts[ds] || []).map((a) => `<div class="ev done" title="${esc(a.nombre)}">${/running|treadmill/.test(a.tipo) ? "🏃" : /strength/.test(a.tipo) ? "🏋️" : "✔︎"} ${esc(cleanName(a.nombre)).slice(0, 22)}${a.km ? ` · ${fmt(a.km, 1)} km` : ""}</div>`).join("");
    const plan = gw.filter((x) => x.fecha === ds).map((x) => `<div class="ev ${x.carrera ? "run" : "gym"} ${x.pending ? "pend" : ""}" ${!past && (x.programado_id || x.isNew) ? `draggable="true" data-drag="${esc(x.key)}"` : ""} title="${esc(x.nombre)}">${x.carrera ? "🏃" : "🏋️"} ${esc(x.nombre).slice(0, 24)}</div>`).join("");
    const rest = !plan && !done && isRest(ds) ? `<div class="ev restev">😴 Descanso</div>` : "";
    return `<div class="mday ${inMonth ? "" : "out"} ${ds === t ? "today" : ""} ${past ? "past" : ""}" data-day="${ds}">
      <div class="mtop"><span class="mnum">${d.getDate()}</span>${sh && !sh.cleared ? `<span class="chip" style="background:${shiftColor(sh.abrev, typeIndex(sh.abrev))}" title="${esc(sh.turno || "")}">${esc(sh.abrev)}</span>` : ""}</div>
      ${done}${plan}${rest}</div>`;
  }).join("");
  const label = cap(first.toLocaleDateString("es-ES", { month: "long", year: "numeric" }));
  return `<div class="grid"><section class="card c12" style="--accent:${C.orange}"><h3>${esc(label)}<span class="right">
      <button class="btn ghost small" data-mnav="-1">‹</button> <button class="btn ghost small" data-mnav="0">Hoy</button> <button class="btn ghost small" data-mnav="1">›</button></span></h3>
    <div class="mcal">${["L", "M", "X", "J", "V", "S", "D"].map((x) => `<div class="mhead">${x}</div>`).join("")}${cells}</div>
    <div class="faint" style="margin-top:10px">Arrastra un entreno a otro día para moverlo en Garmin. Toca un día para programar un entreno o cambiar el turno. Los entrenos de Garmin llegan hasta 5 semanas vista; lo hecho, de las últimas 4 semanas.</div></section></div>`;
}
function afterMes() {
  document.querySelectorAll("[data-mnav]").forEach((b) => b.onclick = () => {
    const v = Number(b.dataset.mnav), [y, m] = S.calMonth.split("-").map(Number);
    S.calMonth = v === 0 ? ymd(new Date()).slice(0, 7) : ymd(new Date(y, m - 1 + v, 1)).slice(0, 7); render(); });
  document.querySelectorAll("[data-drag]").forEach((el) => {
    el.ondragstart = (e) => { e.dataTransfer.setData("text/plain", el.dataset.drag); e.dataTransfer.effectAllowed = "move"; el.classList.add("dragging"); };
    el.ondragend = () => el.classList.remove("dragging");
    el.onclick = (e) => e.stopPropagation();
  });
  document.querySelectorAll(".mday").forEach((c) => {
    const ds = c.dataset.day;
    c.ondragover = (e) => { if (ds >= today()) { e.preventDefault(); c.classList.add("drop"); } };
    c.ondragleave = () => c.classList.remove("drop");
    c.ondrop = (e) => { e.preventDefault(); c.classList.remove("drop"); const x = findWk(e.dataTransfer.getData("text/plain")); if (x) moveWorkout(x, ds, null); };
    c.onclick = () => openDaySheet(ds);
  });
}
function openDaySheet(ds) {
  const types = L().tipos_turno || [], sh = shiftsMap()[ds], future = ds >= today();
  sheet(`<h3>${esc(dayName(parseYmd(ds)))}</h3>
    <div class="label" style="margin-top:6px">Turno</div>
    <div class="row wrap" style="gap:6px;margin:6px 0 14px">${types.map((t, i) => `<button class="btn small ${sh && sh.abrev === t.abrev ? "" : "ghost"}" data-setshift="${esc(t.abrev)}"><span class="chip" style="background:${shiftColor(t.abrev, i)}">${esc(t.abrev)}</span> ${esc(t.nombre)}</button>`).join("")}
      <button class="btn small ghost" data-setshift="">Sin turno</button></div>
    ${future ? `<button class="btn" style="width:100%" id="dsLib">Programar un entreno este día</button>` : ""}
    <button class="btn ghost" style="width:100%;margin-top:8px" data-close>Cerrar</button>`, (m, close) => {
    m.querySelectorAll("[data-setshift]").forEach((b) => b.onclick = () => { close(); act(null, async () => {
      const it = stamp({ fecha: ds, turno: b.dataset.setshift }, "tu-" + ds);
      await send((o) => { (o.turnos = o.turnos || []).push(it); }, `turno ${ds}`);
      return () => unqueue("turnos", it.id); }, b.dataset.setshift ? `Turno ${b.dataset.setshift} el ${shortDay(ds)}` : `Sin turno el ${shortDay(ds)}`); });
    const lb = m.querySelector("#dsLib"); if (lb) lb.onclick = () => { close(); openLibrary(ds); };
  });
}

// ---------- Menú de la semana: arrastra platos y sale la lista de la compra ----------
const MEALS = [["desayuno", "Desayuno"], ["comida", "Comida"], ["merienda", "Merienda"], ["cena", "Cena"]];
S.menu = null; S.menuSha = null; S.menuWeek = S.menuWeek || 0; S.menuQuery = "";
async function loadMenu() {
  try { const f = await gh("menu.json"); S.menu = JSON.parse(b64dec(f.content)); S.menuSha = f.sha; }
  catch (e) { S.menu = e.status === 404 ? {} : (S.menu || {}); }
  render();
}
let _menuTimer = null;
function saveMenu() {
  clearTimeout(_menuTimer);
  _menuTimer = setTimeout(async () => {
    // Solo se guarda de hoy en adelante (y dos semanas atrás), para que el archivo no crezca sin fin.
    const keep = ymd(addDays(new Date(), -14));
    Object.keys(S.menu).forEach((d) => { if (d < keep) delete S.menu[d]; });
    for (let i = 0; i < 3; i++) {
      const res = await fetch(API + "menu.json", { method: "PUT", headers: { Authorization: `Bearer ${S.token}`, Accept: "application/vnd.github+json" },
        body: JSON.stringify({ message: "Web: menú de la semana", content: b64enc(JSON.stringify(S.menu, null, 1)), ...(S.menuSha ? { sha: S.menuSha } : {}) }) });
      if (res.ok) { S.menuSha = (await res.json()).content.sha; return; }
      if (res.status === 409 || res.status === 422) { try { S.menuSha = (await gh("menu.json")).sha; } catch { S.menuSha = null; } continue; }
      return toast("No se pudo guardar el menú");
    }
  }, 1200);
}
const menuDays = () => { const now = new Date(), mon = addDays(now, -((now.getDay() + 6) % 7) + 7 * S.menuWeek); return [...Array(7)].map((_, i) => ymd(addDays(mon, i))); };
const cell = (d, meal) => ((S.menu[d] = S.menu[d] || {})[meal] = (S.menu[d] || {})[meal] || []);
function dayTotals(d) {
  const t = { kcal: 0, p: 0 };
  MEALS.forEach(([k]) => ((S.menu[d] || {})[k] || []).forEach((x) => { const c = CAT.find((c) => c.id === x.id); if (c) { t.kcal += c.kcal * x.n; t.p += c.protein * x.n; } }));
  return t;
}
function viewMenu() {
  applyQueuedFoods();
  if (S.menu == null) { setTimeout(loadMenu, 0); return `<div class="grid"><div class="c12 skeleton" style="height:420px"></div></div>`; }
  const days = menuDays(), g = goals(), q = S.menuQuery.toLowerCase();
  const pal = CAT.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 80);
  const grid = `<div class="mrow mhrow"><div></div>${MEALS.map(([, l]) => `<div class="faint">${l}</div>`).join("")}</div>` + days.map((d) => { const tt = dayTotals(d), ok = tt.kcal > 0 && Math.abs(tt.kcal - g.kcal) < 200;
    return `<div class="mrow ${d === today() ? "today" : ""}"><div class="mhead2"><b>${esc(dayName(parseYmd(d), { weekday: "short", day: "numeric" }))}</b>
      <span class="faint" style="color:${tt.kcal ? (ok ? C.green : C.yellow) : ""}">${tt.kcal ? `${fmt(tt.kcal)} kcal<br>${fmt(tt.p)} g prot.` : "vacío"}</span>
      <button class="linkbtn" data-copy="${d}" title="Copiar este día al siguiente">Copiar ↓</button>${d === today() ? `<button class="linkbtn" data-logday="${d}">Apuntar hoy</button>` : ""}</div>
      ${MEALS.map(([k]) => `<div class="mslot" data-slot="${d}|${k}">
        ${((S.menu[d] || {})[k] || []).map((x, i) => { const c = CAT.find((c) => c.id === x.id) || { emoji: "🍽️", name: x.id };
          return `<div class="mitem"><span title="${esc(c.name)}">${c.emoji} ${esc(c.name)}</span><span class="stepper sm"><button data-mi="${d}|${k}|${i}" data-v="-1">−</button><b>${fmt(x.n, x.n % 1 ? 1 : 0)}</b><button data-mi="${d}|${k}|${i}" data-v="1">+</button></span></div>`; }).join("")}
      </div>`).join("")}</div>`; }).join("");
  return `<div class="grid">
    <section class="card c3 menupal" style="--accent:${C.green}"><h3>Platos</h3>
      <input type="search" id="mq" placeholder="Buscar alimento…" value="${esc(S.menuQuery)}">
      <div class="palette">${pal.map((c) => `<div class="pitem" draggable="true" data-food-id="${esc(c.id)}" title="${esc(c.unit)}">${c.emoji} <span>${esc(c.name)}</span><span class="faint">${fmt(c.kcal)}</span></div>`).join("")}</div>
      <div class="faint" style="margin-top:8px">Arrastra un plato a una comida (una ración). En el móvil: toca el plato y luego la comida.</div></section>
    <section class="card c9" style="--accent:${C.green}"><h3>Menú de la semana<span class="right">
      <button class="btn ghost small" data-mw="-1">‹</button> <button class="btn ghost small" data-mw="0">Esta semana</button> <button class="btn ghost small" data-mw="1">›</button>
      <button class="btn green small" id="mShop">Lista de la compra</button></span></h3>
      <div class="mweek">${grid}</div>
      <div class="faint" style="margin-top:10px">Objetivo diario: ${fmt(g.kcal)} kcal y ${fmt(g.protein)} g de proteína. El menú se guarda en tus datos de Halo: Claude también lo ve.</div></section>
  </div>`;
}
function afterMenu() {
  if (S.menu == null) return;
  const mq = $("#mq"); if (mq) mq.oninput = () => { S.menuQuery = mq.value; const pos = mq.selectionStart; render(); const n = $("#mq"); n.focus(); n.setSelectionRange(pos, pos); };
  const add = (id, slot) => { const [d, k] = slot.split("|"), list = cell(d, k), ex = list.find((x) => x.id === id); ex ? ex.n++ : list.push({ id, n: 1 }); saveMenu(); render(); };
  document.querySelectorAll("[data-food-id]").forEach((el) => {
    el.ondragstart = (e) => e.dataTransfer.setData("text/plain", el.dataset.foodId);
    el.onclick = () => { S.menuPick = el.dataset.foodId; document.querySelectorAll(".pitem").forEach((x) => x.classList.toggle("picked", x === el)); toast("Ahora toca la comida donde ponerlo"); };
  });
  document.querySelectorAll("[data-slot]").forEach((s) => {
    s.ondragover = (e) => { e.preventDefault(); s.classList.add("drop"); };
    s.ondragleave = () => s.classList.remove("drop");
    s.ondrop = (e) => { e.preventDefault(); s.classList.remove("drop"); const id = e.dataTransfer.getData("text/plain"); if (id) add(id, s.dataset.slot); };
    s.onclick = (e) => { if (e.target.closest("button")) return; if (S.menuPick) { const id = S.menuPick; S.menuPick = null; add(id, s.dataset.slot); } };
  });
  document.querySelectorAll("[data-mi]").forEach((b) => b.onclick = () => {
    const [d, k, i] = b.dataset.mi.split("|"), list = cell(d, k), x = list[Number(i)];
    x.n = Math.max(0, x.n + Number(b.dataset.v) * (x.n <= 1 && Number(b.dataset.v) < 0 ? 1 : 1));
    if (x.n <= 0) list.splice(Number(i), 1);
    saveMenu(); render(); });
  document.querySelectorAll("[data-copy]").forEach((b) => b.onclick = () => {
    const d = b.dataset.copy, nd = ymd(addDays(parseYmd(d), 1));
    S.menu[nd] = JSON.parse(JSON.stringify(S.menu[d] || {})); saveMenu(); render(); toast(`Copiado al ${shortDay(nd)}`); });
  document.querySelectorAll("[data-logday]").forEach((b) => b.onclick = () => {
    const d = b.dataset.logday, hours = { desayuno: 8, comida: 14, merienda: 18, cena: 21 };
    act(b, async () => {
      const items = [];
      MEALS.forEach(([k]) => ((S.menu[d] || {})[k] || []).forEach((x) => { const c = CAT.find((c) => c.id === x.id); if (!c) return;
        const iso = `${d}T${pad(hours[k])}:00:00${nowISO().slice(19)}`;
        items.push(stamp({ fecha: iso, nombre: `${c.name}${x.n !== 1 ? ` × ${fmt(x.n, 1)}` : ""}`, kcal: Math.round(c.kcal * x.n), proteina_g: +(c.protein * x.n).toFixed(1), hidratos_g: +(c.carbs * x.n).toFixed(1), grasa_g: +(c.fat * x.n).toFixed(1), producto: c.id, raciones: x.n }, "c")); }));
      if (!items.length) throw new Error("vacío");
      await send((o) => { (o.comidas = o.comidas || []).push(...items); }, `menú de ${d}`);
      return () => unqueue("comidas", items.map((x) => x.id));
    }, "Apuntado en Halo: llegará al abrir la app"); });
  document.querySelectorAll("[data-mw]").forEach((b) => b.onclick = () => { const v = Number(b.dataset.mw); S.menuWeek = v === 0 ? 0 : S.menuWeek + v; render(); });
  $("#mShop").onclick = openShopping;
}
function openShopping() {
  const days = menuDays().filter((d) => d >= today()), need = {};
  days.forEach((d) => MEALS.forEach(([k]) => ((S.menu[d] || {})[k] || []).forEach((x) => { need[x.id] = (need[x.id] || 0) + x.n; })));
  const have = Object.fromEntries(pantry().items.map((x) => [x.id, x.raciones]));
  const lines = Object.entries(need).map(([id, n]) => { const c = CAT.find((c) => c.id === id) || { name: id, unitsPerPack: 1, pack: "unidad", emoji: "🍽️" };
    const falta = Math.max(0, n - (have[id] || 0)), packs = Math.ceil(falta / (c.unitsPerPack || 1));
    return { c, n, have: have[id] || 0, packs }; }).sort((a, b) => b.packs - a.packs);
  const buy = lines.filter((l) => l.packs > 0);
  const text = buy.map((l) => `- ${l.packs} × ${l.c.pack || l.c.name} (${l.c.name})`).join("\n");
  sheet(`<h3>Lista de la compra · ${days.length ? `${days[0] === today() ? "de hoy" : "del " + shortDay(days[0]).toLowerCase()} al ${shortDay(days[days.length - 1]).toLowerCase()}` : "esta semana"}</h3>
    ${buy.length ? `<div class="list">${buy.map((l) => `<div class="item"><span class="icon">${l.c.emoji}</span><div class="grow"><div class="t">${l.packs} × ${esc(l.c.pack || l.c.name)}</div><div class="faint">${esc(l.c.name)} · necesitas ${fmt(l.n, 1)} raciones, tienes ${fmt(l.have, 1)}</div></div></div>`).join("")}</div>`
      : `<div class="muted">Con lo que tienes en la despensa te llega para el menú de los días que quedan.</div>`}
    ${lines.filter((l) => !l.packs).length ? `<div class="faint" style="margin-top:10px">Ya tienes: ${lines.filter((l) => !l.packs).map((l) => esc(l.c.name)).join(", ")}.</div>` : ""}
    <div class="row" style="gap:8px;margin-top:14px">${buy.length ? `<button class="btn green" id="shCopy">Copiar lista</button>` : ""}<button class="btn ghost" data-close>Cerrar</button></div>`, (m) => {
    const cb = m.querySelector("#shCopy"); if (cb) cb.onclick = async () => { try { await navigator.clipboard.writeText("Lista de la compra\n" + text); toast("Lista copiada: pégala en Notas o WhatsApp"); } catch { toast("No se pudo copiar"); } };
  });
}

// ---------- Alimentos y despensa en tabla ----------
S.foodSort = S.foodSort || "name"; S.foodFilter = "";
/** Aplica encima del catálogo los alimentos creados o editados en la web que Halo aún no ha recogido. */
function applyQueuedFoods() {
  queued("correcciones", (x) => x.tipo === "alimento").forEach((x) => {
    const v = { id: x.producto, emoji: x.emoji || "🍽️", name: x.nombre, unit: x.racion, kcal: x.kcal, protein: x.proteina_g, carbs: x.hidratos_g, fat: x.grasa_g, pack: x.paquete, unitsPerPack: x.raciones_paquete, pending: true };
    const i = CAT.findIndex((c) => c.id === x.producto);
    if (i >= 0) CAT[i] = { ...CAT[i], ...Object.fromEntries(Object.entries(v).filter(([, y]) => y != null)) }; else CAT.push(v);
  });
}
function viewAlimentos() {
  applyQueuedFoods();
  const pan = Object.fromEntries(pantry().items.map((x) => [x.id, x.raciones]));
  const use = L().uso_alimentos_30d || {};
  const q = S.foodFilter.toLowerCase();
  let rows = CAT.filter((c) => !q || c.name.toLowerCase().includes(q) || c.id.includes(q));
  const sorters = { name: (a, b) => a.name.localeCompare(b.name), kcal: (a, b) => b.kcal - a.kcal, protein: (a, b) => b.protein / Math.max(1, b.kcal) - a.protein / Math.max(1, a.kcal), pantry: (a, b) => (pan[b.id] || 0) - (pan[a.id] || 0), use: (a, b) => (use[b.id] || 0) - (use[a.id] || 0) };
  rows = rows.sort(sorters[S.foodSort] || sorters.name);
  const th = (k, l) => `<th><button class="linkbtn ${S.foodSort === k ? "on" : ""}" data-fsort="${k}">${l}${S.foodSort === k ? " ▾" : ""}</button></th>`;
  const inp = (id, k, v, w = 66, type = "number") => `<input class="tin" style="width:${w}px" type="${type}" ${type === "number" ? 'step="0.1" min="0"' : ""} data-fid="${esc(id)}" data-fk="${k}" value="${esc(v ?? "")}">`;
  return `<div class="grid"><section class="card c12" style="--accent:${C.yellow}"><h3>Tus alimentos y la despensa<span class="right"><button class="btn green small" id="fNew">+ Nuevo alimento</button></span></h3>
    <input type="search" id="fq" placeholder="Buscar…" value="${esc(S.foodFilter)}" style="max-width:320px;margin-bottom:10px">
    <div class="tablewrap"><table class="tbl edit"><thead><tr><th></th>${th("name", "Alimento")}<th>Ración</th>${th("kcal", "Kcal")}${th("protein", "Prot. g")}<th>Hid. g</th><th>Grasa g</th><th>Paquete</th><th>Rac./paq.</th>${th("pantry", "En casa")}${th("use", "Uso 30 d")}<th></th></tr></thead><tbody>
    ${rows.map((c) => `<tr data-row="${esc(c.id)}" class="${c.pending ? "pendrow" : ""}"><td>${c.emoji}</td><td>${inp(c.id, "nombre", c.name, 220, "text")}</td><td>${inp(c.id, "racion", c.unit, 110, "text")}</td>
      <td>${inp(c.id, "kcal", c.kcal)}</td><td>${inp(c.id, "proteina_g", c.protein)}</td><td>${inp(c.id, "hidratos_g", c.carbs)}</td><td>${inp(c.id, "grasa_g", c.fat)}</td>
      <td>${inp(c.id, "paquete", c.pack, 150, "text")}</td><td>${inp(c.id, "raciones_paquete", c.unitsPerPack, 56)}</td><td>${inp(c.id, "despensa", pan[c.id] ?? 0, 60)}</td>
      <td class="faint">${fmt(use[c.id] || 0, 1)}</td><td><button class="btn small green hidden" data-fsave="${esc(c.id)}">Guardar</button></td></tr>`).join("")}
    </tbody></table></div>
    <div class="faint" style="margin-top:10px">Cambia cualquier valor y pulsa «Guardar» en esa fila. Halo lo aplica al abrirse (necesita la versión 2.31 o posterior para los datos del alimento; la despensa ya funciona).</div></section></div>`;
}
function afterAlimentos() {
  const fq = $("#fq"); fq.oninput = () => { S.foodFilter = fq.value; const p = fq.selectionStart; render(); const n = $("#fq"); n.focus(); n.setSelectionRange(p, p); };
  document.querySelectorAll("[data-fsort]").forEach((b) => b.onclick = () => { S.foodSort = b.dataset.fsort; render(); });
  document.querySelectorAll("[data-fid]").forEach((i) => i.oninput = () => { const b = document.querySelector(`[data-fsave="${CSS.escape(i.dataset.fid)}"]`); b && b.classList.remove("hidden"); });
  document.querySelectorAll("[data-fsave]").forEach((b) => b.onclick = () => {
    const id = b.dataset.fsave, c = CAT.find((x) => x.id === id) || {}, v = {};
    document.querySelectorAll(`[data-fid="${CSS.escape(id)}"]`).forEach((i) => { v[i.dataset.fk] = i.type === "number" ? parseFloat(i.value) : i.value.trim(); });
    act(b, async () => {
      const items = [];
      const changed = ["nombre", "racion", "kcal", "proteina_g", "hidratos_g", "grasa_g", "paquete", "raciones_paquete"].some((k) => {
        const old = { nombre: c.name, racion: c.unit, kcal: c.kcal, proteina_g: c.protein, hidratos_g: c.carbs, grasa_g: c.fat, paquete: c.pack, raciones_paquete: c.unitsPerPack }[k];
        return String(old ?? "") !== String(v[k] ?? ""); });
      if (changed) items.push(stamp({ tipo: "alimento", producto: id, nombre: v.nombre, racion: v.racion, kcal: v.kcal, proteina_g: v.proteina_g, hidratos_g: v.hidratos_g, grasa_g: v.grasa_g, paquete: v.paquete, raciones_paquete: v.raciones_paquete, emoji: c.emoji }, "cor"));
      const pan = (pantry().items.find((x) => x.id === id) || {}).raciones ?? 0;
      if (!isNaN(v.despensa) && v.despensa !== pan) items.push(stamp({ tipo: "despensa", producto: id, raciones: v.despensa }, "cor"));
      if (!items.length) return null;
      await send((o) => { (o.correcciones = o.correcciones || []).push(...items); }, `alimento ${v.nombre}`);
      return () => unqueue("correcciones", items.map((x) => x.id));
    }, `${v.nombre}: guardado`); });
  $("#fNew").onclick = () => sheet(`<h3>Nuevo alimento</h3><div class="formgrid">
      <label><span class="label">Nombre</span><input id="nN" type="text" placeholder="Pan de molde integral"></label>
      <label><span class="label">Ración</span><input id="nR" type="text" placeholder="2 rebanadas (60 g)"></label>
      <label><span class="label">Emoji</span><input id="nE" type="text" value="🍽️"></label>
      <label><span class="label">Kcal</span><input id="nK" type="number" step="1"></label>
      <label><span class="label">Proteína g</span><input id="nP" type="number" step="0.1"></label>
      <label><span class="label">Hidratos g</span><input id="nH" type="number" step="0.1"></label>
      <label><span class="label">Grasa g</span><input id="nG" type="number" step="0.1"></label>
      <label><span class="label">Paquete</span><input id="nPq" type="text" placeholder="bolsa de 450 g"></label>
      <label><span class="label">Raciones por paquete</span><input id="nRp" type="number" step="0.5" value="1"></label></div>
      <div class="row" style="gap:8px;margin-top:14px"><button class="btn green" id="nSave">Guardar</button><button class="btn ghost" data-close>Cancelar</button></div>`, (m, close) => {
    m.querySelector("#nSave").onclick = () => {
      const g = (id) => m.querySelector(id).value.trim(), n = (id) => parseFloat(m.querySelector(id).value);
      if (!g("#nN") || isNaN(n("#nK"))) return toast("Pon al menos el nombre y las kcal");
      const id = "web-" + g("#nN").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 30);
      close();
      act(null, async () => { const it = await fixItem({ tipo: "alimento", producto: id, nombre: g("#nN"), racion: g("#nR") || "ración", emoji: g("#nE") || "🍽️", kcal: n("#nK"), proteina_g: n("#nP") || 0, hidratos_g: n("#nH") || 0, grasa_g: n("#nG") || 0, paquete: g("#nPq") || "paquete", raciones_paquete: n("#nRp") || 1 }, "alimento"); return () => unqueue("correcciones", it.id); }, `${g("#nN")}: se añadirá a Halo`);
    };
  });
}

function render() {
  charts.splice(0).forEach((c) => c.destroy());
  const root = $("#app");
  if (!S.token || (S.error && !S.latest)) {
    root.innerHTML = viewLogin();
    const save = async () => { const v = $("#tok").value.trim(); if (!v) return; S.token = v; store.set("halo.token", v); await load(); if (S.error) { store.set("halo.token", null); S.token = null; render(); } };
    $("#tokSave").onclick = save; $("#tok").onkeydown = (e) => { if (e.key === "Enter") save(); };
    return;
  }
  const g = generated(), age = g ? (Date.now() - g) / 60000 : null;
  const hour = new Date().getHours();
  const hello = hour < 14 ? "Buenos días" : hour < 21 ? "Buenas tardes" : "Buenas noches";
  const title = TITLES[S.tab] || `${hello}, Angel`;
  const nav = TABS.map(([id, label]) => `<button data-tab="${id}" class="${S.tab === id ? "on" : ""}">${I[id]}<span>${label}</span></button>`).join("");
  let body;
  if (!S.latest) body = `<div class="grid">${[8, 4, 4, 4, 4].map((c) => `<div class="c${c} skeleton" style="height:${c === 8 ? 260 : 200}px"></div>`).join("")}</div>`;
  else body = VIEWS[S.tab][0]();
  const still = S._shownTab === S.tab && !!S.latest; S._shownTab = S.latest ? S.tab : null;
  root.innerHTML = `<div class="app${still ? " still" : ""}">
    <aside class="side"><div class="brand"><img src="apple-touch-icon.png" alt=""><div><b>Halo</b><small>web</small></div></div><nav class="nav">${nav}</nav>
      <div class="foot">Conectado con tu app Halo</div></aside>
    <main class="main"><div class="top"><div><div class="kicker">${esc(dayName(new Date()))}</div><h1>${esc(title)}</h1></div>
      <div class="sync">${S.loading ? "Actualizando…" : g ? `<span class="dot ${age > 360 ? "stale" : age > 30 ? "old" : ""}"></span>Datos de Halo ${age < 2 ? "ahora mismo" : age < 60 ? `hace ${Math.round(age)} min` : age < 1440 ? `hace ${Math.round(age / 60)} h` : `del ${g.toLocaleDateString("es-ES")}`}` : ""}
      <button class="btn ghost small" id="refresh" title="Actualizar">↻</button><button class="btn ghost small themebtn" id="themeBtn" title="${themeNow() === "light" ? "Pasar a modo oscuro" : "Pasar a modo claro"} (T)">${themeNow() === "light" ? I.moon : I.sun}</button><button class="btn ghost small gear" data-tab="ajustes" title="Ajustes">${I.ajustes}</button></div></div>
      ${age > 360 ? `<div class="card" style="--accent:${C.yellow};margin-bottom:16px;padding:12px 16px"><span style="color:${C.yellow}">Abre Halo en el iPhone para traer los datos nuevos de Garmin.</span></div>` : ""}
      ${body}</main>
    <nav class="tabbar">${TABS.filter(([id]) => id !== "ajustes").map(([id, label]) => `<button data-tab="${id}" class="${S.tab === id ? "on" : ""}">${I[id]}<span>${label}</span></button>`).join("")}</nav></div>`;
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; S.runId = null; S.comparing = false; S.selectMode = false; store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 }); });
  document.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { S.tab = b.dataset.go; store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 }); });
  document.querySelectorAll("[data-htog]").forEach((b) => b.onclick = () => toggleHabit(b.dataset.htog, b));
  document.querySelectorAll("[data-rest]").forEach((b) => b.onclick = () => toggleRest(b.dataset.rest, b));
  const qw = $("#qaWeight"); if (qw) qw.onclick = openWeight;
  const tb = $("#themeBtn"); if (tb) tb.onclick = () => setTheme(themeNow() === "light" ? "dark" : "light");
  const rf = $("#refresh"); if (rf) rf.onclick = async () => {
    await load();
    const g = generated(), age = g ? (Date.now() - g) / 60000 : null;
    if (age != null && age > 10) toast(`Ya tienes lo último que ha subido Halo (hace ${age < 60 ? Math.round(age) + " min" : Math.round(age / 60) + " h"}). Para datos nuevos, abre Halo en el iPhone y desliza hacia abajo.`);
    else toast("Al día con Halo");
  };
  if (S.latest) { VIEWS[S.tab][1](); animateNumbers(); }
}

// Los números se animan al cambiar (como en COROS); la primera vez suben desde 0.
const _shown = {};
function animateNumbers() {
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelectorAll("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count), dec = Number(el.dataset.dec || 0), key = el.dataset.key;
    if (el.dataset.count === "" || isNaN(to)) return;
    const from = key && _shown[key] != null ? _shown[key] : 0;
    if (key) _shown[key] = to;
    if (reduce || from === to) return;
    const t0 = performance.now(), dur = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(from + (to - from) * e, dec); if (k < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = fmt(to, dec); };
    requestAnimationFrame(step);
  });
}

applyTheme(false);
if (darkMQ) darkMQ.addEventListener("change", () => { if (themePref() === "auto") applyTheme(true); });
render();
load().then(() => { const mh = location.hash.match(/^#carrera\/(\d+)/); if (mh) openRun(mh[1]); });
// Atajos de teclado (en el ordenador): 1-9 pestañas, R actualizar, P pesarme, ? ayuda.
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector(".modal")) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) return;
  const n = Number(e.key);
  if (n >= 1 && n <= TABS.length) { S.tab = TABS[n - 1][0]; S.runId = null; S.comparing = false; store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 }); return; }
  if (e.key === "r") { const b = $("#refresh"); b && b.click(); }
  else if (e.key === "p") openWeight();
  else if (e.key === "t") setTheme(themeNow() === "light" ? "dark" : "light");
  else if (e.key === "?") sheet(`<h3>Atajos de teclado</h3><div class="stack">${TABS.map(([, l], i) => `<div class="row between"><span>${esc(l)}</span><kbd>${i + 1}</kbd></div>`).join("")}
    <div class="row between"><span>Actualizar datos</span><kbd>R</kbd></div><div class="row between"><span>Apuntar pesada</span><kbd>P</kbd></div><div class="row between"><span>Modo claro / oscuro</span><kbd>T</kbd></div></div>
    <button class="btn" style="margin-top:14px;width:100%" data-close>Cerrar</button>`);
});
// Se actualiza sola cada 5 minutos y al volver a la pestaña.
setInterval(() => S.token && load(true), 5 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.token && (!S.loadedAt || Date.now() - S.loadedAt > 60000)) load(true); });
})();
