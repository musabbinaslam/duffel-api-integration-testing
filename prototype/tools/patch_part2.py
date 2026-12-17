# Part 2: booking logic, search bar, results, traveller details, payment.
import sys
src = open(sys.argv[1], encoding='utf-8').read()
def rep(old, new, count=1):
    global src
    n = src.count(old)
    if n != count: raise SystemExit(f'expected {count} match(es), found {n}: {old[:90]!r}')
    src = src.replace(old, new)
def block(start, end, new):
    global src
    i = src.find(start); assert i >= 0 and src.count(start) == 1, f'start not unique: {start[:60]!r}'
    j = src.find(end, i + len(start)); assert j >= 0, f'end not found: {end[:60]!r}'
    src = src[:i] + new + src[j:]

block("function cancelBooking(b, by) {", "const AGENT_BANNER", r"""// `duf` is a confirmed Duffel cancellation: the refund comes from the airline, not the flat demo fee.
function cancelBooking(b, by, duf) {
  const paid = paidStatus(b), at = nowIso(), cu = b.cur ? b.cur.currency : null;
  let fee = cancelFee(b), refund = paid ? b.price - fee : 0, cur = b.cur || null, text;
  if (duf) {
    const rU = paid ? Math.min(+duf.refundAmount || 0, b.cur ? b.cur.price : +duf.refundAmount || 0) : 0;
    refund = paid ? toPkr(rU, cu || duf.refundCurrency) : 0; fee = paid ? Math.max(0, b.price - refund) : 0;
    if (b.cur) cur = Object.assign({}, b.cur, { refund: rU, fee: paid ? +(b.cur.price - rU).toFixed(2) : 0, airlineRefund: +duf.refundAmount || 0 });
    text = `Cancelled with the airline by ${by}` + (paid ? `, customer refund ${money(rU, cu || duf.refundCurrency)} (airline returned ${money(duf.refundAmount, duf.refundCurrency)} to the Duffel balance)` : ', nothing was charged');
  } else text = `Cancelled by ${by}` + (paid ? `, refund ${money(refund)} after ${money(fee)} fee` : ', nothing was charged');
  const net = b.price - (b.commission || 0);
  Store.put('bookings', b.id, Object.assign({}, b, { status: 'cancelled', refund, fee, cur, refundPaid: !paid, events: (b.events || []).concat([{ at, text }]) }));
  const agent = b.channel === 'agent' && paid ? agentOf(b.agentId) : null;
  if (agent) moveWallet(agent, Math.max(0, net - fee), `Refund ${b.id}`, b.id);
}
// Pay the airline for a held Duffel order (from the Duffel balance). Returns the booking with tickets filled in.
async function payHeld(b) {
  if (!b.orderId) return Object.assign({}, b);
  const o = (await api('POST', `/api/orders/${b.orderId}/pay`, {})).order, cu = b.cur.currency;
  return Object.assign({}, b, { pnr: o.bookingReference, ticketNo: ticketsOf(o), legs: o.legs, payBy: null, cur: Object.assign({}, b.cur, { supplier: o.amount }), supplier: toPkr(o.amount, cu) });
}
async function markPaid(b) {
  const nb = await payHeld(b), at = nowIso(), flight = b.type === 'flight';
  Store.put('bookings', b.id, Object.assign({}, nb, { status: flight ? 'ticketed' : 'confirmed', events: (b.events || []).concat([{ at, text: 'Bank transfer verified by admin' }, { at, text: flight ? `Ticket issued${nb.ticketNo ? ' · ' + nb.ticketNo : ''}` : 'Voucher sent' }]) }));
}
async function cancelAtAirline(b, by) {
  if (!b.orderId) return cancelBooking(b, by);
  const q = (await api('POST', `/api/orders/${b.orderId}/cancel-quote`)).cancellation;
  const c = (await api('POST', `/api/cancellations/${q.id}/confirm`)).cancellation;
  cancelBooking(bookingOf(b.id) || b, by, c);
}
async function syncBooking(b) {
  const o = (await api('GET', `/api/orders/${b.orderId}`)).order; learnPlaces([o]);
  const patch = { legs: o.legs, travelDate: o.legs[0] ? o.legs[0].date : b.travelDate, ticketNo: ticketsOf(o) || b.ticketNo, pnr: o.bookingReference || b.pnr };
  if (o.status === 'cancelled' && b.status !== 'cancelled') Object.assign(patch, { status: 'cancelled', events: (b.events || []).concat([{ at: nowIso(), text: 'Cancelled at the airline' }]) });
  Store.put('bookings', b.id, Object.assign({}, b, patch));
}
function saveFlightBooking(status, method, order) {
  const o = S.offer, q = S.query, t = S.trav, cur = o.currency, p = flightPrice(o, Store.st.settings), agent = S.agentMode ? agentOf(S.agentId) : null, at = nowIso(), ref = newRef('PW');
  const ex = status === 'ticketed' ? extrasTotal() : 0, priceU = +(p.price + ex).toFixed(2), commU = agent ? commOf(p.price, agent.commission, cur) : 0, supU = order.amount;
  const payBy = (order.payment && order.payment.payment_required_by) || null;
  const events = [{ at, text: agent ? `Booked by agent ${agent.name}` : 'Booked on the website' }, { at, text: `${order.liveMode ? 'Live' : 'Test'} order ${order.id} created with ${order.airline}, PNR ${order.bookingReference}` }];
  if (status === 'ticketed') events.push({ at, text: `Payment received by ${PAY[method]}` }, { at, text: `Ticket issued${ticketsOf(order) ? ' · ' + ticketsOf(order) : ''}` });
  if (status === 'pending') events.push({ at, text: `Seats held with the airline${payBy ? ' until ' + stamp(payBy) : ''}. Waiting for the bank transfer` });
  if (status === 'hold') events.push({ at, text: `Held with the airline${payBy ? ' until ' + stamp(payBy) : ''}` });
  Store.put('bookings', ref, { type: 'flight', createdAt: at, status, channel: agent ? 'agent' : 'web', agentId: agent ? agent.id : '',
    customer: { title: t.title, first: t.first, last: t.last, email: t.email, phone: t.phone }, passengers: (S.travs || []).map((x) => `${x.first.trim()} ${x.last.trim()}`),
    pax: PAX[q.pax][0], cabin: CABINS[q.cabin][0], trip: q.trip, from: q.from, to: q.to, route: `${q.from} → ${q.to}`, travelDate: order.legs[0].date,
    airline: order.airline, code: order.code, logoUrl: order.logoUrl, legs: order.legs, bag: o.bag, bagText: bagText(o),
    price: toPkr(priceU, cur), supplier: toPkr(supU, cur), markup: toPkr(p.markup, cur), commission: toPkr(commU, cur), extras: status === 'ticketed' ? extrasSummary() : null, payMethod: method,
    cur: { currency: cur, rate: fxRate(cur), price: priceU, supplier: supU, markup: p.markup, commission: commU, extras: ex },
    orderId: order.id, pnr: order.bookingReference, ticketNo: ticketsOf(order), payBy, conditions: order.conditions, liveMode: !!order.liveMode, events });
  if (agent && status === 'ticketed') moveWallet(agent, -(toPkr(priceU, cur) - toPkr(commU, cur)), `Ticket ${ref} · ${q.from} → ${q.to}`, ref);
  setS({ lastRef: ref, extras: null }); return ref;
}
const travToDuffel = (t, c) => ({ id: t.id, title: t.title, gender: t.gender, given_name: t.first.trim(), family_name: t.last.trim(), born_on: t.dob, email: c.email, phone_number: c.phone,
  passport: t.ppt.trim() ? { number: t.ppt.trim().toUpperCase(), country: t.pcountry || 'PK', expires: t.pexp } : null });
// status: 'ticketed' books and pays now; 'pending' (bank transfer) and 'hold' (agent) hold the seats with the airline unpaid.
async function bookFlight(status, method) {
  const o = S.offer, type = status === 'ticketed' ? 'instant' : 'hold', agent = S.agentMode ? agentOf(S.agentId) : null;
  if (type === 'hold' && !o.holdAllowed) throw new Error('This fare must be paid straight away, so it cannot be held. Pay now instead.');
  const body = { offerId: o.id, type, passengers: S.travs.map((t) => travToDuffel(t, S.trav)), metadata: { channel: agent ? 'agent' : 'web', agent: agent ? agent.id : '' } };
  if (type === 'instant') Object.assign(body, { services: extrasServices(), amount: (o.supplier + extrasTotal()).toFixed(2), currency: o.currency });
  const j = await api('POST', '/api/orders', body);
  learnPlaces([j.order]);
  return saveFlightBooking(status, method, j.order);
}
let searchSeq = 0;
function runSearch(q) {
  const multi = q.trip === 'multi', rows = multi ? (q.multi || []) : [{ from: q.from, to: q.to, date: q.date }], slices = [];
  for (let i = 0; i < rows.length; i++) {
    const from = findAirport(rows[i].from), to = findAirport(rows[i].to), n = multi ? ` for flight ${i + 1}` : '';
    if (!from || !to) return `Choose airports from the list${n}, for example Lahore (LHE) and Dubai (DXB).`;
    if (from === to) return `From and To must be different airports${n}.`;
    if (!rows[i].date) return `Choose a departure date${n}.`;
    if (i && rows[i].date < rows[i - 1].date) return `Flight ${i + 1} must be on or after flight ${i}.`;
    slices.push({ from, to, date: rows[i].date });
  }
  if (q.trip === 'return') { if (!q.ret || q.ret < q.date) return 'The return date must be on or after the departure date.'; slices.push({ from: slices[0].to, to: slices[0].from, date: q.ret }); }
  const [, adults, kids] = PAX[q.pax] || PAX[1], ages = (q.ages || []).slice(0, kids); while (ages.length < kids) ages.push('8');
  const query = Object.assign({}, q, { from: slices[0].from, to: multi ? slices[slices.length - 1].to : slices[0].to, date: slices[0].date, slices, ages });
  const nextQ = Object.assign({}, q, multi ? { multi: rows.map((r, i) => Object.assign({}, r, { from: apLabel(slices[i].from), to: apLabel(slices[i].to) })) } : { from: apLabel(slices[0].from), to: apLabel(slices[0].to) });
  const seq = ++searchSeq;
  setS({ q: nextQ, query, offers: null, offer: null, searching: true, searchErr: '' }); go('results');
  api('POST', '/api/search', { slices, adults, children: ages.map(Number), cabin: q.cabin })
    .then((j) => { if (seq !== searchSeq) return; learnPlaces(j.offers); setS({ offers: j.offers, searching: false }); })
    .catch((e) => { if (seq !== searchSeq) return; setS({ searching: false, searchErr: e.message }); });
  return '';
}
// Re-price the chosen offer and load its bags and other services.
function refreshOffer(o) {
  api('GET', `/api/offers/${o.id}`).then((j) => {
    if (!S.offer || S.offer.id !== o.id) return; const f = j.offer, s = Store.st.settings; learnPlaces([f]);
    const note = Math.abs(f.supplier - o.supplier) > 0.004 ? `The airline updated this fare from ${money(flightPrice(o, s).price, o.currency)} to ${money(flightPrice(f, s).price, f.currency)}.` : '';
    setS({ offer: f, offerNote: note });
  }, (e) => { if (S.offer && S.offer.id === o.id) setS({ offerNote: e.message + ' Go back and pick another flight if booking fails.' }); });
}
""")

