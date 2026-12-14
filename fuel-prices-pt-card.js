/*
 * Fuel Prices PT - Home Assistant dashboard cards
 * Portuguese fuel prices from DGEG via API Aberta (https://apiaberta.pt)
 *
 * Cards:
 *   custom:fuel-pt-national-card   national averages per fuel, week-ago comparison
 *   custom:fuel-pt-stations-card   stations of one municipality, all chosen fuels
 *
 * MIT licensed. Not affiliated with DGEG or API Aberta.
 */

const API_BASE = "https://api.apiaberta.pt/v1/fuel";

const FUEL_OPTIONS = [
  ["gasoline_95", "Gasolina simples 95"],
  ["gasoline_95_plus", "Gasolina especial 95"],
  ["gasoline_98", "Gasolina 98"],
  ["gasoline_98_plus", "Gasolina especial 98"],
  ["diesel", "Gasóleo simples"],
  ["diesel_plus", "Gasóleo especial"],
  ["gpl_auto", "GPL Auto"],
  ["gnc_kg", "GNC (€/kg)"],
  ["gnc_m3", "GNC (€/m³)"],
  ["gnl_kg", "GNL (€/kg)"],
  ["diesel_colored", "Gasóleo colorido"],
  ["diesel_heating", "Gasóleo de aquecimento"],
  ["biodiesel_b15", "Biodiesel B15"],
  ["gasoline_2stroke", "Gasolina mistura (2 tempos)"],
];

const DEFAULT_FUELS = [
  "gasoline_95",
  "gasoline_95_plus",
  "gasoline_98",
  "diesel",
  "diesel_plus",
  "gpl_auto",
];

const CSS = `
  .sign { background:#111; border-radius:12px; padding:4px 14px; margin:0 16px 10px; }
  .fuel { color:#8c8c8c; font-size:12px; text-transform:uppercase; letter-spacing:.06em; padding:12px 0 0; }
  .row { display:grid; grid-template-columns:1fr auto; align-items:center; gap:8px; padding:10px 0; border-bottom:1px solid #2a2a2a; }
  .row:last-child { border-bottom:0; }
  .name { color:#ececec; font-size:15px; }
  .sub { color:#8c8c8c; font-size:12px; margin-top:2px; }
  .right { text-align:right; }
  .price { font-family:"Courier New",monospace; font-weight:700; font-size:28px; color:#ffb300; text-shadow:0 0 8px rgba(255,179,0,.45); letter-spacing:1px; white-space:nowrap; }
  .price.best { color:#4cd964; text-shadow:0 0 8px rgba(76,217,100,.45); }
  .unit { font-size:13px; opacity:.7; margin-left:3px; }
  .delta { font-size:12px; margin-top:2px; white-space:nowrap; }
  .delta.up { color:#ff6e6e; }
  .delta.down { color:#4cd964; }
  .delta.flat { color:#8c8c8c; }
  .foot { padding:0 16px 14px; font-size:12px; color:var(--secondary-text-color); }
  .err { color:var(--error-color, #db4437); }
`;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const fmt = (n) =>
  Number(n).toLocaleString("pt-PT", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

async function getJson(url, apiKey) {
  const headers = { Accept: "application/json" };
  if (apiKey) headers["X-API-Key"] = apiKey;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  if (!j || !Array.isArray(j.data)) throw new Error("Unexpected response");
  return j;
}

/* ------------------------------------------------------------------ */
/* Shared base                                                         */
/* ------------------------------------------------------------------ */

class FuelBase extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._timer = null;
    this._err = null;
  }

  set hass(hass) { this._hass = hass; }

  connectedCallback() { if (this._cfg) this._start(); }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._timer = null;
  }

  _applyConfig(cfg) {
    this._cfg = cfg;
    clearInterval(this._timer);
    this._timer = null;
    this._render();
    if (this.isConnected) this._start();
  }

  _start() {
    if (this._timer) return;
    this._load();
    const ms = Math.max(1, Number(this._cfg.refresh_hours) || 6) * 3600000;
    this._timer = setInterval(() => this._load(), ms);
  }

  _shell(body, foot) {
    this.shadowRoot.innerHTML =
      `<style>${CSS}</style><ha-card header="${esc(this._cfg.title)}"><div class="sign">${body}</div>${foot}</ha-card>`;
  }
}

