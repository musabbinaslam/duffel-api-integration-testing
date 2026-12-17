// Travel portal backend: serves the portal page and proxies Duffel (flights) so the access token never reaches the browser.
// No dependencies. Needs Node 18+ (global fetch). Start: DUFFEL_ACCESS_TOKEN=duffel_test_... node server.js
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

loadDotEnv(path.join(__dirname, '.env'));
const PORT = +process.env.PORT || 8080;
const TOKEN = process.env.DUFFEL_ACCESS_TOKEN || '';
const API = process.env.DUFFEL_API_URL || 'https://api.duffel.com';
const PUBLIC = path.join(__dirname, 'public');

function loadDotEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch (e) { /* no .env file */ }
}

// ---------- Duffel client
class DuffelError extends Error {
  constructor(status, errors, requestId) {
    const first = (errors && errors[0]) || {};
    super(first.message || first.title || `Duffel request failed (${status})`);
    this.status = status; this.errors = errors || []; this.code = first.code || 'duffel_error'; this.requestId = requestId;
  }
}
async function duffel(method, p, body) {
  const res = await fetch(API + p, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'Duffel-Version': 'v2', Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip' },
    body: body ? JSON.stringify({ data: body }) : undefined,
  });
  const text = await res.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
  if (!res.ok) throw new DuffelError(res.status, j && j.errors, j && j.meta && j.meta.request_id);
  return j;
}