block("function SearchBar() {", "function FlightsHome() {", r"""function usePlaceSuggest() {
  const [list, setList] = useState([]), t = useRef(null);
  const ask = (v) => { clearTimeout(t.current); const s = String(v || '').trim(); if (s.length < 2 || /\([A-Z]{3}\)$/.test(s)) return;
    t.current = setTimeout(() => api('GET', '/api/places?q=' + encodeURIComponent(s)).then((j) => { j.data.forEach((p) => { if (!AP[p.code]) NAMES[p.code] = p.city; }); setList(j.data); }, () => {}), 250); };
  return [list, ask];
}
function SearchBar() {
  const q = S.q, set = (o) => setS({ q: Object.assign({}, S.q, o) }), b = bind(q, (v) => setS({ q: v }), 'q'), [err, setErr] = useState(''), ret = q.trip === 'return', multi = q.trip === 'multi';
  const [sugg, ask] = usePlaceSuggest(), kids = (PAX[q.pax] || PAX[1])[2];
  const nights = ret && q.date && q.ret && q.ret >= q.date ? nightsBetween(q.date, q.ret) : null;
  const setDate = (date) => set(ret && q.ret && q.ret < date ? { date, ret: addDays(date, 7) } : { date });
  const rows = q.multi || [{ from: q.from, to: q.to, date: q.date }, { from: q.to, to: '', date: addDays(q.date, 4) }];
  const setRow = (i, patch) => set({ multi: rows.map((r, k) => (k === i ? Object.assign({}, r, patch) : r)) });
  const place = (id, label, icon, value, onVal) => html`<div class="scell"><label class="lbl" for=${id}>${ic(icon, 15)}${label}</label><input id=${id} list="airports" autocomplete="off" placeholder="City or airport" value=${value} onInput=${(e) => { onVal(e.target.value); ask(e.target.value); }} /></div>`;
  return html`<form class="glass stack" style="padding: 14px; gap: 12px" onSubmit=${(e) => { e.preventDefault(); setErr(runSearch(S.q)); }}>
    <div class="row between"><${Seg} label="Trip type" options=${[['return', 'Return'], ['oneway', 'One way'], ['multi', 'Multi-city']]} value=${q.trip} onChange=${(trip) => set(trip === 'return' && (!q.ret || q.ret < q.date) ? { trip, ret: addDays(q.date, 7) } : trip === 'multi' ? { trip, multi: rows } : { trip })} />
      <div class="row minis"><label class="mini"><span class="sr">Travellers</span><select ...${b('pax')}>${Object.keys(PAX).map((k) => html`<option value=${k}>${PAX[k][0]}</option>`)}</select></label>
        ${Array.from({ length: kids }, (_, i) => html`<label class="mini"><span class="sr">Age of child ${i + 1}</span><select id=${'q-age' + i} value=${(q.ages || [])[i] || '8'} onInput=${(e) => { const a = (q.ages || []).slice(); while (a.length < kids) a.push('8'); a[i] = e.target.value; set({ ages: a }); }}>${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((n) => html`<option value=${String(n)}>Child ${i + 1}: age ${n}</option>`)}</select></label>`)}
        <label class="mini"><span class="sr">Class</span><select ...${b('cabin')}>${Object.keys(CABINS).map((k) => html`<option value=${k}>${CABINS[k][0]}</option>`)}</select></label></div></div>
    ${multi ? html`<div class="stack" style="gap: 10px">${rows.map((r, i) => html`<div class="search fsearch" key=${'m' + i}>
        <div class="pair route">${place('m' + i + '-from', `Flight ${i + 1} from`, 'airplane-takeoff', r.from, (v) => setRow(i, { from: v }))}${place('m' + i + '-to', 'To', 'airplane-landing', r.to, (v) => setRow(i, { to: v }))}</div>
        <div class="pair dates"><${DateCell} id=${'m' + i + '-date'} label="Depart" value=${r.date} min=${i ? rows[i - 1].date || todayIso() : todayIso()} onChange=${(v) => setRow(i, { date: v })} /></div>
        ${rows.length > 2 ? html`<button type="button" class="btn sm" style="align-self: center" onClick=${() => set({ multi: rows.filter((_, k) => k !== i) })}>Remove</button>` : null}</div>`)}
      <div class="row">${rows.length < 5 ? html`<button type="button" class="btn sm" onClick=${() => { const l = rows[rows.length - 1]; set({ multi: rows.concat([{ from: l.to, to: '', date: addDays(l.date || q.date, 4) }]) }); }}>+ Add another flight</button>` : null}<span class="grow"></span><button class="btn primary" type="submit">${ic('magnifying-glass', 20)}Search flights</button></div></div>`
    : html`<div class="search fsearch">
      <div class="pair route">${place('q-from', 'From', 'airplane-takeoff', q.from, (v) => set({ from: v }))}
        <button type="button" class="swap" aria-label="Swap from and to" onClick=${() => set({ from: q.to, to: q.from })}>${ic('arrows-left-right-bold', 18)}</button>
        ${place('q-to', 'To', 'airplane-landing', q.to, (v) => set({ to: v }))}</div>
      <div class="pair dates"><${DateCell} id="q-date" label="Depart" value=${q.date} min=${todayIso()} onChange=${setDate} />
        ${ret ? html`<${DateCell} id="q-ret" label="Return" value=${q.ret} min=${q.date || todayIso()} onChange=${(v) => set({ ret: v })} from=${q.date} right=${true} note=${nights != null ? nights + (nights === 1 ? ' night' : ' nights') : ''} />`
          : html`<button type="button" class="scell addret" onClick=${() => set({ trip: 'return', ret: addDays(q.date, 7) })}><span class="lbl">${ic('calendar-check', 15)}Return</span><span class="dval"><strong>+ Add return</strong><span class="muted">One way selected</span></span></button>`}</div>
      <button class="btn primary" type="submit">${ic('magnifying-glass', 20)}Search flights</button>
    </div>`}
    <datalist id="airports">${Object.keys(AP).map((c) => html`<option value=${apLabel(c)}></option>`)}${sugg.filter((p) => !AP[p.code]).map((p) => html`<option value=${`${p.city} (${p.code})`}>${p.name}</option>`)}</datalist>
    ${err ? html`<p class="alert" role="alert">${err}</p>` : null}
  </form>`;
}
""")