/* ------------------------------------------------------------------ */
/* National card                                                       */
/* ------------------------------------------------------------------ */

class FuelPtNationalCard extends FuelBase {
  constructor() {
    super();
    this._data = null;
    this._prev = null;
    this._prevTried = false;
  }

  static getConfigElement() { return document.createElement("fuel-pt-national-card-editor"); }

  static getStubConfig() {
    return { fuels: DEFAULT_FUELS.slice(), compare_days: 7, show_range: true };
  }

  setConfig(config) {
    const cfg = Object.assign({
      title: "Preços de combustíveis",
      fuels: DEFAULT_FUELS.slice(),
      show_range: true,
      compare_days: 7,
      refresh_hours: 6,
      api_key: "",
    }, config || {});
    if (!Array.isArray(cfg.fuels) || !cfg.fuels.length) cfg.fuels = DEFAULT_FUELS.slice();
    this._data = null;
    this._prev = null;
    this._prevTried = false;
    this._applyConfig(cfg);
  }

  getCardSize() { return 1 + (this._cfg ? this._cfg.fuels.length : 4); }

  _shift(iso, days) {
    const p = iso.split("-").map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
  }

  async _load() {
    const key = this._cfg.api_key;
    try {
      this._data = (await getJson(API_BASE + "/prices", key)).data;
      this._err = null;
    } catch (e) {
      this._err = String((e && e.message) || e);
      this._render();
      return;
    }
    this._render();

    const days = Number(this._cfg.compare_days) || 0;
    if (days > 0) {
      try {
        const ref = (this._data.find((x) => x.date) || {}).date;
        if (ref) {
          const target = this._shift(String(ref).slice(0, 10), -days);
          const rows = (await getJson(API_BASE + "/prices?date=" + target, key)).data;
          const ok = rows.filter((x) => String(x.date).slice(0, 10) === target);
          this._prev = ok.length ? ok : null;
        } else {
          this._prev = null;
        }
      } catch (e) {
        this._prev = null;
      }
      this._prevTried = true;
      this._render();
    }
  }

  _render() {
    if (!this._cfg) return;
    const c = this._cfg;
    const days = Number(c.compare_days) || 0;
    const prevMap = {};
    if (this._prev) for (const p of this._prev) prevMap[p.fuel_slug] = p;
    let rows = "";
    let stamp = "";

    if (this._data) {
      for (const slug of c.fuels) {
        const d = this._data.find((x) => x.fuel_slug === slug);
        if (!d) {
          rows += `<div class="row"><div><div class="name">${esc(slug)}</div><div class="sub">sem dados</div></div><div class="right"><div class="price">--</div></div></div>`;
          continue;
        }
        if (!stamp) stamp = d.date;
        const range = c.show_range
          ? `mín ${fmt(d.min_price_eur)} · máx ${fmt(d.max_price_eur)} · ${d.station_count} postos`
          : `${d.station_count} postos`;
        let delta = "";
        const p = prevMap[slug];
        if (p && days > 0) {
          const diff = Math.round((d.avg_price_eur - p.avg_price_eur) * 1000) / 1000;
          const cls = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
          const txt = diff === 0 ? "=" : (diff > 0 ? "+" : "\u2212") + fmt(Math.abs(diff));
          delta = `<div class="delta ${cls}">${txt} vs. há ${days} dias</div>`;
        }
        rows += `<div class="row"><div><div class="name">${esc(d.fuel_name)}</div><div class="sub">${esc(range)}</div></div><div class="right"><div class="price">${fmt(d.avg_price_eur)}<span class="unit">€</span></div>${delta}</div></div>`;
      }
    } else if (!this._err) {
      rows = `<div class="row"><div class="sub">A carregar...</div></div>`;
    }

    let note = "";
    if (this._data && days > 0 && this._prevTried && !this._prev) note = ` · sem dados de há ${days} dias`;
    const foot = this._err
      ? `<div class="foot err">Erro ao obter dados: ${esc(this._err)}</div>`
      : `<div class="foot">Média nacional${stamp ? " · " + esc(stamp) : ""} · DGEG via API Aberta${esc(note)}</div>`;
    this._shell(rows, foot);
  }
}

