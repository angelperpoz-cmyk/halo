/* Halo web — lee y escribe en tu repositorio privado halo-datos (el mismo que usa la app). */
(() => {
"use strict";

const REPO = "angelperpoz-cmyk/halo-datos";
const API = "https://api.github.com/repos/" + REPO + "/contents/";
const GOALS = { kcal: 2180, protein: 110, carbs: 250, fat: 70, steps: 10000, weight: 85, sleep: 8 };
const CAT = window.HALO_CATALOG || [];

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

const C = { orange: "#ff6a2b", green: "#40db80", yellow: "#ffc733", red: "#ff5454", cyan: "#36d6f0", blue: "#4073ff", purple: "#9e80ff", dim: "rgba(242,245,251,.58)", line: "rgba(255,255,255,.07)" };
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
    S.entrada = JSON.parse(b64dec(ent.content));
    S.sha = ent.sha;
    S.error = null; S.loadedAt = new Date();
  } catch (e) {
    S.error = e.status === 401 ? "La clave no es válida o ha caducado." : e.status === 404 ? "La clave no tiene acceso a halo-datos." : "No he podido conectar con GitHub.";
  }
  S.loading = false; render();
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

function toast(msg) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}

// ---------- Datos derivados ----------
const L = () => S.latest || {};
const today = () => ymd(new Date());
const webPending = (key, pred = () => true) => ((S.entrada || {})[key] || []).filter((x) => x.origen === "web" && pred(x));
const generated = () => L().generado ? new Date(L().generado) : null;