# Popular routes: no simulated prices any more, each row runs a live search
rep("""    const offers = searchFlights({ trip: 'return', from, to, date, ret, pax: '1', cabin: 'eco' });
    return { from, to, price: Math.min(...offers.map((o) => flightPrice(o, s).price)) };""", "    return { from, to };")
rep("""<span class="stack" style="gap: 2px; text-align: right"><span class="muted" style="font-size: 13px">Return from</span><span class="num" style="font-size: 20px; font-weight: 700">${money(r.price)}</span></span>""",
    """<span class="stack" style="gap: 2px; text-align: right"><span class="muted" style="font-size: 13px">Return</span><span style="font-size: 16px; font-weight: 700">Live fares</span></span>""")
rep("""<span class="lbl">Lowest return fare · ${niceDate(date)} to ${niceDate(ret)}</span>""", """<span class="lbl">Live fares · ${niceDate(date)} to ${niceDate(ret)}</span>""")

block("function Results() {", "const FLOW = [", r"""function Results() {
  const [sort, setSort] = useState('best'), [off, setOff] = useState({}), [stops, setStops] = useState({ 0: true, 1: true });
  const q = S.query, s = Store.st.settings, agent = S.agentMode ? agentOf(S.agentId) : null, today = todayIso();
  const centre = (d) => { const w = addDays(d, -3); return w < today ? today : w; }, [wn, setWn] = useState(() => ({ at: centre((q && q.date) || today), d: q && q.date }));
  if (!q) return html`<${Shell} section="flights"><h1>Search for flights first</h1><a class="btn primary" style="align-self: flex-start" href="#flights">Go to flight search ${Arrow}</a><//>`;
  const head = html`<div class="row between end"><div class="stack" style="gap: 12px"><h1 class="row" style="gap: 0 18px">${apCity(q.from)} ${To} ${apCity(q.to)}</h1>
      <p class="lbl" style="letter-spacing: .04em">${q.trip === 'multi' ? q.slices.map((x) => `${x.from}–${x.to} ${niceDate(x.date)}`).join(' · ') + ' · Multi-city' : niceDate(q.date, true) + (q.trip === 'return' ? ' to ' + niceDate(q.ret, true) + ' · Return' : ' · One way')} · ${PAX[q.pax][0]} · ${CABINS[q.cabin][0]}</p></div>
      <a class="btn sm" href="#flights">Modify search</a></div>`;
  if (S.searching || !S.offers) return html`<${Shell} section="flights"><${AGENT_BANNER} />${head}
    ${S.searchErr ? html`<div class="glass empty" role="alert"><h3>We couldn't load flights</h3><p style="margin-top: 8px">${S.searchErr}</p><button class="btn primary sm" style="margin-top: 14px" onClick=${() => runSearch(S.q)}>Try again</button></div>`
      : html`<div class="glass empty" role="status"><h3>Searching airlines…</h3><p style="margin-top: 8px">Getting live fares through Duffel. This usually takes 2 to 15 seconds.</p><div class="loadbar" aria-hidden="true"><i></i></div></div>`}<//>`;
  const all = S.offers.map((o) => Object.assign({}, o, flightPrice(o, s)));
  const vis = all.filter((o) => !off[o.code] && stops[Math.min(o.stops, 1)]);
  const score = (o) => o.price + o.mins * (o.currency === 'PKR' ? 100 : 0.4), by = { best: (a, b) => score(a) - score(b), cheapest: (a, b) => a.price - b.price, fastest: (a, b) => (a.mins - b.mins) || (a.price - b.price) };
  const top = (k) => vis.slice().sort(by[k])[0], best = top('best'), cheap = top('cheapest');
  const win = wn.d !== q.date && (q.date < wn.at || q.date > addDays(wn.at, 6)) ? centre(q.date) : wn.at, setWin = (at) => setWn({ at, d: q.date });
  const shift = q.trip === 'return' ? nightsBetween(q.date, q.ret || q.date) : 0, days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(win, i));
  const move = (n) => { const w = addDays(win, n); setWin(w < today ? today : w); };
  const pickDay = (d) => { if (d !== q.date) runSearch(Object.assign({}, S.q, { date: d, ret: q.trip === 'return' ? addDays(d, shift) : S.q.ret })); };
  const airlines = [...new Map(all.map((o) => [o.code, o.airline])).entries()];
  const pick = (o) => { setS({ offer: o, extras: null, travs: null, offerNote: '' }); go('travellers'); refreshOffer(o); };
  const [shown, pager] = usePaged(vis.slice().sort(by[sort]), 5, sort + JSON.stringify([off, stops]) + q.date);
  const mode = S.duffel && S.duffel.mode === 'live' ? 'Live fares' : 'Duffel test fares';
  return html`<${Shell} section="flights">
    <${AGENT_BANNER} />${head}
    ${q.trip !== 'multi' ? html`<div class="glass daybar"><button type="button" class="dayarrow" aria-label="Earlier dates" disabled=${win <= today} onClick=${() => move(-7)}>${ic('caret-left-bold', 18)}</button>
      <div class="days" role="group" aria-label="Departure day">${days.map((d) => html`<button type="button" key=${d} aria-pressed=${String(d === q.date)} onClick=${() => pickDay(d)}><span>${niceDate(d)}</span><span class=${'mono fare' + (d === q.date ? ' low' : '')}>${d === q.date && cheap ? money(cheap.price, cheap.currency) : 'Search'}</span></button>`)}</div>
      <button type="button" class="dayarrow" aria-label="Later dates" onClick=${() => move(7)}>${ic('caret-right-bold', 18)}</button></div>` : null}
    <div class="cols">
      <details class="glass pad side filt" open=${window.innerWidth > 900} style="flex: 1 1 230px"><summary><h3 class="row" style="gap: 10px">${ic('sliders-horizontal', 20)}Filters</h3><span class="lbl">Show / hide</span></summary><div class="stack" style="padding-top: 14px">
        <fieldset style="border: 0; margin: 0; padding: 0"><legend class="lbl" style="padding: 0">Stops</legend>
          ${[[0, 'Non-stop'], [1, '1 stop or more']].map(([n, l]) => html`<label class="check" for=${'st' + n}><input id=${'st' + n} type="checkbox" checked=${!!stops[n]} onChange=${() => setStops(Object.assign({}, stops, { [n]: !stops[n] }))} />${l}</label>`)}</fieldset>
        <fieldset class="hr" style="border-width: 1px 0 0; margin: 0; padding: 14px 0 0"><legend class="lbl" style="padding: 0">Airlines</legend>
          ${airlines.map(([c, n]) => html`<label class="check" for=${'al' + c}><input id=${'al' + c} type="checkbox" checked=${!off[c]} onChange=${() => setOff(Object.assign({}, off, { [c]: !off[c] }))} />${n}</label>`)}</fieldset>
      </div></details>
      <div class="main stack" id="results-top" style="gap: 10px">
        <div class="row between"><${Seg} label="Sort" options=${[['best', 'Best'], ['cheapest', 'Cheapest'], ['fastest', 'Fastest']]} value=${sort} onChange=${setSort} /><span class="lbl">${mode} · ${vis.length} of ${all.length} flights</span></div>
        ${!all.length ? html`<div class="glass empty"><h3>No flights found</h3><p style="margin-top: 8px">The airlines returned nothing for this search. Try another date or nearby airport.</p></div>`
          : !vis.length ? html`<div class="glass empty"><h3>No flights match these filters</h3><p style="margin-top: 8px">Tick more airlines or allow stops to see fares again.</p></div>` : null}
        <div class="stack swapin" key=${q.date + sort} style="gap: 10px">${shown.map((o) => html`<article class="glass result compact fl" key=${o.id}>
          <div class="body"><div class="row">${logo(o.code)}<h3 class="grow">${o.airline}</h3>
            ${S.duffel && S.duffel.mode === 'test' && o.code === 'ZZ' ? html`<span class="pill good">Bookable in test mode</span>` : null}
            ${best && o.id === best.id ? html`<span class="pill tag">Best value</span>` : cheap && o.id === cheap.id ? html`<span class="pill tag">Cheapest</span>` : null}</div>
            ${o.legs.map((l) => html`<${Leg} l=${l} />`)}</div>
          <div class="stub"><span class="price num">${money(o.price, o.currency)}</span><span class="muted" style="font-size: 12px">${tripLabel(q)} · ${PAX[q.pax][0]} · ${o.bagText || o.bag + ' kg bag'} · taxes included</span>
            ${o.conditions && o.conditions.refund && o.conditions.refund.allowed ? html`<span class="good" style="font-size: 12px; font-weight: 600">Refundable</span>` : html`<span class="muted" style="font-size: 12px">Non-refundable</span>`}
            ${agent ? html`<span class="good" style="font-size: 13px; font-weight: 600">You earn ${money(commOf(o.price, agent.commission, o.currency), o.currency)}</span>` : null}
            <button class="btn primary sm" style="margin-top: 8px" onClick=${() => pick(o)}>Select ${Arrow}</button></div>
        </article>`)}</div>
        ${pager}
      </div>
    </div>
  <//>`;
}
""")