/* ------------------------------------------------------------------ */
/* Stations card                                                       */
/* ------------------------------------------------------------------ */

class FuelPtStationsCard extends FuelBase {
  constructor() {
    super();
    this._groups = null;
  }

  static getConfigElement() { return document.createElement("fuel-pt-stations-card-editor"); }

  static getStubConfig() {
    return { municipality: "Lisboa", fuels: DEFAULT_FUELS.slice() };
  }

  setConfig(config) {
    const cfg = Object.assign({
      title: "Postos",
      municipality: "",
      fuels: DEFAULT_FUELS.slice(),
      refresh_hours: 6,
      stale_hours: 48,
      api_key: "",
    }, config || {});
    if (!Array.isArray(cfg.fuels) || !cfg.fuels.length) cfg.fuels = DEFAULT_FUELS.slice();
    this._groups = null;
    this._applyConfig(cfg);
  }

  getCardSize() { return 4; }

  async _fetchFuel(slug) {
    let rows = [];
    let page = 1;
    let pages = 1;
    do {
      const u = new URL(API_BASE + "/stations");
      u.searchParams.set("municipality", this._cfg.municipality);
      u.searchParams.set("fuel", slug);
      u.searchParams.set("limit", "100");
      if (page > 1) u.searchParams.set("page", String(page));
      const j = await getJson(u.toString(), this._cfg.api_key);
      rows = rows.concat(j.data);
      pages = (j.meta && j.meta.pages) || 1;
      page += 1;
    } while (page <= pages && page <= 5);
    return rows;
  }

  async _load() {
    if (!this._cfg.municipality) return;
    const results = await Promise.all(this._cfg.fuels.map(async (slug) => {
      try {
        return { slug, rows: await this._fetchFuel(slug), err: null };
      } catch (e) {
        return { slug, rows: [], err: String((e && e.message) || e) };
      }
    }));
    const failed = results.filter((r) => r.err);
    if (failed.length === results.length) {
      this._err = failed[0].err;
      this._groups = null;
    } else {
      this._err = failed.length ? "falhou: " + failed.map((f) => f.slug).join(", ") : null;
      this._groups = results.filter((r) => !r.err);
    }
    this._render();
  }

  _date(iso) {
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit" });
  }

  _render() {
    if (!this._cfg) return;
    const c = this._cfg;
    let body = "";

    if (!c.municipality) {
      this._shell(`<div class="row"><div class="sub">Indique o concelho na configuração do cartão.</div></div>`, "");
      return;
    }

    if (this._groups) {
      const now = Date.now();
      let any = false;
      for (const g of this._groups) {
        if (!g.rows.length) continue;
        any = true;
        const list = g.rows.slice().sort((a, b) => a.price_eur - b.price_eur);
        const best = Math.round(list[0].price_eur * 100);
        body += `<div class="fuel">${esc(list[0].fuel_name)}</div>`;
        for (const r of list) {
          const cheapest = Math.round(r.price_eur * 100) === best;
          const ageH = (now - new Date(r.updated_at).getTime()) / 3600000;
          const stale = ageH > (Number(c.stale_hours) || 48);
          const sub = [r.brand, r.locality, this._date(r.updated_at) + (stale ? " (desatualizado)" : "")]
            .filter(Boolean).join(" · ");
          body += `<div class="row"><div><div class="name">${esc(r.name)}</div><div class="sub">${esc(sub)}</div></div><div class="price${cheapest ? " best" : ""}">${fmt(r.price_eur)}<span class="unit">€</span></div></div>`;
        }
      }
      if (!any) {
        body = `<div class="row"><div class="sub">Sem postos para "${esc(c.municipality)}". Confirme o nome do concelho.</div></div>`;
      }
    } else if (!this._err) {
      body = `<div class="row"><div class="sub">A carregar...</div></div>`;
    }

    let foot;
    if (this._err && !this._groups) {
      foot = `<div class="foot err">Erro ao obter dados: ${esc(this._err)}</div>`;
    } else {
      const warn = this._err ? ` · <span class="err">${esc(this._err)}</span>` : "";
      foot = `<div class="foot">Concelho de ${esc(c.municipality)} · DGEG via API Aberta${warn}</div>`;
    }
    this._shell(body, foot);
  }
}

