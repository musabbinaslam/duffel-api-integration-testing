# Builds public/index.html from original.html, wiring the flight flow to the Duffel backend. Part 1: helpers, search, results.
import sys
src = open(sys.argv[1], encoding='utf-8').read()
def rep(old, new, count=1):
    global src
    n = src.count(old)
    if n != count: raise SystemExit(f'expected {count} match(es), found {n}: {old[:90]!r}')
    src = src.replace(old, new)
def block(start, end, new):
    """Replace from `start` up to (not including) `end`."""
    global src
    i = src.find(start); assert i >= 0 and src.count(start) == 1, f'start not unique: {start[:60]!r}'
    j = src.find(end, i + len(start)); assert j >= 0, f'end not found: {end[:60]!r}'
    src = src[:i] + new + src[j:]

# --- CSS
rep("Popular routes and cities show real fares; other results are sample data", "Flights are live from Duffel; hotels, Umrah, visas and tours are sample data")
rep('</style>', '''.loadbar{height:4px;border-radius:4px;background:var(--line);overflow:hidden;margin-top:18px;max-width:340px}
.loadbar i{display:block;height:100%;width:40%;background:var(--accent);animation:lb 1.1s ease-in-out infinite}
@keyframes lb{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}
@media (prefers-reduced-motion:reduce){.loadbar i{animation:none;width:100%;opacity:.5}}
.modestrip{position:relative;z-index:30;background:#FFE29A;color:#2A1E00;text-align:center;font-size:13px;line-height:1.4;padding:8px 16px}
.modestrip.live{background:#FF9B9B;color:#2A0000}.modestrip.off{background:#fff;color:#070A12}
.alogo img{object-fit:contain}
</style>''')

# --- money with currency, airport names learned from Duffel
rep("const money = (n) => 'PKR ' + Math.round(n).toLocaleString('en-US');",
    "const money = (n, cur) => !cur || cur === 'PKR' ? 'PKR ' + Math.round(+n || 0).toLocaleString('en-US') : cur + ' ' + (+n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });")
rep("const apLabel = (c) => AP[c] ? `${AP[c][0]} (${c})` : c;\nconst apCity = (c) => AP[c] ? AP[c][0] : c;",
    "const NAMES = {}, LOGO_URL = {}; // learned from Duffel: IATA code -> city name, airline code -> logo\nconst apLabel = (c) => AP[c] ? `${AP[c][0]} (${c})` : NAMES[c] ? `${NAMES[c]} (${c})` : c;\nconst apCity = (c) => AP[c] ? AP[c][0] : NAMES[c] || c;")
rep("const m = t.match(/\\(([A-Z]{3})\\)/); if (m && AP[m[1]]) return m[1]; if (AP[t]) return t; return Object.keys(AP).find((c) => AP[c][0].toUpperCase() === t) || Object.keys(AP).find((c) => t.length >= 3 && AP[c][0].toUpperCase().startsWith(t)) || null; };",
    "const m = t.match(/\\(([A-Z]{3})\\)\\s*$/); if (m) return m[1]; if (AP[t]) return t; const k = Object.keys(AP).find((c) => AP[c][0].toUpperCase() === t) || Object.keys(AP).find((c) => t.length >= 3 && AP[c][0].toUpperCase().startsWith(t)) || Object.keys(NAMES).find((c) => NAMES[c].toUpperCase() === t); if (k) return k; return /^[A-Z]{3}$/.test(t) ? t : null; };")
rep("BA: ['British Airways', 1.4, 23]", "BA: ['British Airways', 1.4, 23], ZZ: ['Duffel Airways', 1.0, 23]")
rep("const PAX = { 1: ['1 adult', 1, 0], 2: ['2 adults', 2, 0], 3: ['2 adults, 1 child', 2, 1], 4: ['2 adults, 2 children', 2, 2] };",
    "const PAX = { 1: ['1 adult', 1, 0], 2: ['2 adults', 2, 0], 3: ['2 adults, 1 child', 2, 1], 4: ['2 adults, 2 children', 2, 2], 5: ['1 adult, 1 child', 1, 1], 6: ['3 adults', 3, 0] };")

