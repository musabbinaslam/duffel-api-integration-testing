// End-to-end check of the backend against Duffel test mode. Run with the server up: node test/api-flow.mjs
const BASE = process.env.BASE || 'http://localhost:8080';
const call = async (method, p, body) => {
  const r = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${JSON.stringify(j.error)}`); return j;
};
const ok = (label, extra) => console.log('PASS', label, extra || '');
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const paxDetails = (offer) => offer.passengers.map((p, i) => ({ id: p.id, title: p.type === 'adult' ? 'mr' : 'mr', gender: 'm', given_name: ['Ali', 'Omar'][i] || 'Test', family_name: 'Khan',
  born_on: p.type === 'adult' ? '1990-04-12' : new Date(Date.now() - ((p.age || 8) * 365.25 + 60) * 864e5).toISOString().slice(0, 10), email: 'test@example.com', phone_number: '+923001234567' }));

const st = await call('GET', '/api/status'); ok('status', JSON.stringify(st));
const places = await call('GET', '/api/places?q=lahore'); ok('places', places.data.map((x) => x.code).join(','));

// 1. Return search, 1 adult + 1 child
const s = await call('POST', '/api/search', { slices: [{ from: 'LHE', to: 'DXB', date: day(21) }, { from: 'DXB', to: 'LHE', date: day(28) }], adults: 1, children: [8], cabin: 'eco' });
ok('search return', `${s.offers.length} offers, airlines: ${[...new Set(s.offers.map((o) => o.code))].join(',')}`);
const zz = s.offers.find((o) => o.code === 'ZZ') || s.offers[0];
const fresh = (await call('GET', `/api/offers/${zz.id}`)).offer;
ok('offer refresh', `${fresh.airline} ${fresh.supplier} ${fresh.currency}, services: ${fresh.services.map((x) => x.type + ' ' + x.amount).join('; ')}, hold: ${fresh.holdAllowed}, passport: ${fresh.passportRequired}`);
const seats = await call('GET', `/api/offers/${zz.id}/seats`);
const seatCount = seats.seatMaps.reduce((n, m) => n + m.cabins.reduce((k, c) => k + c.rows.flat(2).filter((e) => e.type === 'seat' && e.services.length).length, 0), 0);
ok('seat maps', `${seats.seatMaps.length} maps, ${seatCount} bookable seats`);

// 2. Instant order with a bag + a seat
const bag = fresh.services.find((x) => x.type === 'baggage');
const firstSeat = seats.seatMaps[0] && seats.seatMaps[0].cabins[0].rows.flat(2).find((e) => e.type === 'seat' && e.services.length);
const services = [];
if (bag) services.push({ id: bag.id, quantity: 1 });
if (firstSeat) services.push({ id: firstSeat.services[0].id, quantity: 1 });
const extra = services.reduce((t, x) => t + (x.id === bag?.id ? bag.amount : firstSeat.services[0].amount), 0);
const amount = (fresh.supplier + extra).toFixed(2);
const o1 = (await call('POST', '/api/orders', { offerId: fresh.id, type: 'instant', passengers: paxDetails(fresh), services, amount, currency: fresh.currency, metadata: { portal_ref: 'TEST1' } })).order;
ok('instant order', `${o1.id} PNR ${o1.bookingReference} ${o1.amount} ${o1.currency} status ${o1.status} tickets ${o1.documents.map((d) => d.number).join(',')} services ${o1.services.length}`);
const found = await call('GET', `/api/orders?ref=${o1.bookingReference}`); ok('lookup by PNR', found.orders.map((x) => x.id).join(','));

// 3. Change the outbound to a later date
try {
  const cq = await call('POST', `/api/orders/${o1.id}/change-quote`, { sliceId: o1.legs[0].sliceId, date: day(23) });
  ok('change quote', `${cq.offers.length} options, cheapest change ${cq.offers[0] && cq.offers[0].changeAmount} ${cq.offers[0] && cq.offers[0].changeCurrency}`);
  if (cq.offers[0]) { const ch = await call('POST', '/api/changes', { changeOfferId: cq.offers[0].id }); ok('change confirmed', `${ch.change.id} new date ${ch.order.legs[0].date}`); }
} catch (e) { console.log('FAIL change:', e.message); }

// 4. Cancel it
const q = (await call('POST', `/api/orders/${o1.id}/cancel-quote`)).cancellation; ok('cancel quote', `refund ${q.refundAmount} ${q.refundCurrency} to ${q.refundTo}`);
const c = (await call('POST', `/api/cancellations/${q.id}/confirm`)).cancellation; ok('cancel confirmed', c.confirmedAt);

// 5. One-way hold, then pay
const s2 = await call('POST', '/api/search', { slices: [{ from: 'KHI', to: 'JED', date: day(30) }], adults: 1, cabin: 'eco' });
const holdable = s2.offers.find((o) => o.holdAllowed && o.code === 'ZZ') || s2.offers.find((o) => o.holdAllowed);
if (!holdable) console.log('SKIP hold: no holdable offers'); else {
  const h = (await call('POST', '/api/orders', { offerId: holdable.id, type: 'hold', passengers: paxDetails(holdable) })).order;
  ok('hold order', `${h.id} PNR ${h.bookingReference} status ${h.status} pay by ${h.payment.payment_required_by}`);
  const paid = (await call('POST', `/api/orders/${h.id}/pay`, { expectAmount: h.amount })).order;
  ok('pay held order', `status ${paid.status} tickets ${paid.documents.map((d) => d.number).join(',')}`);
}
console.log('done');