block("function FareBox({ children }) {", "function PayFields(", r"""function FareBox({ children }) {
  const o = S.offer, q = S.query, p = flightPrice(o, Store.st.settings), ex = extrasTotal(), cur = o.currency, last = o.legs[o.legs.length - 1];
  return html`<aside class="glass pad stack side" aria-label="Fare summary"><h3>Your fare</h3>
    <div class="row" style="font-size: 30px; font-weight: 600; letter-spacing: -.03em; gap: 10px">${o.legs[0].from} ${To} ${q.trip === 'multi' ? last.to : o.legs[0].to}</div>
    <p class="mono soft" style="font-size: 13px">${o.airline} · ${tripLabel(q)} · ${CABINS[q.cabin][0]} · ${PAX[q.pax][0]}</p>
    <div class="hr stack" style="padding-top: 14px; gap: 2px"><span class="lbl">Total, taxes included</span><span class="total num">${money(p.price + ex, cur)}</span>${ex ? html`<span class="muted" style="font-size: 13px">Fare ${money(p.price, cur)} + extras ${money(ex, cur)}</span>` : null}
      ${o.expiresAt ? html`<span class="muted" style="font-size: 13px">Price held until ${stamp(o.expiresAt)}</span>` : null}</div>
    ${children}</aside>`;
}
const TITLES = [['mr', 'Mr'], ['ms', 'Ms'], ['mrs', 'Mrs'], ['miss', 'Miss'], ['dr', 'Dr']];
const PPT_COUNTRIES = [['PK', 'Pakistan'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['GB', 'United Kingdom'], ['US', 'United States'], ['QA', 'Qatar'], ['OM', 'Oman'], ['IN', 'India'], ['BD', 'Bangladesh'], ['AF', 'Afghanistan']];
const ageOn = (dob, on) => { const a = parseDate(dob), b = parseDate(on); let y = b.getUTCFullYear() - a.getUTCFullYear(); if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--; return y; };
const e164 = (s) => { let d = String(s || '').replace(/[^\d+]/g, ''); if (d.startsWith('00')) d = '+' + d.slice(2); else if (d.startsWith('0')) d = '+92' + d.slice(1); else if (d && !d.startsWith('+')) d = '+' + d; return /^\+\d{8,15}$/.test(d) ? d : null; };
const condText = (c, cur) => !c ? 'Ask the airline' : !c.allowed ? 'Not allowed' : c.fee ? `Allowed, fee ${money(c.fee, c.currency || cur)}` : c.fee === 0 ? 'Allowed, no fee' : 'Allowed, airline fee may apply';
const blankPax = (p, i) => ({ id: p.id, type: p.type || 'child', age: p.age, title: p.type === 'adult' ? (i ? 'ms' : 'mr') : 'miss', gender: i && p.type === 'adult' ? 'f' : 'm', first: '', last: '', dob: '', ppt: '', pcountry: 'PK', pexp: '' });
function Travellers() {
  const o = S.offer, pax = (o && o.passengers) || [];
  const [list, setList] = useState(() => (S.travs && S.travs.length === pax.length ? S.travs : pax.map(blankPax)));
  const [c, setC] = useState(() => ({ email: (S.trav && S.trav.email) || (S.user && S.user.email) || '', phone: (S.trav && S.trav.phone) || (S.user && S.user.phone) || '', wa: S.trav ? S.trav.wa : true })), [err, setErr] = useState({});
  if (!o) return html`<${Results} />`;
  const first = o.legs[0].date, last = o.legs[o.legs.length - 1].date, setP = (i, patch) => setList(list.map((t, k) => (k === i ? Object.assign({}, t, patch) : t))), bc = bind(c, setC, 't');
  const next = (to) => { const e = {};
    list.forEach((t, i) => { const k = 'p' + i;
      if (!t.first.trim()) e[k + 'first'] = 'Enter the first name as on the passport.'; else if (!/^[A-Za-z][A-Za-z '-]*$/.test(t.first.trim())) e[k + 'first'] = 'Use English letters only, as on the passport.';
      if (!t.last.trim()) e[k + 'last'] = 'Enter the surname as on the passport.'; else if (!/^[A-Za-z][A-Za-z '-]*$/.test(t.last.trim())) e[k + 'last'] = 'Use English letters only, as on the passport.';
      if (!t.dob) e[k + 'dob'] = 'Enter the date of birth.';
      else if (t.type === 'adult' && ageOn(t.dob, first) < 18) e[k + 'dob'] = 'An adult must be 18 or older on the day of travel.';
      else if (t.type !== 'adult' && ageOn(t.dob, first) !== +t.age && ageOn(t.dob, last) !== +t.age) e[k + 'dob'] = `You searched for a child aged ${t.age}. The date of birth must match that age when travelling.`;
      if (o.passportRequired && !t.ppt.trim()) e[k + 'ppt'] = 'This airline needs the passport number.';
      if ((o.passportRequired || t.ppt.trim()) && !t.pexp) e[k + 'pexp'] = 'Enter the passport expiry date.';
      else if (t.pexp && t.pexp < last) e[k + 'pexp'] = 'The passport must be valid on the day of travel.'; });
    if (!/^\S+@\S+\.\S+$/.test(c.email)) e.email = 'Enter an email address like name@example.com.';
    if (!e164(c.phone)) e.phone = 'Enter a mobile number, like 0300 1234567 or +971 50 123 4567.';
    setErr(e); if (Object.keys(e).length) return toast('Check the highlighted details');
    const lead = list[0], cap = (s) => (TITLES.find((x) => x[0] === s) || [s, s])[1];
    setS({ travs: list, trav: { title: cap(lead.title), first: lead.first.trim(), last: lead.last.trim(), email: c.email.trim(), phone: e164(c.phone), wa: c.wa } }); go(to === 'extras' ? 'extras' : 'payment'); };
  const fromSaved = (v) => { setP(0, { title: String(v.title || 'mr').toLowerCase(), first: v.first || '', last: v.last || '', dob: v.dob || '', ppt: v.ppt || '', pexp: v.pexp || '' }); setC(Object.assign({}, c, { email: v.email || c.email, phone: v.phone || c.phone })); };
  return html`<${Shell} checkout=${true}>
    <${Steps} labels=${FLOW} now=${1} /><${AGENT_BANNER} /><h1>Who's flying?</h1>
    <div class="cols"><div class="main stack">
      <section class="glass pad stack"><div class="row">${logo(o.code)}<h3 class="grow">${o.airline} · ${apCity(o.legs[0].from)} to ${apCity(o.legs[0].to)}</h3><a class="link" href="#results">Change flight</a></div>
        ${o.legs.map((l) => html`<${Leg} l=${l} />`)}
        <div class="hr row top" style="padding-top: 14px; gap: 12px 32px; font-size: 15px">
          <span class="stack grow" style="gap: 3px"><span class="lbl">Baggage</span>${bagText(o)}</span>
          <span class="stack grow" style="gap: 3px"><span class="lbl">Date change</span>${condText(o.conditions && o.conditions.change, o.currency)}</span>
          <span class="stack grow" style="gap: 3px"><span class="lbl">Cancellation</span>${condText(o.conditions && o.conditions.refund, o.currency)}</span></div>
        ${o.legs[0].fareBrand ? html`<p class="muted" style="font-size: 13px">Fare: ${o.legs[0].fareBrand}${o.conditionsUrl ? html` · <a class="link" style="padding: 0" href=${o.conditionsUrl} target="_blank" rel="noopener">Conditions of carriage</a>` : null}</p>` : null}
        ${S.offerNote ? html`<p class="note" role="status">${S.offerNote}</p>` : null}</section>
      ${list.map((t, i) => { const k = 'p' + i, pb = (f) => ({ id: `${k}-${f}`, value: t[f], onInput: (ev) => setP(i, { [f]: ev.target.value }) });
        return html`<section class="glass pad stack" key=${t.id}><h3>${i ? `Passenger ${i + 1}` : 'Lead passenger'} <span class="muted" style="font-weight: 500; font-size: 15px">· ${t.type === 'adult' ? 'Adult' : `Child, age ${t.age}`}</span></h3>
          ${i === 0 ? html`<${SavedPicker} t=${{}} setT=${fromSaved} /><p class="soft" style="font-size: 15px">Enter names exactly as they appear on the passport.</p>` : null}
          <div class="row top"><${F} label="Title" id=${k + '-title'} w="1 1 100px"><select ...${pb('title')}>${TITLES.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
            <${F} label="First and middle names" id=${k + '-first'} err=${err[k + 'first']} w="3 1 200px"><input autocomplete=${i ? 'off' : 'given-name'} ...${pb('first')} /><//>
            <${F} label="Surname" id=${k + '-last'} err=${err[k + 'last']} w="3 1 200px"><input autocomplete=${i ? 'off' : 'family-name'} ...${pb('last')} /><//></div>
          <div class="row top"><${F} label="Gender" id=${k + '-gender'} hint="As on the passport" w="1 1 120px"><select ...${pb('gender')}><option value="m">Male</option><option value="f">Female</option></select><//>
            <${F} label="Date of birth" id=${k + '-dob'} err=${err[k + 'dob']} w="1 1 160px"><input type="date" max=${todayIso()} ...${pb('dob')} /><//>
            <${F} label="Passport number" id=${k + '-ppt'} err=${err[k + 'ppt']} hint=${o.passportRequired ? 'Required by this airline' : 'Optional'} w="1 1 160px"><input class="mono" ...${pb('ppt')} /><//>
            <${F} label="Issued by" id=${k + '-pcountry'} w="1 1 160px"><select ...${pb('pcountry')}>${PPT_COUNTRIES.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select><//>
            <${F} label="Passport expiry" id=${k + '-pexp'} err=${err[k + 'pexp']} w="1 1 160px"><input type="date" ...${pb('pexp')} /><//></div></section>`; })}
      <section class="glass pad stack"><h3>Contact details</h3><p class="soft" style="font-size: 15px">The e-ticket and any schedule changes go here. The airline gets these too.</p>
        <div class="row top"><${F} label="Email" id="t-email" err=${err.email}><input type="email" autocomplete="email" ...${bc('email')} /><//>
          <${F} label="Mobile number" id="t-phone" err=${err.phone} hint="Pakistani numbers can start with 0"><input type="tel" autocomplete="tel" placeholder="+92 300 0000000" ...${bc('phone')} /><//></div>
        <label class="check" for="t-wa"><input id="t-wa" type="checkbox" checked=${c.wa} onChange=${() => setC(Object.assign({}, c, { wa: !c.wa }))} />Also send my e-ticket on WhatsApp</label></section>
    </div>
    <${FareBox}><button class="btn primary big wide" onClick=${next}>Continue to payment ${Arrow}</button><button class="btn wide" onClick=${() => next('extras')}>Add seats and bags</button><p class="muted" style="font-size: 13px">You are not charged until the next step.</p><//></div>
  <//>`;
}
""")