// ---------- mapping Duffel objects to the portal's shapes
const isoMins = (s) => { const m = String(s || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
const hm = (dt) => String(dt).slice(11, 16);
const dayDiff = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
const place = (p) => p ? { code: p.iata_code, name: p.name, city: (p.city && p.city.name) || p.city_name || p.name, country: p.iata_country_code } : null;

function mapSlice(sl) {
  const segs = sl.segments || [], first = segs[0], last = segs[segs.length - 1];
  const mc = first.marketing_carrier || {}, oc = first.operating_carrier || {};
  const bags = { checked: 0, carry_on: 0 };
  ((first.passengers && first.passengers[0] && first.passengers[0].baggages) || []).forEach((b) => { bags[b.type] = (bags[b.type] || 0) + b.quantity; });
  const mins = isoMins(sl.duration) || Math.round((Date.parse(last.arriving_at + 'Z') - Date.parse(first.departing_at + 'Z')) / 6e4);
  return {
    sliceId: sl.id, date: first.departing_at.slice(0, 10), from: sl.origin.iata_code, to: sl.destination.iata_code,
    dep: hm(first.departing_at), arr: hm(last.arriving_at), plus: dayDiff(first.departing_at, last.arriving_at), mins,
    stops: segs.length - 1, via: segs.slice(0, -1).map((s) => s.destination.iata_code).join(', '),
    no: `${mc.iata_code || ''} ${first.marketing_carrier_flight_number || ''}`.trim(),
    operatedBy: oc.name && oc.iata_code !== mc.iata_code ? oc.name : '',
    fareBrand: sl.fare_brand_name || '', cabin: (first.passengers && first.passengers[0] && first.passengers[0].cabin_class_marketing_name) || '',
    bags, aircraft: (first.aircraft && first.aircraft.name) || '',
    segments: segs.map((s) => ({ id: s.id, from: s.origin.iata_code, to: s.destination.iata_code, dep: s.departing_at, arr: s.arriving_at, no: `${(s.marketing_carrier || {}).iata_code} ${s.marketing_carrier_flight_number}`, mins: isoMins(s.duration), aircraft: (s.aircraft && s.aircraft.name) || '' })),
    places: [place(sl.origin), place(sl.destination)].concat(segs.slice(0, -1).map((s) => place(s.destination))),
  };
}
const cond = (c) => c ? { allowed: !!c.allowed, fee: c.penalty_amount != null ? +c.penalty_amount : null, currency: c.penalty_currency || null } : null;
function mapOffer(o) {
  const legs = (o.slices || []).map(mapSlice), owner = o.owner || {};
  const checked = Math.min(...legs.map((l) => l.bags.checked || 0));
  return {
    id: o.id, duffel: true, code: owner.iata_code, airline: owner.name, logoUrl: owner.logo_symbol_url || null,
    stops: Math.max(...legs.map((l) => l.stops)), via: legs[0] ? legs[0].via : '', legs, mins: legs[0] ? legs[0].mins : 0,
    bag: checked, bagText: checked ? `${checked} checked bag${checked > 1 ? 's' : ''}` : 'No checked bag',
    supplier: +o.total_amount, base: +o.base_amount, tax: +(o.tax_amount || 0), currency: o.total_currency,
    expiresAt: o.expires_at, passengers: (o.passengers || []).map((p) => ({ id: p.id, type: p.type, age: p.age })),
    conditions: { change: cond(o.conditions && o.conditions.change_before_departure), refund: cond(o.conditions && o.conditions.refund_before_departure) },
    payment: o.payment_requirements || {}, holdAllowed: !(o.payment_requirements && o.payment_requirements.requires_instant_payment),
    passportRequired: !!o.passenger_identity_documents_required, conditionsUrl: owner.conditions_of_carriage_url || null,
    services: (o.available_services || []).map((s) => ({ id: s.id, type: s.type, amount: +s.total_amount, currency: s.total_currency, maxQuantity: s.maximum_quantity,
      passengerIds: s.passenger_ids || [], segmentIds: s.segment_ids || [], meta: s.metadata || {} })),
  };
}
function mapOrder(o) {
  const legs = (o.slices || []).map(mapSlice);
  return {
    id: o.id, bookingReference: o.booking_reference, liveMode: o.live_mode, type: o.type, createdAt: o.created_at,
    cancelledAt: o.cancelled_at, amount: +o.total_amount, currency: o.total_currency, base: +o.base_amount, tax: +(o.tax_amount || 0),
    airline: (o.owner || {}).name, code: (o.owner || {}).iata_code, logoUrl: (o.owner || {}).logo_symbol_url || null, legs,
    passengers: (o.passengers || []).map((p) => ({ id: p.id, title: p.title, given_name: p.given_name, family_name: p.family_name, type: p.type, born_on: p.born_on })),
    documents: (o.documents || []).map((d) => ({ type: d.type, number: d.unique_identifier, passengerIds: d.passenger_ids || [] })),
    services: (o.services || []).map((s) => ({ id: s.id, type: s.type, quantity: s.quantity, amount: +s.total_amount, currency: s.total_currency, meta: s.metadata || {} })),
    payment: o.payment_status || {}, conditions: { change: cond(o.conditions && o.conditions.change_before_departure), refund: cond(o.conditions && o.conditions.refund_before_departure) },
    availableActions: o.available_actions || [], changes: o.changes || [],
    status: o.cancelled_at ? 'cancelled' : (o.documents && o.documents.length ? 'ticketed' : (o.payment_status && o.payment_status.awaiting_payment ? 'hold' : 'confirmed')),
  };
}
function mapSeatMaps(maps) {
  return (maps || []).map((m) => ({
    id: m.id, segmentId: m.segment_id, sliceId: m.slice_id,
    cabins: (m.cabins || []).map((c) => ({
      cabinClass: c.cabin_class, deck: c.deck, aisles: c.aisles,
      rows: (c.rows || []).map((r) => (r.sections || []).map((sec) => (sec.elements || []).map((e) => ({
        type: e.type, designator: e.designator || null, disclosures: e.disclosures || [],
        services: (e.available_services || []).map((s) => ({ id: s.id, passengerId: s.passenger_id, amount: +s.total_amount, currency: s.total_currency })),
      })))),
    })),
  }));
}
function mapChangeOffer(o) {
  return { id: o.id, changeAmount: +o.change_total_amount, changeCurrency: o.change_total_currency, penalty: o.penalty_total_amount != null ? +o.penalty_total_amount : null,
    newAmount: +o.new_total_amount, newCurrency: o.new_total_currency, expiresAt: o.expires_at, refundTo: o.refund_to,
    add: ((o.slices && o.slices.add) || []).map(mapSlice), remove: ((o.slices && o.slices.remove) || []).map(mapSlice) };
}

// ---------- validation helpers
class BadRequest extends Error { constructor(msg) { super(msg); this.status = 400; this.code = 'bad_request'; } }
const need = (v, msg) => { if (v == null || v === '') throw new BadRequest(msg); return v; };
const IATA = /^[A-Z]{3}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const CABIN = { eco: 'economy', prem: 'premium_economy', biz: 'business', first: 'first', economy: 'economy', premium_economy: 'premium_economy', business: 'business' };
const id = (v, prefix) => { if (!new RegExp('^' + prefix + '_[A-Za-z0-9]+$').test(String(v || ''))) throw new BadRequest(`Invalid ${prefix} id`); return v; };

// ---------- routes
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

route('GET', '/api/status', async () => {
  const mode = TOKEN.startsWith('duffel_live_') ? 'live' : TOKEN.startsWith('duffel_test_') ? 'test' : TOKEN ? 'unknown' : 'missing';
  let reachable = false, error = null;
  try { await duffel('GET', '/air/airlines?limit=1'); reachable = true; } catch (e) { error = e.message; }
  return { mode, reachable, error };
});

// Airport / city autocomplete
route('GET', '/api/places', async (req, url) => {
  const q = String(url.searchParams.get('q') || '').trim();
  if (q.length < 2) return { data: [] };
  const j = await duffel('GET', '/places/suggestions?query=' + encodeURIComponent(q));
  return { data: (j.data || []).filter((p) => p.iata_code).slice(0, 10).map((p) => ({ code: p.iata_code, name: p.name, type: p.type, city: p.city_name || (p.city && p.city.name) || p.name, country: p.iata_country_code })) };
});

// Search: { slices: [{from,to,date}], adults, children: [ages], cabin }
route('POST', '/api/search', async (req, url, body) => {
  const slices = need(body.slices, 'slices are required');
  if (!Array.isArray(slices) || !slices.length || slices.length > 6) throw new BadRequest('Give 1 to 6 slices');
  slices.forEach((s, i) => { if (!IATA.test(s.from) || !IATA.test(s.to)) throw new BadRequest(`Slice ${i + 1}: airports must be 3-letter IATA codes`); if (!DATE.test(s.date)) throw new BadRequest(`Slice ${i + 1}: date must be YYYY-MM-DD`); });
  const adults = Math.max(1, Math.min(9, +body.adults || 1)), children = (body.children || []).map(Number).filter((a) => a >= 2 && a <= 17).slice(0, 8);
  const passengers = Array.from({ length: adults }, () => ({ type: 'adult' })).concat(children.map((age) => ({ age })));
  const reqBody = { slices: slices.map((s) => ({ origin: s.from, destination: s.to, departure_date: s.date })), passengers, cabin_class: CABIN[body.cabin] || 'economy' };
  if (body.maxConnections != null) reqBody.max_connections = +body.maxConnections;
  const j = await duffel('POST', '/air/offer_requests?return_offers=true&supplier_timeout=20000', reqBody);
  const d = j.data;
  const offers = (d.offers || []).map(mapOffer).sort((a, b) => a.supplier - b.supplier);
  return { offerRequestId: d.id, passengers: d.passengers.map((p) => ({ id: p.id, type: p.type, age: p.age })), offers, liveMode: d.live_mode };
});

// One offer, freshly priced, with bags and other services
route('GET', '/api/offers/:offerId', async (req, url, body, p) => {
  const j = await duffel('GET', `/air/offers/${id(p.offerId, 'off')}?return_available_services=true`);
  return { offer: mapOffer(j.data) };
});
route('GET', '/api/offers/:offerId/seats', async (req, url, body, p) => {
  try {
    const j = await duffel('GET', `/air/seat_maps?offer_id=${id(p.offerId, 'off')}`);
    return { seatMaps: mapSeatMaps(j.data) };
  } catch (e) { if (e.status === 404 || e.status === 422) return { seatMaps: [], note: e.message }; throw e; }
});

// Create an order. body: { offerId, type: 'instant'|'hold', passengers: [...], services: [{id, quantity}], amount, currency, metadata }
route('POST', '/api/orders', async (req, url, body) => {
  const type = body.type === 'hold' ? 'hold' : 'instant';
  const pax = need(body.passengers, 'passengers are required');
  const order = {
    type, selected_offers: [id(body.offerId, 'off')],
    passengers: pax.map((x, i) => {
      const r = {
        id: need(x.id, `passenger ${i + 1}: id missing`), title: need(x.title, `passenger ${i + 1}: title missing`).toLowerCase(),
        given_name: need(String(x.given_name || '').trim(), `passenger ${i + 1}: first name missing`), family_name: need(String(x.family_name || '').trim(), `passenger ${i + 1}: surname missing`),
        gender: need(x.gender, `passenger ${i + 1}: gender missing`), born_on: need(x.born_on, `passenger ${i + 1}: date of birth missing`),
        email: need(x.email, `passenger ${i + 1}: email missing`), phone_number: need(x.phone_number, `passenger ${i + 1}: phone missing`),
      };
      if (x.passport && x.passport.number) r.identity_documents = [{ type: 'passport', unique_identifier: x.passport.number, issuing_country_code: x.passport.country, expires_on: x.passport.expires }];
      return r;
    }),
  };
  if (body.services && body.services.length) order.services = body.services.map((s) => ({ id: s.id, quantity: +s.quantity || 1 }));
  if (type === 'instant') order.payments = [{ type: 'balance', amount: String(need(body.amount, 'amount is required')), currency: need(body.currency, 'currency is required') }];
  if (body.metadata) order.metadata = Object.fromEntries(Object.entries(body.metadata).slice(0, 20).map(([k, v]) => [k, String(v).slice(0, 500)]));
  const j = await duffel('POST', '/air/orders', order);
  return { order: mapOrder(j.data) };
});
route('GET', '/api/orders', async (req, url) => {
  const ref = String(url.searchParams.get('ref') || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5,8}$/.test(ref)) throw new BadRequest('Booking reference looks wrong');
  const j = await duffel('GET', '/air/orders?booking_reference=' + encodeURIComponent(ref) + '&limit=5');
  return { orders: (j.data || []).map(mapOrder) };
});
route('GET', '/api/orders/:orderId', async (req, url, body, p) => {
  const j = await duffel('GET', `/air/orders/${id(p.orderId, 'ord')}`);
  return { order: mapOrder(j.data) };
});
// Pay for a held order. Re-reads the order to get the current price first.
route('POST', '/api/orders/:orderId/pay', async (req, url, body, p) => {
  const oid = id(p.orderId, 'ord');
  const cur = (await duffel('GET', `/air/orders/${oid}`)).data;
  if (body.expectAmount != null && Math.abs(+cur.total_amount - +body.expectAmount) > 0.001) {
    const e = new Error(`The price changed from ${body.expectAmount} to ${cur.total_amount} ${cur.total_currency}. Confirm the new price to pay.`); e.status = 409; e.code = 'price_changed'; e.details = { amount: +cur.total_amount, currency: cur.total_currency }; throw e;
  }
  await duffel('POST', '/air/payments', { order_id: oid, payment: { type: 'balance', amount: cur.total_amount, currency: cur.total_currency } });
  const j = await duffel('GET', `/air/orders/${oid}`);
  return { order: mapOrder(j.data) };
});
// Cancellation: quote, then confirm
route('POST', '/api/orders/:orderId/cancel-quote', async (req, url, body, p) => {
  const j = await duffel('POST', '/air/order_cancellations', { order_id: id(p.orderId, 'ord') });
  const c = j.data;
  return { cancellation: { id: c.id, refundAmount: c.refund_amount != null ? +c.refund_amount : 0, refundCurrency: c.refund_currency, refundTo: c.refund_to, expiresAt: c.expires_at } };
});
route('POST', '/api/cancellations/:cancelId/confirm', async (req, url, body, p) => {
  const j = await duffel('POST', `/air/order_cancellations/${id(p.cancelId, 'ore')}/actions/confirm`);
  const c = j.data;
  return { cancellation: { id: c.id, orderId: c.order_id, confirmedAt: c.confirmed_at, refundAmount: c.refund_amount != null ? +c.refund_amount : 0, refundCurrency: c.refund_currency, refundTo: c.refund_to } };
});
// Change: ask for new options for one slice on a new date. body: { sliceId, date, cabin }
route('POST', '/api/orders/:orderId/change-quote', async (req, url, body, p) => {
  const oid = id(p.orderId, 'ord');
  const order = (await duffel('GET', `/air/orders/${oid}`)).data;
  const sl = order.slices.find((s) => s.id === body.sliceId) || order.slices[0];
  if (!DATE.test(body.date || '')) throw new BadRequest('Choose the new date');
  const cabin = (sl.segments[0].passengers[0] || {}).cabin_class || 'economy';
  const j = await duffel('POST', '/air/order_change_requests', { order_id: oid, slices: { remove: [{ slice_id: sl.id }], add: [{ origin: sl.origin.iata_code, destination: sl.destination.iata_code, departure_date: body.date, cabin_class: cabin }] } });
  const offers = (j.data.order_change_offers || []).map(mapChangeOffer).sort((a, b) => a.changeAmount - b.changeAmount);
  return { changeRequestId: j.data.id, offers };
});
// Change: create the pending change from the chosen offer, then confirm it (paying any difference from balance)
route('POST', '/api/changes', async (req, url, body) => {
  const created = (await duffel('POST', '/air/order_changes', { selected_order_change_offer: id(body.changeOfferId, 'oco') })).data;
  const amount = +created.change_total_amount;
  const confirmBody = amount > 0 ? { payment: { type: 'balance', amount: created.change_total_amount, currency: created.change_total_currency } } : undefined;
  if (body.expectAmount != null && Math.abs(amount - +body.expectAmount) > 0.001) {
    const e = new Error(`The change price is now ${amount} ${created.change_total_currency}. Check it and try again.`); e.status = 409; e.code = 'price_changed'; throw e;
  }
  const done = (await duffel('POST', `/air/order_changes/${created.id}/actions/confirm`, confirmBody)).data;
  const order = (await duffel('GET', `/air/orders/${done.order_id}`)).data;
  return { change: { id: done.id, confirmedAt: done.confirmed_at, amount, currency: created.change_total_currency }, order: mapOrder(order) };
});

// ---------- HTTP server
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function send(res, status, obj) { const s = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(s); }
function readBody(req) {
  return new Promise((resolve, reject) => { let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > 1e6) { reject(new BadRequest('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new BadRequest('Body must be JSON')); } });
    req.on('error', reject); });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const t0 = Date.now();
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return send(res, 404, { error: { message: 'Not found', code: 'not_found' } });
    if (!TOKEN && url.pathname !== '/api/status') return send(res, 503, { error: { message: 'DUFFEL_ACCESS_TOKEN is not set on the server', code: 'no_token' } });
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const out = await r.fn(req, url, body, url.pathname.match(r.re).groups || {});
      send(res, 200, out);
      console.log(`${req.method} ${url.pathname} 200 ${Date.now() - t0}ms`);
    } catch (e) {
      const status = e.status && e.status < 600 ? (e.status >= 500 ? 502 : e.status) : 500;
      console.log(`${req.method} ${url.pathname} ${status} ${Date.now() - t0}ms ${e.code || ''} ${e.message}${e.requestId ? ' req=' + e.requestId : ''}`);
      send(res, status, { error: { message: e.message, code: e.code || 'server_error', details: e.details || (e.errors && e.errors.length ? e.errors.map((x) => ({ code: x.code, message: x.message, source: x.source })) : undefined), requestId: e.requestId } });
    }
    return;
  }
  // static files
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(data);
  });
});
if (require.main === module) {
  server.listen(PORT, () => {
    const mode = TOKEN.startsWith('duffel_live_') ? 'LIVE' : TOKEN.startsWith('duffel_test_') ? 'test' : TOKEN ? 'unknown' : 'NOT SET';
    console.log(`Travel portal on http://localhost:${PORT}  ·  Duffel token: ${mode}`);
    if (mode === 'LIVE') console.log('WARNING: live token. Orders create real bookings and charge real money.');
  });
}
module.exports = { server, mapOffer, mapOrder };