function foodToday() {
  const c = (L().hoy || {}).comida || {};
  const logged = (L().fecha === today() ? c.apuntado_en_halo : []) || [];
  const loggedKeys = new Set(logged.map((x) => `${x.nombre}|${x.hora}`));
  const pend = webPending("comidas", (x) => x.fecha && x.fecha.startsWith(today())).filter((x) => {
    const d = new Date(x.fecha), h = `${d.getHours()}:${pad(d.getMinutes())}`;
    return !loggedKeys.has(`${x.nombre}|${h}`) && !(generated() && generated() > new Date(new Date(x.fecha).getTime() + 30 * 60000) && logged.some((l) => l.nombre === x.nombre));
  });
  const base = L().fecha === today() ? c : {};
  const sum = (k1, k2) => (base[k1] || 0) + pend.reduce((a, x) => a + (x[k2] || 0), 0);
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
    <circle cx="84" cy="84" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * arc} ${c}" transform="rotate(135 84 84)"/>
    <circle cx="84" cy="84" r="${r}" fill="none" stroke="url(#g${label})" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c * arc * frac} ${c}" transform="rotate(135 84 84)" style="transition:stroke-dasharray .8s"/>
  </svg><div class="center"><div class="num">${value == null ? "—" : fmt(value)}</div><div class="label" style="color:${color}">${esc(sub || "")}</div></div></div>`;
}
const ring = (frac, color, size = 64, stroke = 8, inner = "") => {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac));
  return `<div style="position:relative;width:${size}px;height:${size}px;flex:none"><svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><div style="position:absolute;inset:0;display:grid;place-items:center;font-size:12px;font-weight:800">${inner}</div></div>`;
};
const bar = (frac, color) => `<div class="bar"><i style="width:${Math.max(0, Math.min(1, frac)) * 100}%;--c:${color}"></i></div>`;
const card = (cls, title, accent, body, right = "") => `<section class="card ${cls}" style="--accent:${accent}"><h3>${esc(title)}${right ? `<span class="right">${right}</span>` : ""}</h3>${body}</section>`;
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
  Chart.defaults.plugins.tooltip.backgroundColor = "#18233c"; Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 10; Chart.defaults.maintainAspectRatio = false;
}

// ---------- Iconos ----------
const I = {
  hoy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 12l5-5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  sueno: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>',
  carrera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="14" cy="4" r="2"/><path d="M6 20l4-6 3 2 1 5M10 14l1-5 4 2 3 1M11 9l-3 2-2 3"/></svg>',
  fuerza: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/></svg>',
  dieta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 1-3 3-3 6s1 4 3 4v8"/></svg>',
  turnos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};
const TABS = [["hoy", "Hoy"], ["sueno", "Sueño"], ["carrera", "Carrera"], ["fuerza", "Fuerza"], ["dieta", "Dieta"], ["turnos", "Turnos"], ["ajustes", "Ajustes"]];

// ---------- Vistas ----------
function viewHoy() {
  const d = L(), h = d.hoy || {}, n = (d.sueno_7_noches || []).slice(-1)[0] || {};
  const isToday = d.fecha === today();
  const f = foodToday(), g = goals();
  const map = shiftsMap(), t0 = map[today()], t1 = map[ymd(addDays(new Date(), 1))];
  const rc = readinessColor(h.recuperacion);
  const sem = d.semana || {}, forma = d.forma || {};
  const habitsDone = new Set([...(h.habitos_marcados || []), ...webPending("habitos", (x) => x.fecha === today()).map((x) => x.habito)]);
  const wd = new Date().getDay();
  const habits = [["creatina", "Creatina con el café", "☕️"], ...(wd === 3 ? [["pesada", "Pesada en ayunas", "⚖️"]] : []), ["magnesio", "Magnesio (2 cápsulas)", "💊"], ["dormir", "En la cama a su hora", "🛏️"]];
  const shiftLine = (t, label) => t && !t.cleared ? `<div class="row"><span class="chip" style="background:${shiftColor(t.abrev, typeIndex(t.abrev))}">${esc(t.abrev)}</span><div><div class="label">${label}</div><b>${t.trabaja ? esc(`${t.inicio || ""}–${t.fin || ""}`) : esc(t.turno)}</b>${t.pending || t.editing ? ' <span class="pending">· pendiente</span>' : ""}</div></div>` : `<div class="row"><span class="chip" style="background:#3a4560;color:#fff">–</span><div><div class="label">${label}</div><b class="muted">Sin turno</b></div></div>`;
  const plan = (arr) => (arr || []).length ? arr.map((p) => `<div class="row"><span class="icon">${/fuerza|pecho|espalda|pierna|hombro|b[ií]ceps|tr[ií]ceps/i.test(p) ? "🏋️" : "🏃"}</span><b>${esc(cleanName(p))}</b></div>`).join("") : `<div class="muted">${[0, 3].includes(new Date().getDay()) ? "Descanso" : "Nada programado en Garmin"}</div>`;
  const tray = d.trayecto && d.trayecto.minutos ? `<div class="row"><span class="icon">${d.trayecto.modo === "andando" ? "🚶" : "🚗"}</span><div><div class="label">Trayecto al trabajo</div><b>${fmt(d.trayecto.minutos)} min ${d.trayecto.modo === "andando" ? "andando" : "en coche"}</b></div></div>` : "";

  return `<div class="grid">
    <section class="card hero c8" style="--accent:${rc};--glow:${rc}22"><h3>Recuperación${!isToday ? `<span class="right pending">datos del ${esc(d.fecha)}</span>` : ""}</h3>
      <div class="row wrap" style="gap:22px;align-items:center">
        ${gauge(h.recuperacion, 100, rc, "r", ES.level[h.recuperacion_nivel] || "")}
        <div class="tiles" style="flex:1;min-width:260px">
          ${tile("Body Battery", fmt(h.body_battery), "", C.cyan, h.body_battery_al_despertar ? `${h.body_battery_al_despertar} al despertar` : "")}
          ${tile("Sueño", hm(n.horas), "", C.purple, `nota ${fmt(n.puntuacion)}${n.siesta_min ? ` · siesta ${n.siesta_min}′` : ""}`)}
          ${tile("VFC", ES.hrv[(d.vfc || {}).estado] || "—", "", (d.vfc || {}).estado === "BALANCED" ? C.green : C.red, (d.vfc || {}).anoche_ms ? `${d.vfc.anoche_ms} ms anoche` : "")}
          ${tile("FC reposo", fmt(h.fc_reposo), " ppm", C.red, "")}
          ${tile("Estrés medio", fmt(h.estres_medio), "", h.estres_medio > 40 ? C.orange : C.green, h.estres_medio > 40 ? "algo alto" : "bajo")}
          ${tile("Gastado", fmt(h.kcal_gastadas), " kcal", C.orange, `${fmt(h.kcal_activas)} activas`)}
        </div>
      </div></section>

    ${card("c4", "Pasos", C.orange, `<div class="row" style="gap:18px">${ring((h.pasos || 0) / (h.objetivo_pasos || GOALS.steps), C.orange, 96, 11, `<span class="num" style="font-size:15px">${Math.round(100 * (h.pasos || 0) / (h.objetivo_pasos || GOALS.steps))}%</span>`)}
      <div><div class="num big">${fmt(h.pasos)}</div><div class="label">de ${fmt(h.objetivo_pasos || GOALS.steps)} · ${fmt(h.kcal_activas)} kcal activas</div></div></div>
      <div class="chart short" style="margin-top:12px"><canvas id="chSteps"></canvas></div>`)}

    ${card("c4", "Hoy", C.orange, `<div class="stack">${shiftLine(t0, "Turno")}${plan(h.plan_hoy)}</div>`)}
    ${card("c4", "Mañana · " + dayName(addDays(new Date(), 1), { weekday: "long", day: "numeric" }), C.yellow, `<div class="stack">${shiftLine(t1, "Turno")}${plan(h.plan_manana)}${tray}</div>`)}
    ${card("c4", "Comida de hoy", C.green, `<div class="row" style="gap:16px">${ring(f.kcal / g.kcal, C.green, 96, 11, `<span class="num" style="font-size:15px">${fmt(Math.max(0, g.kcal - f.kcal))}</span>`)}
      <div style="flex:1"><div class="num mid">${fmt(f.kcal)}<span class="unit">/ ${fmt(g.kcal)} kcal</span></div><div class="label">${fmt(Math.max(0, g.kcal - f.kcal))} kcal te quedan</div>
      <div style="margin-top:10px" class="label">Proteína ${fmt(f.protein)} / ${fmt(g.protein)} g</div>${bar(f.protein / g.protein, C.cyan)}</div></div>
      ${f.pend.length ? `<div class="pending" style="margin-top:10px">${f.pend.length} apuntado${f.pend.length > 1 ? "s" : ""} en la web, pendiente de que abras Halo</div>` : ""}
      <button class="btn green small" style="margin-top:12px" data-go="dieta">Apuntar comida</button>`)}

    ${card("c4", "Hábitos de hoy", C.green, `<div class="list">${[
      ...habits.map(([id, title, e]) => [id, title, e, habitsDone.has(id), false]),
      ["proteina", `Proteína ≥ ${g.protein} g`, "🍗", f.protein >= g.protein, true],
      ["pasos", `${fmt(h.objetivo_pasos || GOALS.steps)} pasos`, "🚶", (h.pasos || 0) >= (h.objetivo_pasos || GOALS.steps), true],
    ].map(([id, title, e, on, auto]) => `<div class="item"><span class="icon">${e}</span><div class="grow t">${esc(title)}</div>
      ${on ? `<span class="pill" style="color:${C.green}">✓ Hecho</span>` : auto ? `<span class="faint">automático</span>` : `<button class="btn ghost small" data-habit="${id}">Marcar</button>`}</div>`).join("")}</div>`)}

    ${card("c4", "Tu semana", C.orange, `<div class="stack">
      ${(sem.lo_mejor || []).map((x) => `<div class="row"><span style="color:${C.green}">●</span>${esc(cap(x))}</div>`).join("")}
      ${(sem.para_mejorar || []).length ? `<div class="label" style="margin-top:4px">SIGUIENTE PASO</div>` : ""}
      ${(sem.para_mejorar || []).slice(0, 3).map((x) => `<div class="row"><span style="color:${C.yellow}">→</span>${esc(cap(x))}</div>`).join("")}</div>`)}

    ${card("c4", "Forma física", C.cyan, `<div class="tiles">
      ${tile("Fitness (CTL)", fmt(forma.fitness_ctl, 1), "", C.cyan)}
      ${tile("Fatiga (ATL)", fmt(forma.fatiga_atl, 1), "", C.orange)}
      ${tile("Forma (TSB)", (forma.forma_tsb > 0 ? "+" : "") + fmt(forma.forma_tsb, 1), "", forma.forma_tsb >= -10 ? C.green : C.yellow)}
      ${tile("VO2 máx", fmt(d.vo2max, 1), "", C.purple)}</div>
      <div class="faint" style="margin-top:10px">Forma entre −10 y +5: entrenas bien sin acumular fatiga.</div>`)}
  </div>`;
}

function afterHoy() {
  const d = L(), steps = d.pasos_7d || [];
  chart("chSteps", { type: "bar", data: { labels: steps.map((x) => parseYmd(x.fecha).toLocaleDateString("es-ES", { weekday: "narrow" })), datasets: [{ data: steps.map((x) => x.pasos), backgroundColor: steps.map((x) => x.fecha === today() ? C.orange : "rgba(255,106,43,.35)"), borderRadius: 6 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { display: false } } } });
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
      ${v.anoche_ms && v.rango_bajo ? `<div style="position:absolute;top:-3px;width:4px;height:20px;border-radius:3px;background:#fff;left:${Math.max(0, Math.min(100, ((v.anoche_ms - (v.rango_bajo - 25)) / ((v.rango_alto + 15) - (v.rango_bajo - 25))) * 100))}%"></div>` : ""}</div>
      <div class="faint" style="margin-top:8px">${esc(ES.hrv[v.estado] || "")}: ${v.estado === "BALANCED" ? "tu sistema nervioso está recuperado." : "prioriza dormir bien y entrenos suaves hasta que vuelva a tu rango."}</div></div></div>`)}
    ${card("c6", "Horarios", C.blue, `<div class="list">${nights.slice().reverse().map((x) => `<div class="item"><div class="grow"><div class="t">${dayName(parseYmd(x.noche), { weekday: "short", day: "numeric" })}</div><div class="faint">${esc(x.inicio)} → ${esc(x.fin)}${x.siesta_min ? ` · siesta ${x.siesta_min}′` : ""}</div></div><b>${hm(x.horas)}</b><span class="pill" style="color:${x.puntuacion >= 80 ? C.green : x.puntuacion >= 60 ? C.yellow : C.red}">${fmt(x.puntuacion)}</span></div>`).join("")}</div>`)}
  </div>`;
}
function afterSueno() {
  const nights = L().sueno_7_noches || [];
  const ds = (k, label, color) => ({ label, data: nights.map((x) => (x[k] || 0) / 60), backgroundColor: color, borderRadius: 4, stack: "s" });
  chart("chSleep", { type: "bar", data: { labels: nights.map((x) => parseYmd(x.noche).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" })),
    datasets: [ds("profundo_min", "Profundo", "#5b6bff"), ds("rem_min", "REM", C.purple), ds("ligero_min", "Ligero", "#7fb2ff"), ds("despierto_min", "Despierto", C.orange), ds("siesta_min", "Siesta", C.yellow)] },
    options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { callback: (v) => v + " h" } } },
      plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${hm(c.raw)}` } } } } });
}