/* ------------------------------------------------------------------ */
/* Visual editors (ha-form)                                            */
/* ------------------------------------------------------------------ */

const LABELS = {
  title: "Título",
  municipality: "Concelho",
  fuels: "Combustíveis",
  api_key: "Chave de API (opcional)",
  refresh_hours: "Atualizar a cada (horas)",
  stale_hours: "Marcar como desatualizado após (horas)",
  compare_days: "Comparar com há N dias (0 = desligado)",
  show_range: "Mostrar mínimo, máximo e nº de postos",
};

const HELPERS = {
  municipality: "Nome do concelho como na DGEG, por exemplo Mora.",
  api_key: "Os dados são públicos; a chave só é enviada se preencher. Fica visível no painel.",
};

class FuelEditor extends HTMLElement {
  setConfig(config) {
    this._config = config;
    this._draw();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  _schema() {
    const fuels = {
      name: "fuels",
      selector: {
        select: {
          multiple: true,
          mode: "list",
          options: FUEL_OPTIONS.map(([value, label]) => ({ value, label })),
        },
      },
    };
    const text = (name, type) => ({ name, selector: { text: type ? { type } : {} } });
    const num = (name, min, max) => ({ name, selector: { number: { min, max, mode: "box" } } });

    if (this._kind === "stations") {
      return [text("title"), text("municipality"), fuels, text("api_key", "password"), num("refresh_hours", 1, 48), num("stale_hours", 1, 720)];
    }
    return [
      text("title"),
      fuels,
      num("compare_days", 0, 30),
      { name: "show_range", selector: { boolean: {} } },
      text("api_key", "password"),
      num("refresh_hours", 1, 48),
    ];
  }

  _draw() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        this._config = ev.detail.value;
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        }));
      });
      this._form.computeLabel = (s) => LABELS[s.name] || s.name;
      this._form.computeHelper = (s) => HELPERS[s.name] || "";
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = this._config;
  }
}

class FuelPtNationalEditor extends FuelEditor {
  constructor() { super(); this._kind = "national"; }
}

class FuelPtStationsEditor extends FuelEditor {
  constructor() { super(); this._kind = "stations"; }
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */

const define = (name, cls) => {
  if (!customElements.get(name)) customElements.define(name, cls);
};

define("fuel-pt-national-card", FuelPtNationalCard);
define("fuel-pt-stations-card", FuelPtStationsCard);
define("fuel-pt-national-card-editor", FuelPtNationalEditor);
define("fuel-pt-stations-card-editor", FuelPtStationsEditor);

window.customCards = window.customCards || [];
window.customCards.push(
  {
    type: "fuel-pt-national-card",
    name: "Fuel Prices PT - National",
    description: "National average fuel prices in Portugal (DGEG via API Aberta) with week-ago comparison",
  },
  {
    type: "fuel-pt-stations-card",
    name: "Fuel Prices PT - Stations",
    description: "Fuel prices per station for a Portuguese municipality (DGEG via API Aberta)",
  },
);