# --- price: currency-aware rounding
rep("""  const price = round(offer.supplier * (1 + pct / 100), 50);
  return { price, markup: price - offer.supplier, pct };
}""",
"""  const cur = offer.currency || 'PKR', price = cur === 'PKR' ? round(offer.supplier * (1 + pct / 100), 50) : Math.ceil(offer.supplier * (1 + pct / 100) * 100 - 1e-6) / 100;
  return { price, markup: +(price - offer.supplier).toFixed(2), pct, currency: cur };
}
const commOf = (price, pct, cur) => cur && cur !== 'PKR' ? Math.round(price * pct) / 100 : round(price * pct / 100, 10);
const tripLabel = (q) => q.trip === 'return' ? 'Return' : q.trip === 'multi' ? 'Multi-city' : 'One way';
const bagText = (o) => { const b = (o.legs && o.legs[0] && o.legs[0].bags) || null; if (!b) return `7 kg cabin + ${o.bag} kg checked`; return `${b.carry_on || 0} cabin bag${b.carry_on === 1 ? '' : 's'} and ${b.checked || 0} checked bag${b.checked === 1 ? '' : 's'} per person`; };
""")

# --- settings: exchange rates; helpers after the Store
rep("const DEFAULTS = { brand: 'Parwaz', accent: '#6EA8FF', flightPct: 5, hotelPct: 8, agentPct: 3, rules: [] };",
    "const DEFAULTS = { brand: 'Parwaz', accent: '#6EA8FF', flightPct: 5, hotelPct: 8, agentPct: 3, rules: [], fx: { USD: 280, GBP: 355, EUR: 305 } };")
rep("// Session state: what this visitor is in the middle of. Not saved.",
"""// Flight money comes from Duffel in its own currency (USD in test mode). Wallets and reports stay in PKR, converted at the admin's rate.
const fxRate = (cur) => !cur || cur === 'PKR' ? 1 : +((Store.st.settings.fx || {})[cur] || DEFAULTS.fx[cur] || 280);
const toPkr = (n, cur) => Math.round((+n || 0) * fxRate(cur));
const bm = (b, k) => b && b.cur && b.cur[k] != null ? money(b.cur[k], b.cur.currency) : money((b && b[k]) || 0);

// Backend calls. The server holds the Duffel token; the browser never sees it.
const friendly = (e) => ({ no_token: 'The booking server has no Duffel access token set.', offline: 'Cannot reach the booking server. Is it running?' }[e.code]) || e.message || 'Something went wrong. Try again.';
async function api(method, path, body) {
  let r; try { r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch (e) { throw Object.assign(new Error(friendly({ code: 'offline' })), { code: 'offline' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = j.error || {}; throw Object.assign(new Error(friendly(e)), { code: e.code, details: e.details, status: r.status }); }
  return j;
}
const learnPlaces = (list) => list.forEach((o) => { if (o.logoUrl && o.code && LOGO_URL[o.code] !== null) LOGO_URL[o.code] = o.logoUrl; (o.legs || []).forEach((l) => (l.places || []).forEach((p) => { if (p && p.code && !AP[p.code]) NAMES[p.code] = p.city || p.name; })); });
const ticketsOf = (order) => (order.documents || []).filter((d) => d.type === 'electronic_ticket').map((d) => d.number).join(', ');

// Session state: what this visitor is in the middle of. Not saved.""")

# --- logos: local set first, else the airline logo Duffel gives
rep("const logo = (code, size) => LOGOS[code] ? html`<span class=\"alogo\" style=${size ? `width: ${size}px; height: ${size}px` : null}><img src=${LOGOS[code]} alt=\"\" /></span>` : html`<span class=\"chip\" aria-hidden=\"true\">${code}</span>`;",
    "const logo = (code, size) => { const src = LOGOS[code] || LOGO_URL[code]; return src ? html`<span class=\"alogo\" style=${size ? `width: ${size}px; height: ${size}px` : null}><img src=${src} alt=\"\" onError=${() => { if (LOGO_URL[code] === src) { LOGO_URL[code] = null; rerender(); } }} /></span>` : html`<span class=\"chip\" aria-hidden=\"true\">${code}</span>`; };")

# --- legs with 2+ stops
rep("${l.stops ? '1 stop · ' + l.via : 'Non-stop'}", "${l.stops ? l.stops + (l.stops > 1 ? ' stops · ' : ' stop · ') + l.via : 'Non-stop'}")

open(sys.argv[2], 'w', encoding='utf-8').write(src)
print('part 1 ok')