block("function Payment() {", "function CopyRef(", r"""function Payment() {
  const agent = S.agentMode ? agentOf(S.agentId) : null, [bk, setBk] = useState({ busy: false, err: '' }), [ask, setAsk] = useState(null);
  const run = (status, method) => { if (bk.busy) return; setAsk(null); setBk({ busy: true, err: '' });
    bookFlight(status, method).then(() => { setBk({ busy: false, err: '' }); go('ticket'); }, (e) => setBk({ busy: false, err: e.message })); };
  const P = usePayment((m) => { setBk({ busy: false, err: '' }); setAsk({ status: m === 'bank' ? 'pending' : 'ticketed', method: m }); });
  if (!S.offer || !S.trav || !S.travs) return html`<${Travellers} />`;
  const o = S.offer, cur = o.currency, p = flightPrice(o, Store.st.settings), ex = extrasTotal(), total = +(p.price + ex).toFixed(2);
  const commission = agent ? commOf(p.price, agent.commission, cur) : 0, net = +(total - commission).toFixed(2), netPkr = toPkr(net, cur), busy = bk.busy || P.busy;
  const fromWallet = (status) => { if (status === 'ticketed' && !canAfford(agent, netPkr)) return toast('Not enough wallet balance or credit. Top up the wallet first.'); setBk({ busy: false, err: '' }); setAsk({ status, method: 'wallet' }); };
  return html`<${Shell} checkout=${true}>
    <${Steps} labels=${FLOW} now=${2} /><${AGENT_BANNER} /><h1>${agent ? 'Issue from wallet' : 'Pay your way'}</h1>
    <div class="cols"><div class="main stack">
      ${agent ? html`<section class="glass pad stack"><h3>${agent.name} wallet</h3>
        <div class="row top"><div class="cell"><span class="lbl">Customer fare</span><span class="big num">${money(total, cur)}</span></div><div class="cell"><span class="lbl">Your commission ${agent.commission}%</span><span class="big num good">${money(commission, cur)}</span></div>
          <div class="cell"><span class="lbl">Deducted from wallet</span><span class="big num">${money(netPkr)}</span><span class="muted" style="font-size: 13px">${money(net, cur)} at ${fxRate(cur)} PKR</span></div><div class="cell"><span class="lbl">Wallet after</span><span class="big num">${money(agent.wallet - netPkr)}</span></div></div>
        <p class="soft" style="font-size: 15px">Issuing books with the airline and deducts the net fare now. It cannot be undone. ${o.holdAllowed ? 'Holding books the seats with the airline without charging the wallet; issue before the airline deadline.' : 'This fare cannot be held.'}</p>
        <div class="row"><button class="btn primary big" disabled=${busy} onClick=${() => fromWallet('ticketed')}>${bk.busy ? 'Booking with the airline…' : html`Issue ticket, deduct ${money(netPkr)} ${Arrow}`}</button>${o.holdAllowed ? html`<button class="btn big" disabled=${busy} onClick=${() => fromWallet('hold')}>Hold booking</button>` : null}</div></section>`
      : html`<${PayPanel} P=${P} />`}
      ${ask ? html`<section class="glass pad stack" role="dialog" aria-label="Confirm your booking" style="border-color: #fff">
        <h3>Confirm your booking</h3>
        <div class="row" style="gap: 10px">${logo(o.code, 34)}<strong>${o.airline}</strong><span class="soft">· ${tripLabel(S.query)} · ${CABINS[S.query.cabin][0]}</span></div>
        ${o.legs.map((l) => html`<${Leg} l=${l} />`)}
        <div class="hr row top" style="padding-top: 14px; gap: 12px 32px; font-size: 15px">
          <span class="stack grow" style="gap: 3px"><span class="lbl">Passengers</span>${S.travs.map((t) => html`<span>${(TITLES.find((x) => x[0] === t.title) || ['', ''])[1]} ${t.first} ${t.last}</span>`)}</span>
          <span class="stack grow" style="gap: 3px"><span class="lbl">Contact</span><span>${S.trav.email}</span><span>${S.trav.phone}</span></span>
          <span class="stack grow" style="gap: 3px"><span class="lbl">${ask.status === 'ticketed' ? 'You pay now' : 'Total, not charged yet'}</span><strong class="num" style="font-size: 22px">${money(ask.status === 'ticketed' ? total : p.price, cur)}</strong><span class="muted" style="font-size: 13px">${ask.method === 'wallet' ? (ask.status === 'ticketed' ? `Wallet pays ${money(netPkr)}` : 'Held, wallet not charged') : PAY[ask.method]}</span></span></div>
        <p class="soft" style="font-size: 14px">${ask.status === 'ticketed' ? 'The ticket is issued as soon as you confirm. Check the names match the passports.' : 'The seats are held with the airline. The ticket is issued once payment is made.'}</p>
        <div class="row"><button class="btn primary big" onClick=${() => run(ask.status, ask.method)}>${ask.status === 'ticketed' ? 'Confirm and book' : 'Confirm and hold'} ${Arrow}</button><button class="btn big" onClick=${() => setAsk(null)}>Go back</button></div></section>` : null}
      ${bk.err ? html`<div class="alert stack" role="alert"><strong>${o.airline} did not confirm this booking.</strong><span>${bk.err}</span><span class="muted">Nothing has been charged.</span>
        ${S.duffel && S.duffel.mode === 'test' && o.code !== 'ZZ' ? html`<span style="color: var(--ink2)">In Duffel test mode most real airlines can be searched but not booked; they answer with errors like this one on purpose. Pick a <strong>Duffel Airways</strong> flight to test the whole booking.</span>` : null}
        <a class="btn sm" style="align-self: flex-start" href="#results">Choose another flight</a></div>` : null}
      ${ex && (P.m === 'bank' || agent) ? html`<p class="note">Seats and bags are only booked when the ticket is issued straight away. A held booking does not keep them.</p>` : null}
      ${!agent && P.m === 'bank' && !o.holdAllowed ? html`<p class="note">This fare must be paid straight away, so bank transfer is not available for it.</p>` : null}
    </div>
    <${FareBox}>${agent ? null : html`<button class="btn primary big wide" disabled=${busy} onClick=${P.pay}>${bk.busy ? 'Booking with the airline…' : P.busy ? 'Processing…' : P.m === 'bank' ? 'Book and pay by transfer' : 'Pay ' + money(total, cur)} ${busy ? null : Arrow}</button>`}
      <p class="muted" style="font-size: 13px">${S.trav.title} ${S.trav.first} ${S.trav.last} · ${S.trav.email}${S.travs.length > 1 ? ` · and ${S.travs.length - 1} more` : ''}</p><//></div>
  <//>`;
}
""")
open(sys.argv[2], 'w', encoding='utf-8').write(src)
print('part 2 ok')