function runsList() { return (L().actividades_28d || []).filter((a) => /running|treadmill/.test(a.tipo || "")); }
function viewCarrera() {
  const runs = runsList(), shoes = (L().zapatillas || []).filter((z) => z.activa), pred = L().predicciones || {};
  const km = runs.reduce((a, r) => a + (r.km || 0), 0);
  const z2 = runs.filter((r) => r.fc_media >= 138 && r.fc_media <= 158).length;
  return `<div class="grid">
    ${card("c4 hero", "Últimas 4 semanas", C.cyan, `<div class="num big">${fmt(km, 1)}<span class="unit">km</span></div><div class="label">${runs.length} carreras · ${z2} en zona 2</div>
      <div class="tiles" style="margin-top:14px">${tile("VO2 máx", fmt(L().vo2max, 1), "", C.purple)}${tile("Ritmo medio", paceStr(runs.length ? runs.reduce((a, r) => a + (paceSec(r.ritmo_min_km) || 0), 0) / runs.length : null), "/km", C.cyan)}</div>`)}
    ${card("c8", "Km por semana", C.cyan, `<div class="chart"><canvas id="chKm"></canvas></div>`)}
    ${card("c7", "Carreras", C.cyan, runs.length ? `<div class="list">${runs.map((r) => {
      const d = new Date(r.inicio), inZ2 = r.fc_media >= 138 && r.fc_media <= 158;
      return `<div class="item"><span class="icon">🏃</span><div class="grow"><div class="t">${esc(cleanName(r.nombre))}</div><div class="faint">${dayName(d, { weekday: "short", day: "numeric", month: "short" })} · ${fmt(r.duracion_min)}′ · TE ${fmt(r.efecto_aerobico, 1)}</div></div>
        <div style="text-align:right"><div class="num" style="font-size:18px">${fmt(r.km, 2)} km</div><div class="faint">${esc(r.ritmo_min_km)} /km · <span style="color:${inZ2 ? C.green : C.yellow}">${fmt(r.fc_media)} ppm</span></div></div></div>`;
    }).join("")}</div>` : `<div class="empty">Sin carreras en las últimas 4 semanas.</div>`)}
    <div class="c5 stack" style="gap:16px">
      ${card("", "Eficiencia aeróbica", C.green, `<div class="chart short"><canvas id="chEff"></canvas></div><div class="faint">Ritmo de cada rodaje llevado a 150 ppm. Más arriba = más rápido con el mismo pulso.</div>`)}
      ${card("", "Zapatillas", C.orange, shoes.length ? shoes.map((z) => `<div style="margin-bottom:12px"><div class="row between"><b>${esc(z.nombre)}</b><span class="muted">${fmt(z.km, 1)} / ${fmt(z.max_km)} km</span></div>${bar(z.km / (z.max_km || 700), z.km / (z.max_km || 700) > .85 ? C.red : C.orange)}</div>`).join("") : `<div class="muted">Sin zapatillas activas.</div>`)}
      ${card("", "Predicciones de carrera", C.purple, `<div class="tiles">${Object.entries(pred).map(([k, v]) => tile(k, esc(v), "", C.purple)).join("")}</div>`)}
    </div>
  </div>`;
}
function afterCarrera() {
  const runs = runsList().slice().reverse();
  const weeks = {};
  runs.forEach((r) => { const d = new Date(r.inicio), m = addDays(d, -((d.getDay() + 6) % 7)); const k = ymd(m); weeks[k] = (weeks[k] || 0) + r.km; });
  const keys = [0, 1, 2, 3].map((i) => ymd(addDays(new Date(), -((new Date().getDay() + 6) % 7) - 7 * (3 - i))));
  chart("chKm", { type: "bar", data: { labels: keys.map((k) => "Sem. " + parseYmd(k).toLocaleDateString("es-ES", { day: "numeric", month: "short" })), datasets: [{ data: keys.map((k) => +(weeks[k] || 0).toFixed(1)), backgroundColor: keys.map((k, i) => i === 3 ? C.cyan : "rgba(54,214,240,.35)"), borderRadius: 8 }] },
    options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => v + " km" } } } } });
  const eff = runs.filter((r) => r.fc_media >= 128 && r.fc_media <= 168 && r.km >= 3).map((r) => ({ x: new Date(r.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" }), y: paceSec(r.ritmo_min_km) * r.fc_media / 150 }));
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
      const last = muscles[g], days = last ? Math.floor((new Date() - new Date(last)) / 864e5) : null;
      const color = days == null ? C.dim : days < 2 ? C.yellow : C.green;
      return tile(g, days == null ? "—" : days === 0 ? "Hoy" : days === 1 ? "Ayer" : `Hace ${days} d`, "", color);
    }).join("")}</div><div class="faint" style="margin-top:10px">Verde = listo (48 h o más). Amarillo = entrenado hace menos de 2 días.</div>`)}
    ${card("c7", "Sesiones (4 semanas)", C.orange, acts.length ? `<div class="list">${acts.map((a) => `<div class="item"><span class="icon">🏋️</span><div class="grow"><div class="t">${esc(cleanName(a.nombre))}</div><div class="faint">${dayName(new Date(a.inicio), { weekday: "short", day: "numeric", month: "short" })} · ${fmt(a.duracion_min)}′ · FC ${fmt(a.fc_media)}</div></div><span class="pill">carga ${fmt(a.carga_ajustada)}</span></div>`).join("")}</div>` : `<div class="empty">Sin sesiones de fuerza recientes.</div>`)}
    ${card("c5", "Apuntar peso del gimnasio", C.green, acts.length ? `<div class="stack">
      <label class="label">Sesión</label><select id="gymAct">${acts.map((a) => `<option value="${a.id}">${esc(cleanName(a.nombre))} · ${new Date(a.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</option>`).join("")}</select>
      <label class="label">Ejercicio</label><input type="text" id="gymEx" placeholder="p. ej. Press banca" list="exList"><datalist id="exList">${[...new Set(prog.map((p) => p.ejercicio))].map((e) => `<option value="${esc(e)}">`).join("")}</datalist>
      <label class="label">Peso (kg)</label><input type="number" id="gymKg" step="0.5" min="0" placeholder="20">
      <button class="btn green" id="gymSave">Guardar en Halo</button></div>` : `<div class="muted">Cuando tengas sesiones de fuerza podrás apuntar aquí los pesos.</div>`)}
    ${prog.length ? card("c12", "Progresión de pesos", C.green, `<div class="chart"><canvas id="chProg"></canvas></div>`) : ""}
  </div>`;
}
function afterFuerza() {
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
  const burn = (d.hoy || {}).kcal_gastadas;
  const macro = (label, v, goal, color) => `<div><div class="row between"><span class="label">${label}</span><span><b>${fmt(v)}</b><span class="faint"> / ${fmt(goal)} g</span></span></div>${bar(v / goal, color)}</div>`;
  const entries = [...f.logged.map((x) => ({ ...x, pend: false })), ...f.pend.map((x) => { const t = new Date(x.fecha); return { nombre: x.nombre, kcal: x.kcal, proteina_g: x.proteina_g, hora: `${t.getHours()}:${pad(t.getMinutes())}`, pend: true }; })]
    .sort((a, b) => (a.hora || "").padStart(5, "0").localeCompare((b.hora || "").padStart(5, "0")));
  return `<div class="grid">
    ${card("c4 hero", "Hoy", C.green, `<div class="row" style="gap:18px">${ring(f.kcal / g.kcal, C.green, 116, 13, `<div style="text-align:center"><div class="num" style="font-size:22px">${fmt(f.kcal)}</div><div class="faint">/ ${fmt(g.kcal)}</div></div>`)}
      <div><div class="label">Te quedan</div><div class="num big" style="color:${left >= 0 ? C.green : C.red}">${fmt(Math.abs(left))}<span class="unit">kcal${left < 0 ? " de más" : ""}</span></div>
      ${burn ? `<div class="label" style="margin-top:6px">Balance con Garmin: <b style="color:${f.kcal - burn < 0 ? C.green : C.yellow}">${f.kcal - burn > 0 ? "+" : ""}${fmt(f.kcal - burn)} kcal</b></div>` : ""}</div></div>
      <div class="stack" style="margin-top:16px">${macro("Proteína", f.protein, g.protein, C.cyan)}${macro("Hidratos", f.carbs, g.carbs, C.orange)}${macro("Grasa", f.fat, g.fat, C.yellow)}</div>
      <button class="btn ghost" style="width:100%;margin-top:14px" id="closeDay">Cerrar el día y ver previsión</button>`)}

    ${card("c8", "Apuntar comida", C.orange, `<div class="row" style="gap:10px;margin-bottom:12px"><input type="search" id="foodQ" placeholder="Buscar en tu despensa…" value="${esc(S.foodQuery)}"><button class="btn ghost" id="customFood" style="white-space:nowrap">+ Otra cosa</button></div>
      <div class="foodgrid">${cat.map((c) => `<button class="food" data-food="${esc(c.id)}"><div class="e">${c.emoji}</div><div class="n">${esc(c.name)}</div><div class="m">${esc(c.unit)} · ${fmt(c.kcal)} kcal · ${fmt(c.protein, 1)} g</div></button>`).join("") || `<div class="empty">Nada con «${esc(S.foodQuery)}». Usa «+ Otra cosa».</div>`}</div>`)}

    ${card("c6", "Apuntado hoy", C.green, entries.length ? `<div class="list">${entries.map((e) => `<div class="item"><span class="faint" style="width:42px">${esc(e.hora || "")}</span><div class="grow t">${esc(e.nombre)}</div>${e.pend ? '<span class="pending">pendiente</span>' : ""}<b class="num">${fmt(e.kcal)}</b><span class="faint" style="width:40px;text-align:right">${fmt(e.proteina_g)} g</span></div>`).join("")}</div>
      ${f.pend.length ? `<div class="faint" style="margin-top:10px">«Pendiente» = guardado; aparecerá en Halo (y en Apple Salud) la próxima vez que abras la app.</div>` : ""}` : `<div class="empty">Aún no hay nada apuntado hoy.</div>`)}
    ${card("c6", "Comido vs gastado (7 días)", C.orange, `<div class="chart"><canvas id="chFood"></canvas></div>`)}
    ${card("c8", "Peso", C.cyan, `<div class="row wrap between" style="margin-bottom:8px"><div class="row" style="gap:22px">
        <div><div class="label">Última pesada</div><div class="num mid">${fmt((d.peso || []).slice(-1)[0]?.kg, 1)}<span class="unit">kg</span></div></div>
        <div><div class="label">Tendencia</div><div class="num mid" style="color:${C.cyan}">${tr ? fmt(tr.current, 1) : "—"}<span class="unit">kg</span></div></div>
        <div><div class="label">Objetivo</div><div class="num mid" style="color:${C.green}">${fmt(d.objetivo_peso_kg || GOALS.weight)}<span class="unit">kg</span></div></div></div>
        <div class="row" style="gap:8px"><input type="number" id="wKg" step="0.1" placeholder="kg" style="width:110px"><button class="btn" id="wSave">Pesarme</button></div></div>
      <div class="chart"><canvas id="chWeight"></canvas></div><div class="faint">La pesada se guarda en Garmin cuando Halo la recoge (versión 2.4 o posterior).</div>`)}
    ${card("c4", "Si todos los días fueran como hoy", C.cyan, projection(f, burn, tr))}
  </div>`;
}
function projection(f, burn, tr) {
  if (!burn || !tr) return `<div class="muted">Faltan datos de gasto o de peso.</div>`;
  const bal = f.kcal - burn, w = S.weeks;
  const a = tr.current + bal * w * 7 / 7700, b = tr.current + (f.kcal - burn * 0.85) * w * 7 / 7700;
  return `<div class="seg" style="margin-bottom:12px">${[2, 4, 8, 12].map((x) => `<button data-weeks="${x}" class="${x === w ? "on" : ""}">${x} sem</button>`).join("")}</div>
    <div class="num big" style="color:${C.cyan}">${fmt(Math.min(a, b), 1)}–${fmt(Math.max(a, b), 1)}<span class="unit">kg</span></div>
    <div class="label" style="margin-top:6px">Balance de hoy: <b>${bal > 0 ? "+" : ""}${fmt(bal)} kcal</b> (comido ${fmt(f.kcal)} · gastado ${fmt(burn)})</div>
    <div style="margin-top:10px;color:${bal < -1000 ? C.yellow : bal < -250 ? C.green : C.dim}">${bal < -1000 ? "Déficit muy grande: cuesta mantenerlo y puede comerte músculo. Lo ideal, 300–600 kcal." : bal < -250 ? "Buen ritmo y sostenible. Mantén la proteína alta." : bal < 0 ? "Déficit pequeño: bajarás despacio." : "Hoy estás por encima del gasto."}</div>
    <div class="faint" style="margin-top:8px">7.700 kcal ≈ 1 kg. Horquilla por si Garmin cuenta de más el gasto.</div>`;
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
  const cd = $("#closeDay"); if (cd) cd.onclick = () => { const el = document.querySelector("[data-weeks]"); el && el.scrollIntoView({ behavior: "smooth", block: "center" }); };
  document.querySelectorAll("[data-weeks]").forEach((b) => b.onclick = () => { S.weeks = Number(b.dataset.weeks); render(); });
  const ws = $("#wSave");
  if (ws) ws.onclick = async () => {
    const kg = parseFloat(($("#wKg").value || "").replace(",", "."));
    if (!(kg > 30 && kg < 250)) return toast("Escribe tu peso en kg");
    ws.disabled = true;
    try { await send((o) => { (o.pesadas = o.pesadas || []).push({ id: uid("peso"), kg, fecha: nowISO(), origen: "web", creado: new Date().toISOString() }); }, `pesada ${kg} kg`); toast(`Pesada de ${fmt(kg, 1)} kg guardada. Halo la sube a Garmin.`); $("#wKg").value = ""; }
    catch { toast("No se pudo guardar."); }
    ws.disabled = false;
  };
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
  const pend = ["comidas", "pesos_gym", "habitos", "turnos", "pesadas"].reduce((a, k) => a + webPending(k, (x) => !g || !x.creado || new Date(x.creado) > g).length, 0);
  return `<div class="grid">
    ${card("c6", "Conexión", C.green, `<div class="stack"><div class="row"><span class="dot"></span><b>Conectado a tus datos de Halo</b></div>
      <div class="muted">Última sincronización de la app: ${g ? dayName(g, { weekday: "long", day: "numeric", month: "long" }) + ", " + g.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—"} · Halo ${esc(L().version || "")}</div>
      <div class="muted">${pend ? `${pend} cosa${pend > 1 ? "s" : ""} apuntada${pend > 1 ? "s" : ""} aquí, esperando a que abras Halo.` : "No hay nada pendiente de enviar a la app."}</div>
      <div class="row" style="gap:10px;margin-top:6px"><button class="btn ghost" id="reload">Actualizar ahora</button><button class="btn ghost" id="logout">Quitar la clave de este navegador</button></div></div>`)}
    ${card("c6", "Cómo funciona", C.orange, `<div class="stack muted">
      <div>• Halo (en tu iPhone) sube tus datos cada vez que la abres o se actualiza en segundo plano.</div>
      <div>• Esta web los lee de tu repositorio privado. Lo que apuntas aquí (comida, pesadas, pesos del gimnasio, hábitos y turnos) se guarda en la «bandeja» de Halo y la app lo recoge al abrirse.</div>
      <div>• La clave se queda solo en este navegador. La web no guarda ningún dato tuyo.</div>
      <div>• Nueva versión de la app: <a href="https://github.com/angelperpoz-cmyk/entreno-app/releases/latest" target="_blank" rel="noopener">descargar Halo</a>.</div></div>`)}
  </div>`;
}
function afterAjustes() {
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
const VIEWS = { hoy: [viewHoy, afterHoy], sueno: [viewSueno, afterSueno], carrera: [viewCarrera, afterCarrera], fuerza: [viewFuerza, afterFuerza], dieta: [viewDieta, afterDieta], turnos: [viewTurnos, afterTurnos], ajustes: [viewAjustes, afterAjustes] };
const TITLES = { hoy: null, sueno: "Sueño", carrera: "Carrera", fuerza: "Fuerza", dieta: "Dieta", turnos: "Turnos", ajustes: "Ajustes" };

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
  root.innerHTML = `<div class="app">
    <aside class="side"><div class="brand"><img src="apple-touch-icon.png" alt=""><div><b>Halo</b><small>web</small></div></div><nav class="nav">${nav}</nav>
      <div class="foot">Conectado con tu app Halo</div></aside>
    <main class="main"><div class="top"><div><div class="kicker">${esc(dayName(new Date()))}</div><h1>${esc(title)}</h1></div>
      <div class="sync">${S.loading ? "Actualizando…" : g ? `<span class="dot ${age > 360 ? "stale" : age > 90 ? "old" : ""}"></span>Datos de Halo ${age < 2 ? "ahora mismo" : age < 60 ? `hace ${Math.round(age)} min` : age < 1440 ? `hace ${Math.round(age / 60)} h` : `del ${g.toLocaleDateString("es-ES")}`}` : ""}
      <button class="btn ghost small" id="refresh" title="Actualizar">↻</button></div></div>
      ${age > 360 ? `<div class="card" style="--accent:${C.yellow};margin-bottom:16px;padding:12px 16px"><span style="color:${C.yellow}">Abre Halo en el iPhone para traer los datos nuevos de Garmin.</span></div>` : ""}
      ${body}</main>
    <nav class="tabbar">${TABS.filter(([id]) => id !== "ajustes" || true).map(([id, label]) => `<button data-tab="${id}" class="${S.tab === id ? "on" : ""}">${I[id]}<span>${label}</span></button>`).join("")}</nav></div>`;
  document.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 }); });
  document.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { S.tab = b.dataset.go; store.set("halo.tab", S.tab); render(); window.scrollTo({ top: 0 }); });
  document.querySelectorAll("[data-habit]").forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await send((o) => { (o.habitos = o.habitos || []).push({ id: uid("h"), fecha: today(), habito: b.dataset.habit, origen: "web", creado: new Date().toISOString() }); }, `hábito ${b.dataset.habit}`); toast("Hábito marcado"); render(); }
    catch { toast("No se pudo guardar."); b.disabled = false; }
  });
  const rf = $("#refresh"); if (rf) rf.onclick = () => load();
  if (S.latest) VIEWS[S.tab][1]();
}

chartDefaults();
render();
load();
// Se actualiza sola cada 5 minutos y al volver a la pestaña.
setInterval(() => S.token && load(true), 5 * 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.token && (!S.loadedAt || Date.now() - S.loadedAt > 60000)) load(true); });
})();
