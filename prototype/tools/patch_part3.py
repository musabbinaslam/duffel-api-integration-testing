# Part 3: e-ticket, manage booking, seats and bags, agent and admin screens, app shell.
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

# ---- e-ticket
rep("""${b.status === 'ticketed' ? `In the live system the e-ticket goes to ${b.customer.email} and by WhatsApp. In this preview it is shown here.` : b.status === 'pending' ? 'Transfer the total to the bank account shown at payment. The ticket is issued once admin verifies it.' : b.status === 'hold' ? 'Issue the ticket from Agent portal › Bookings before the hold expires.' : `Refund ${money(b.refund || 0)}.`}""",
    """${b.status === 'ticketed' ? (b.orderId && !b.liveMode ? `Booked with the airline in Duffel test mode: no real seat or ticket. In the live system the e-ticket goes to ${b.customer.email}.` : `The e-ticket goes to ${b.customer.email} and by WhatsApp.`) : b.status === 'pending' ? `Transfer the total to the bank account shown at payment. The seats are held with the airline${b.payBy ? ' until ' + stamp(b.payBy) : ''}; the ticket is issued once admin verifies the transfer.` : b.status === 'hold' ? `Issue the ticket from Agent portal › Bookings${b.payBy ? ' before ' + stamp(b.payBy) : ' before the hold expires'}.` : `Refund ${bm(b, 'refund')}.`}""")
rep("""<span class="mono soft" style="font-size: 13px">Booked ${stamp(b.createdAt)}</span></div>
        <div class="row top" style="gap: 14px 32px"><span class="stack" style="gap: 3px"><span class="lbl">Passenger</span><strong>${(b.customer.last + ' / ' + b.customer.first + ' ' + b.customer.title).toUpperCase()}</strong></span>
          <span class="stack" style="gap: 3px"><span class="lbl">Airline PNR</span><span class="mono">${b.status === 'ticketed' ? b.pnr : 'Issued with the ticket'}</span></span>""",
    """<span class="mono soft" style="font-size: 13px">Booked ${stamp(b.createdAt)}${b.orderId ? html`<br />${b.liveMode ? 'Live' : 'Test'} order ${b.orderId}` : null}</span></div>
        <div class="row top" style="gap: 14px 32px"><span class="stack" style="gap: 3px"><span class="lbl">Passenger${(b.passengers || []).length > 1 ? 's' : ''}</span><strong>${(b.customer.last + ' / ' + b.customer.first + ' ' + b.customer.title).toUpperCase()}</strong>${(b.passengers || []).slice(1).map((n) => html`<strong>${n.toUpperCase()}</strong>`)}</span>
          <span class="stack" style="gap: 3px"><span class="lbl">Airline PNR</span><span class="mono">${b.pnr && (b.orderId || b.status === 'ticketed') ? b.pnr : 'Issued with the ticket'}</span></span>""")
rep("""<span class="price num">${money(b.price)}</span><span class="soft" style="font-size: 14px">${PAY[b.payMethod]} · ${b.pax}</span>""",
    """<span class="price num">${bm(b, 'price')}</span><span class="soft" style="font-size: 14px">${PAY[b.payMethod]} · ${b.pax}</span>""")
rep("""<span class="stack" style="gap: 3px"><span class="lbl">Ticket number</span><span class="mono">${b.status === 'ticketed' ? b.ticketNo : 'Not issued yet'}</span></span>""",
    """<span class="stack" style="gap: 3px"><span class="lbl">Ticket number</span><span class="mono">${b.status === 'ticketed' && b.ticketNo ? b.ticketNo : 'Not issued yet'}</span></span>""")

# ---- manage booking: cancel and change through the airline
block("function Manage() {", "// Hotels: search", r"""function useFlightCancel(b, by) {
  const [st, setSt] = useState({ step: '', quote: null, err: '' }), reset = () => setSt({ step: '', quote: null, err: '' });
  const start = () => { if (!b) return; if (!b.orderId) return setSt({ step: 'confirm', quote: null, err: '' }); setSt({ step: 'quoting', quote: null, err: '' });
    api('POST', `/api/orders/${b.orderId}/cancel-quote`).then((j) => setSt({ step: 'confirm', quote: j.cancellation, err: '' }), (e) => setSt({ step: '', quote: null, err: e.message })); };
  const confirm = () => { if (!b.orderId) { cancelBooking(b, by); reset(); return toast('Booking cancelled'); }
    const quote = st.quote; setSt({ step: 'cancelling', quote, err: '' });
    api('POST', `/api/cancellations/${quote.id}/confirm`).then((j) => { cancelBooking(bookingOf(b.id) || b, by, j.cancellation); reset(); toast('Booking cancelled with the airline'); }, (e) => setSt({ step: 'confirm', quote, err: e.message })); };
  return { st, start, confirm, reset };
}
function CancelBox({ C, b, admin }) {
  const s = C.st;
  if (s.step === 'quoting') return html`<p class="note" role="status">Asking the airline what it refunds…</p>`;
  if (!s.step) return s.err ? html`<p class="alert" role="alert">${s.err}</p>` : null;
  const paid = paidStatus(b), q = s.quote, cu = b.cur ? b.cur.currency : null;
  let msg;
  if (q) { const r = Math.min(q.refundAmount, b.cur ? b.cur.price : q.refundAmount);
    msg = !paid ? 'Nothing has been charged, so there is nothing to refund. The seats go back to the airline.'
      : admin ? `The airline returns ${money(q.refundAmount, q.refundCurrency)} of the ${bm(b, 'supplier')} paid for it. The customer is refunded ${money(r, cu || q.refundCurrency)}${b.channel === 'agent' ? ', less agent commission, to the agent wallet' : ''}.`
      : r > 0 ? `You will be refunded ${money(r, cu || q.refundCurrency)}.` : 'This fare is non-refundable, so no money comes back.';
    if (q.expiresAt) msg += ` This quote is valid until ${stamp(q.expiresAt)}.`; }
  else msg = paid ? `You will be refunded ${money(b.price - cancelFee(b))} after the ${money(cancelFee(b))} cancellation fee.` : 'Nothing has been charged, so there is nothing to refund.';
  return html`<div class="alert stack" role="alert"><strong style="color: var(--ink)">Cancel this booking?</strong><span style="color: var(--ink2)">${msg} This cannot be undone.</span>${s.err ? html`<span>${s.err}</span>` : null}
    <div class="row"><button class="btn primary sm" onClick=${C.reset}>Keep booking</button><button class="btn danger sm" disabled=${s.step === 'cancelling'} onClick=${C.confirm}>${s.step === 'cancelling' ? 'Cancelling with the airline…' : 'Yes, cancel booking'}</button></div></div>`;
}
function applyChange(b, j) {
  const o = j.order, cu = (b.cur && b.cur.currency) || o.currency, amt = +j.change.amount || 0;
  const cur = Object.assign({}, b.cur, { price: +((b.cur ? b.cur.price : 0) + amt).toFixed(2), supplier: o.amount, changes: +(((b.cur && b.cur.changes) || 0) + amt).toFixed(2) });
  Store.put('bookings', b.id, Object.assign({}, b, { legs: o.legs, travelDate: o.legs[0].date, ticketNo: ticketsOf(o) || b.ticketNo, cur, price: toPkr(cur.price, cu), supplier: toPkr(o.amount, cu),
    events: (b.events || []).concat([{ at: nowIso(), text: `Flight changed with the airline${amt ? ', ' + (amt > 0 ? 'paid ' : 'refunded ') + money(Math.abs(amt), j.change.currency) : ', no charge'}` }]) }));
  const agent = b.channel === 'agent' && amt > 0 ? agentOf(b.agentId) : null;
  if (agent) moveWallet(agent, -toPkr(amt, cu), `Change ${b.id}`, b.id);
}
function ChangePanel({ b, onClose }) {
  const [leg, setLeg] = useState(0), [date, setDate] = useState(b.legs[0].date), [st, setSt] = useState({ step: '', offers: null, err: '', picked: null });
  const quote = () => { setSt({ step: 'quoting', offers: null, err: '' });
    api('POST', `/api/orders/${b.orderId}/change-quote`, { sliceId: b.legs[leg].sliceId, date }).then((j) => setSt({ step: 'pick', offers: j.offers.slice(0, 6), err: j.offers.length ? '' : 'The airline has no flights to change to on that date. Try another date.' }), (e) => setSt({ step: '', offers: null, err: e.message })); };
  const confirm = (x) => { setSt(Object.assign({}, st, { step: 'confirming', picked: x.id, err: '' }));
    api('POST', '/api/changes', { changeOfferId: x.id, expectAmount: x.changeAmount }).then((j) => { applyChange(bookingOf(b.id) || b, j); toast('Flight changed with the airline'); onClose(); }, (e) => setSt(Object.assign({}, st, { step: 'pick', err: e.message }))); };
  return html`<div class="card pad stack" style="border: 1px solid var(--line2)"><h3>Change a flight</h3>
    ${b.legs.length > 1 ? html`<${Seg} label="Flight to change" options=${b.legs.map((l, i) => [i, `${l.from} → ${l.to}`])} value=${leg} onChange=${(v) => { setLeg(v); setDate(b.legs[v].date); setSt({ step: '', offers: null, err: '' }); }} />` : null}
    <div class="row end"><${F} label="New date" id="chg-date"><input id="chg-date" type="date" min=${todayIso()} value=${date} onInput=${(e) => setDate(e.target.value)} /><//>
      <button class="btn primary" disabled=${st.step === 'quoting'} onClick=${quote}>${st.step === 'quoting' ? 'Asking the airline…' : 'Find flights'}</button><button class="btn" onClick=${onClose}>Close</button></div>
    ${st.err ? html`<p class="alert" role="alert">${st.err}</p>` : null}
    ${(st.offers || []).map((x) => html`<div class="row hr" style="padding-top: 12px; align-items: center" key=${x.id}><div class="stack grow" style="gap: 4px">${x.add.map((l) => html`<${Leg} l=${l} />`)}${x.add[0] && x.add[0].fareBrand ? html`<span class="lbl" style="letter-spacing: .04em">Fare: ${x.add[0].fareBrand}</span>` : null}</div>
      <div class="stack" style="gap: 2px; text-align: right"><span class="lbl">${x.changeAmount < 0 ? 'Refund' : 'To pay'}</span><strong class="num">${x.changeAmount ? money(Math.abs(x.changeAmount), x.changeCurrency) : 'No charge'}</strong>${x.penalty ? html`<span class="muted" style="font-size: 12px">includes ${money(x.penalty, x.changeCurrency)} fee</span>` : null}
        <button class="btn sm primary" disabled=${st.step === 'confirming'} onClick=${() => confirm(x)}>${st.step === 'confirming' && st.picked === x.id ? 'Changing…' : 'Choose'}</button></div></div>`)}
  </div>`;
}
function Manage() {
  const [f, setF] = useState({ ref: S.lastRef || '', last: '' }), [found, setFound] = useState(S.lastRef || ''), [msg, setMsg] = useState(''), [remote, setRemote] = useState(null), [busy, setBusy] = useState(false), [chg, setChg] = useState(false);
  const b = bind(f, setF, 'm'), bk = bookingOf(found), C = useFlightCancel(bk, 'customer');
  const find = (e) => { e.preventDefault(); C.reset(); setChg(false); setRemote(null); const r = f.ref.trim().toUpperCase(), sur = f.last.trim().toLowerCase();
    if (!r) return setMsg('Enter the booking reference from your e-ticket or voucher.');
    const x = bookingOf(r) || Store.st.bookings.find((y) => y.pnr && String(y.pnr).toUpperCase() === r);
    if (x && (!sur || x.customer.last.toLowerCase() === sur)) { setMsg(''); return setFound(x.id); }
    setFound('');
    if (!/^[A-Z0-9]{6}$/.test(r)) return setMsg('We could not find a booking with that reference and surname. Check both and try again.');
    setBusy(true); setMsg('');
    api('GET', '/api/orders?ref=' + r).then((j) => { setBusy(false); const o = (j.orders || []).find((y) => !sur || y.passengers.some((p) => String(p.family_name).toLowerCase() === sur));
      if (!o) return setMsg('We could not find a booking with that reference and surname. Check both and try again.'); learnPlaces([o]); setRemote(o); }, (e2) => { setBusy(false); setMsg(e2.message); }); };
  const sync = () => syncBooking(bk).then(() => toast('Updated from the airline'), (e) => toast(e.message));
  const canChange = bk && bk.orderId && bk.status === 'ticketed' && !(bk.conditions && bk.conditions.change && bk.conditions.change.allowed === false);
  return html`<${Shell} section="manage">
    <h1 style="margin-top: 20px">Manage booking</h1>
    <form class="glass pad row top" onSubmit=${find}><${F} label="Booking or airline reference" id="m-ref" hint="PW… or the 6-character airline PNR"><input class="mono" autocomplete="off" style="text-transform: uppercase" ...${b('ref')} /><//><${F} label="Surname" id="m-last" hint="As on the booking"><input ...${b('last')} /><//>
      <button class="btn primary" type="submit" disabled=${busy} style="min-height: 50px; margin-bottom: 0; align-self: flex-start; margin-top: 24px">${busy ? 'Searching…' : 'Find booking'}</button></form>
    ${msg ? html`<p class="alert" role="alert">${msg}</p>` : null}
    ${remote ? html`<section class="glass pad stack"><div class="row"><h2 class="grow">Airline booking <span class="mono">${remote.bookingReference}</span></h2><${Pill} status=${remote.status} /></div>
      <p class="row" style="gap: 10px">${logo(remote.code, 34)}<strong>${remote.airline}</strong></p>${remote.legs.map((l) => html`<${Leg} l=${l} />`)}
      <p class="soft">${remote.passengers.map((p) => `${p.title ? p.title.toUpperCase() + ' ' : ''}${p.given_name} ${p.family_name}`).join(' · ')}</p>
      <p class="note">This booking was not made on this website, so it is shown read-only. Contact us to change or cancel it.</p></section>` : null}
    ${bk ? html`<section class="glass pad stack">
      <div class="row"><h2 class="grow">Booking <span class="mono">${bk.id}</span></h2><${Pill} status=${bk.status} /></div>
      ${bk.type === 'flight' ? html`<p class="row" style="gap: 10px">${logo(bk.code, 34)}<span><strong>${bk.airline}</strong> · ${apCity(bk.from)} to ${apCity(bk.to)}${bk.pnr && bk.orderId ? html` · PNR <span class="mono">${bk.pnr}</span>` : null}</span></p>${bk.legs.map((l) => html`<${Leg} l=${l} />`)}` : html`<p><strong>${bk.hotel}</strong> · ${bk.city} · ${bk.room}</p><p class="soft">${niceDate(bk.checkin, true)} to ${niceDate(bk.checkout, true)} · ${bk.nights} nights · ${bk.guests}</p>`}
      <div class="hr row top" style="padding-top: 14px; gap: 12px 32px"><span class="stack grow" style="gap: 3px"><span class="lbl">Traveller</span>${bk.customer.title} ${bk.customer.first} ${bk.customer.last}${(bk.passengers || []).length > 1 ? ` and ${bk.passengers.length - 1} more` : ''}</span>
        <span class="stack grow" style="gap: 3px"><span class="lbl">Payment</span>${bm(bk, 'price')} · ${PAY[bk.payMethod]}</span>${bk.status === 'cancelled' ? html`<span class="stack grow" style="gap: 3px"><span class="lbl">Refund</span>${bm(bk, 'refund')}</span>` : null}
        ${bk.conditions ? html`<span class="stack grow" style="gap: 3px"><span class="lbl">Change / refund</span>${condText(bk.conditions.change, bk.cur && bk.cur.currency)} / ${condText(bk.conditions.refund, bk.cur && bk.cur.currency)}</span>` : null}</div>
      ${bk.status === 'cancelled' ? html`<p class="okbox">This booking is cancelled.${bk.refund ? ` A refund of ${bm(bk, 'refund')} is being processed.` : ''}</p>` : html`<div class="row">
        <button class="btn primary" onClick=${() => { setS({ lastRef: bk.id }); go(bk.type === 'flight' ? 'ticket' : 'voucher'); }}>View ${bk.type === 'flight' ? 'e-ticket' : 'voucher'} ${Arrow}</button>
        ${canChange ? html`<button class="btn" onClick=${() => { C.reset(); setChg(true); }}>Change flight</button>` : null}
        <button class="btn danger" disabled=${C.st.step === 'quoting'} onClick=${() => { setChg(false); C.start(); }}>Cancel booking</button>
        ${bk.orderId ? html`<button class="btn sm" onClick=${sync}>Refresh from airline</button>` : null}</div>`}
      ${chg && bk.status !== 'cancelled' ? html`<${ChangePanel} b=${bk} onClose=${() => setChg(false)} />` : null}
      ${bk.status !== 'cancelled' ? html`<${CancelBox} C=${C} b=${bk} />` : null}
    </section>` : null}
  <//>`;
}

""")

# ---- seats and bags from the airline
block("const BAGS = [[0, 'None'", "// ---- deals", r"""const segPaxKey = (segId, paxId) => segId + '|' + paxId;
function extrasTotal() { const x = S.extras, o = S.offer; if (!x || !o) return 0; let t = 0;
  Object.values(x.seats || {}).forEach((s) => { if (s) t += s.amount; });
  Object.entries(x.bags || {}).forEach(([id, n]) => { const sv = (o.services || []).find((v) => v.id === id); if (sv && n) t += sv.amount * n; });
  return Math.round(t * 100) / 100; }
function extrasServices() { const x = S.extras, out = []; if (!x) return out;
  Object.values(x.seats || {}).forEach((s) => { if (s) out.push({ id: s.id, quantity: 1 }); });
  Object.entries(x.bags || {}).forEach(([id, n]) => { if (n) out.push({ id, quantity: +n }); }); return out; }
function extrasSummary() { const x = S.extras; if (!x || !extrasServices().length) return null;
  return { seats: Object.values(x.seats || {}).filter(Boolean).map((s) => s.designator).join(', '), bags: Object.values(x.bags || {}).reduce((t, n) => t + (+n || 0), 0), total: extrasTotal() }; }
const paxName = (i) => { const t = (S.travs || [])[i]; return t && t.first ? `${t.first} ${t.last}` : `Passenger ${i + 1}`; };
function FlightExtras() {
  const o = S.offer, [maps, setMaps] = useState(null), [mi, setMi] = useState(0), [pi, setPi] = useState(0), [err, setErr] = useState('');
  useEffect(() => { if (!o) return; api('GET', `/api/offers/${o.id}/seats`).then((j) => setMaps(j.seatMaps), (e) => { setErr(e.message); setMaps([]); }); }, [o && o.id]);
  if (!o || !S.trav) return html`<${Travellers} />`;
  const x = S.extras || { seats: {}, bags: {} }, set = (patch) => setS({ extras: Object.assign({ seats: {}, bags: {} }, x, patch) });
  const pax = o.passengers || [], p = pax[pi] || {}, m = maps && maps[mi];
  const segName = (segId) => { for (const l of o.legs) for (const sg of (l.segments || [])) if (sg.id === segId) return `${sg.from} → ${sg.to} · ${sg.no}`; return 'Flight'; };
  const seatBtn = (e) => { if (e.type !== 'seat') return html`<span style="width: 38px; height: 38px; display: inline-block; flex: 0 0 auto" aria-hidden="true"></span>`;
    const sv = e.services.find((s) => s.passengerId === p.id), key = segPaxKey(m.segmentId, p.id), mine = !!(x.seats[key] && x.seats[key].designator === e.designator);
    const other = pax.some((q) => q.id !== p.id && x.seats[segPaxKey(m.segmentId, q.id)] && x.seats[segPaxKey(m.segmentId, q.id)].designator === e.designator), dis = !sv || other;
    return html`<button type="button" class="mono" disabled=${dis} aria-pressed=${String(mine)} title=${sv ? `${e.designator} · ${sv.amount ? money(sv.amount, sv.currency) : 'free'}` : `${e.designator} · not available`}
      aria-label=${`Seat ${e.designator}${dis ? ', not available' : sv.amount ? ', ' + money(sv.amount, sv.currency) : ', free'}`}
      onClick=${() => set({ seats: Object.assign({}, x.seats, { [key]: mine ? null : { id: sv.id, designator: e.designator, amount: sv.amount } }) })}
      style=${`flex: 0 0 auto; width: 38px; height: 38px; border-radius: 9px; font-size: 11px; font-weight: 600; padding: 0; border: 1.5px solid ${mine ? '#fff' : sv && sv.amount ? 'var(--accent)' : 'var(--line2)'}; background: ${mine ? '#fff' : 'transparent'}; color: ${mine ? '#070A12' : '#fff'}; opacity: ${dis ? 0.22 : 1}`}>${e.designator}</button>`; };
  const bagSvcs = (o.services || []).filter((s) => s.type === 'baggage');
  const chosen = (maps || []).map((mm) => pax.map((q, i) => { const s = x.seats[segPaxKey(mm.segmentId, q.id)]; return s ? `${segName(mm.segmentId).split(' · ')[0]}, ${paxName(i)}: ${s.designator}` : null; }).filter(Boolean)).flat();
  return html`<${Shell} checkout=${true}>
    <${Steps} labels=${FLOW} now=${1} /><${AGENT_BANNER} /><h1>Seats and bags</h1><p class="soft" style="max-width: 560px">All optional. Prices come straight from the airline. Skip this step and the airline gives seats at check-in.</p>
    <div class="cols"><div class="main stack">
      <section class="glass pad stack"><h3>Choose seats</h3>
        ${maps == null ? html`<p class="soft" role="status">Loading the seat map from the airline…</p><div class="loadbar" aria-hidden="true"><i></i></div>` : !maps.length ? html`<p class="soft">${err || 'The airline does not offer seat selection for this fare. Seats are given at check-in.'}</p>` : html`
          ${maps.length > 1 ? html`<${Seg} fill=${true} label="Flight" options=${maps.map((mm, i) => [i, segName(mm.segmentId).split(' · ')[0]])} value=${mi} onChange=${setMi} />` : html`<p class="lbl">${segName(m.segmentId)}</p>`}
          ${pax.length > 1 ? html`<${Seg} fill=${true} label="Passenger" options=${pax.map((q, i) => [i, paxName(i)])} value=${pi} onChange=${setPi} />` : null}
          <div class="stack" style="gap: 5px; align-items: center; overflow: auto; max-height: 540px; padding: 6px 0"><span class="lbl">Front of aircraft</span>
            ${m.cabins.map((c) => c.rows.map((row, ri) => html`<div class="row" key=${ri} style="gap: 5px; flex-wrap: nowrap">${row.map((sec, si) => html`${si ? html`<span style="width: 20px; flex: 0 0 auto"></span>` : null}${sec.map(seatBtn)}`)}</div>`))}</div>
          <p class="muted" style="font-size: 14px">Grey outline: free. Coloured outline: paid seat, hover for the price. White: chosen. Faded: not available.</p>
          <p><strong>${chosen.length ? chosen.join(' · ') : 'No seats chosen'}</strong></p>`}
      </section>
      <section class="glass pad stack"><h3>Extra baggage</h3><p class="soft" style="font-size: 15px">Your fare already includes ${bagText(o)}.</p>
        ${!o.services ? html`<p class="soft" role="status">Loading bag prices…</p>` : !bagSvcs.length ? html`<p class="soft">The airline offers no extra bags for this fare.</p>` : bagSvcs.map((sv) => { const n = (x.bags || {})[sv.id] || 0, who = pax.findIndex((q) => sv.passengerIds.includes(q.id));
          return html`<div class="row cell" style="flex-direction: row; align-items: center; flex: 0 0 auto; gap: 14px" key=${sv.id}>
            <span class="stack grow" style="gap: 0"><strong>${sv.meta.type === 'carry_on' ? 'Cabin bag' : 'Checked bag'}${sv.meta.maximum_weight_kg ? ` up to ${sv.meta.maximum_weight_kg} kg` : ''}</strong><span class="muted" style="font-size: 13px">${who >= 0 ? paxName(who) : 'Passenger'} · ${sv.segmentIds.map((sid) => segName(sid).split(' · ')[0]).join(', ')}</span></span>
            <span class="num" style="font-weight: 700">${money(sv.amount, sv.currency)}</span>
            <${Stepper} label="Bags" value=${n} min=${0} max=${sv.maxQuantity || 1} set=${(v) => set({ bags: Object.assign({}, x.bags, { [sv.id]: v }) })} /></div>`; })}
      </section></div>
      <${FareBox}><button class="btn primary big wide" onClick=${() => go('payment')}>Continue to payment ${Arrow}</button><button class="link" onClick=${() => { setS({ extras: null }); go('payment'); }}>Skip extras</button><a class="link" href="#travellers">Back to traveller details</a><//></div>
  <//>`;
}

""")

# ---- agent bookings: issue and release go to the airline
rep("""  const [ask, setAsk] = useState('');
  const issue = (b) => { const net = b.price - b.commission; if (!canAfford(a, net)) return toast('Not enough wallet balance or credit. Top up the wallet first.');
    Store.put('bookings', b.id, Object.assign({}, b, { status: 'ticketed', events: (b.events || []).concat([{ at: nowIso(), text: 'Ticket issued from agent wallet' }]) })); moveWallet(a, -net, `Ticket ${b.id} · ${b.route}`, b.id); setAsk(''); toast('Ticket issued'); };""",
"""  const [ask, setAsk] = useState(''), [busy, setBusy] = useState('');
  const issue = (b) => { const net = b.price - b.commission; if (!canAfford(a, net)) return toast('Not enough wallet balance or credit. Top up the wallet first.'); setBusy(b.id);
    payHeld(b).then((nb) => { Store.put('bookings', b.id, Object.assign({}, nb, { status: 'ticketed', events: (b.events || []).concat([{ at: nowIso(), text: `Ticket issued from agent wallet${nb.ticketNo ? ' · ' + nb.ticketNo : ''}` }]) })); moveWallet(a, -net, `Ticket ${b.id} · ${b.route}`, b.id); setAsk(''); setBusy(''); toast('Ticket issued'); },
      (e) => { setBusy(''); toast(e.message); }); };
  const release = (b) => { setBusy(b.id); cancelAtAirline(b, 'agent').then(() => { setBusy(''); toast('Hold released'); }, (e) => { setBusy(''); toast(e.message); }); };""")
rep("""<span class="r num" style="font-weight: 600">${money(b.price)}</span><span class="r num good">${money(b.commission || 0)}</span><span><${Pill} status=${b.status} /></span>
      <span class="row" style="gap: 6px">${b.status === 'hold' ? html`<button class="btn sm" onClick=${() => setAsk(b.id)}>Issue ticket</button><button class="btn sm danger" onClick=${() => { cancelBooking(b, 'agent'); toast('Hold released'); }}>Release</button>`""",
    """<span class="r num" style="font-weight: 600">${bm(b, 'price')}</span><span class="r num good">${bm(b, 'commission')}</span><span><${Pill} status=${b.status} /></span>
      <span class="row" style="gap: 6px">${busy === b.id ? html`<span class="muted">Working with the airline…</span>` : b.status === 'hold' ? html`<button class="btn sm" onClick=${() => setAsk(b.id)}>Issue ticket</button><button class="btn sm danger" onClick=${() => release(b)}>Release</button>`""")

# ---- admin bookings list, trip cards
rep("""<span class="r num" style="font-weight: 600">${money(b.price)}</span><span class="r num good">${money(profitOf(b))}</span><span class="soft">${PAY[b.payMethod]}</span>""",
    """<span class="r num" style="font-weight: 600">${bm(b, 'price')}</span><span class="r num good">${money(profitOf(b))}</span><span class="soft">${PAY[b.payMethod]}</span>""")
rep("""<span class="lbl" style="letter-spacing: .04em">Ref ${x.id} · ${money(x.price)}""", """<span class="lbl" style="letter-spacing: .04em">Ref ${x.id} · ${bm(x, 'price')}""")
rep("""`${x.airline} · ${x.trip === 'return' ? 'Return' : 'One way'} · ${x.pax}`""", """`${x.airline} · ${tripLabel(x)} · ${x.pax}`""")

# ---- admin booking detail
block("function AdminBooking() {", "function MarkupCard(", r"""function AdminBooking() {
  const b = bookingOf(S.adminRef), C = useFlightCancel(b, 'admin'), [busy, setBusy] = useState(false);
  if (!b) return html`<${AdminBookings} />`;
  const pay = () => { setBusy(true); markPaid(b).then(() => { setBusy(false); toast(b.orderId ? 'Paid the airline and issued the ticket' : 'Marked as paid'); }, (e) => { setBusy(false); toast(e.message); }); };
  const sync = () => { setBusy(true); syncBooking(b).then(() => { setBusy(false); toast('Updated from the airline'); }, (e) => { setBusy(false); toast(e.message); }); };
  const k = (label, v) => html`<div class="kv"><span class="soft">${label}</span><span class="num">${v}</span></div>`;
  return html`<${Office} kind="admin" current="admin-bookings" title=${html`Booking <span class="mono">${b.id}</span>`} sub=${`${b.type === 'flight' ? 'Flight' : 'Hotel'} · booked ${stamp(b.createdAt)} · ${whoBooked(b)}`} actions=${html`<${Pill} status=${b.status} /><a class="btn sm" href="#admin-bookings">All bookings</a>`}>
    <div class="cols"><div class="main stack">
      <section class="card pad stack">${b.type === 'flight' ? html`<h3 class="row" style="gap: 12px">${logo(b.code, 40)}${b.airline} · ${apCity(b.from)} to ${apCity(b.to)}</h3>${b.legs.map((l) => html`<${Leg} l=${l} />`)}
          <p class="soft" style="font-size: 14px">${b.pax} · ${b.cabin} · PNR ${b.pnr && (b.orderId || b.status === 'ticketed') ? b.pnr : 'not issued'}${b.ticketNo && b.status === 'ticketed' ? ' · tickets ' + b.ticketNo : ''}</p>
          ${b.orderId ? html`<p class="mono muted" style="font-size: 12px">Duffel ${b.liveMode ? 'live' : 'test'} order ${b.orderId}${b.payBy && b.status !== 'ticketed' && b.status !== 'cancelled' ? ' · pay airline by ' + stamp(b.payBy) : ''}</p>` : null}`
        : html`<h3>${b.hotel}</h3><p class="soft">${b.area}, ${b.city} · ${b.room} · ${b.board}</p><p class="soft">${niceDate(b.checkin, true)} to ${niceDate(b.checkout, true)} · ${b.nights} nights · ${b.guests}</p>`}</section>
      <section class="card pad stack"><h3>Customer</h3><p><strong>${b.customer.title} ${b.customer.first} ${b.customer.last}</strong>${(b.passengers || []).length > 1 ? html`<span class="soft"> with ${b.passengers.slice(1).join(', ')}</span>` : null}</p><p class="soft">${b.customer.email} · ${b.customer.phone}</p></section>
      <section class="card pad stack"><h3>Money</h3>
        ${k('Supplier cost' + (b.orderId ? ' (paid to airline via Duffel)' : ''), bm(b, 'supplier'))}${k('Your markup', bm(b, 'markup'))}
        <div class="kv"><span class="soft">Customer price · ${PAY[b.payMethod]}</span><strong class="num">${bm(b, 'price')}</strong></div>
        ${b.commission ? k('Agent commission', '− ' + bm(b, 'commission')) : null}
        ${b.cur && b.cur.changes ? k('Flight changes', bm(b, 'changes')) : null}
        ${b.status === 'cancelled' ? k(`Refund${b.refundPaid ? ', paid' : ' due'}`, bm(b, 'refund')) : null}
        <div class="kv hr" style="padding-top: 12px"><strong>Your profit</strong><strong class="num good">${money(profitOf(b))}</strong></div>
        ${b.cur ? html`<p class="muted" style="font-size: 13px">Profit and reports are in PKR at ${b.cur.rate} PKR per ${b.cur.currency}.</p>` : null}</section></div>
      <div class="side stack" style="flex: 1 1 320px">
        <section class="card pad stack"><h3>Actions</h3>
          ${b.status === 'pending' ? html`<button class="btn primary" disabled=${busy} onClick=${pay}>${busy ? 'Paying the airline…' : b.orderId ? 'Transfer received: pay airline and issue' : 'Bank transfer received, issue now'}</button>` : null}
          ${b.status === 'cancelled' && b.refund > 0 && !b.refundPaid ? html`<button class="btn primary" onClick=${() => { Store.put('bookings', b.id, Object.assign({}, b, { refundPaid: true, events: b.events.concat([{ at: nowIso(), text: `Refund ${bm(b, 'refund')} paid` }]) })); toast('Refund marked as paid'); }}>Mark refund of ${bm(b, 'refund')} as paid</button>` : null}
          ${b.status !== 'cancelled' ? html`<button class="btn danger" disabled=${C.st.step === 'quoting'} onClick=${C.start}>Cancel${paidStatus(b) ? ' and refund' : ' booking'}</button>` : null}
          ${b.orderId ? html`<button class="btn sm" disabled=${busy} onClick=${sync}>Refresh from airline</button>` : null}
          ${b.status === 'cancelled' && !(b.refund > 0 && !b.refundPaid) ? html`<p class="soft">This booking is closed.</p>` : null}
          ${b.status !== 'cancelled' ? html`<${CancelBox} C=${C} b=${b} admin=${true} />` : null}</section>
        <section class="card pad stack"><h3>Timeline</h3><ol class="stack" style="gap: 10px">${(b.events || []).map((e) => html`<li class="stack" style="gap: 2px"><span class="lbl" style="letter-spacing: .04em">${stamp(e.at)}</span><span>${e.text}</span></li>`)}</ol></section></div></div>
  <//>`;
}
""")

# ---- admin settings: Duffel status and exchange rate
rep("""      : tab === 'sup' ? html`<h3>Suppliers</h3>${[['Sample fare engine', 'Used for this preview. Flights and hotels are simulated.', 'Active', 'good'],""",
    """      : tab === 'sup' ? html`<h3>Suppliers</h3>${[['Duffel (flights)', `Search, booking, seats, bags, changes and cancellations go to Duffel. Token: ${S.duffel ? S.duffel.mode : 'checking…'}${S.duffel && S.duffel.error ? ' · ' + S.duffel.error : ''}.`, !S.duffel ? 'Checking' : !S.duffel.reachable ? 'Not reachable' : S.duffel.mode === 'live' ? 'Live' : 'Test mode', S.duffel && S.duffel.reachable ? (S.duffel.mode === 'live' ? 'bad' : 'good') : 'bad'], ['Sample hotel engine', 'Hotels, Umrah, visas and tours are still simulated.', 'Active', 'good'],""")
rep("""<p class="muted" style="font-size: 14px">Live suppliers are connected during implementation for each client; they cannot be switched on inside this preview.</p>`""",
    """<div class="row top hr" style="padding-top: 14px">${['USD', 'GBP', 'EUR'].map((c) => html`<${F} label=${'PKR per 1 ' + c} id=${'fx-' + c} hint="Converts flight prices for wallets, profit and reports"><input id=${'fx-' + c} class="mono" type="number" min="1" step="0.01" value=${fxRate(c)} onChange=${(e) => { const v = +e.target.value; if (v > 0) Store.setSettings({ fx: Object.assign({}, DEFAULTS.fx, s.fx, { [c]: v }) }); else toast('Enter a rate above 0'); }} /><//>`)}</div>`""")

# ---- app shell: Duffel status badge, airline names/logos from saved bookings
rep("""  const View = ROUTES[route] || NotFound;
  return html`<${View} key=${route} />${S.toast ? html`<div class="toast" role="status">${S.toast}</div>` : null}`;""",
"""  useEffect(() => { api('GET', '/api/status').then((j) => setS({ duffel: j }), () => setS({ duffel: { mode: 'offline', reachable: false } })); }, []);
  learnPlaces(Store.st.bookings.filter((b) => b.type === 'flight' && b.legs));
  const View = ROUTES[route] || NotFound, d = S.duffel;
  const badge = !d ? null : !d.reachable ? ['off', html`<strong>Booking server offline.</strong> Start it with npm start to search and book flights.`] : d.mode === 'live' ? ['live', html`<strong>Live mode.</strong> Bookings issue real tickets and spend real money from your Duffel balance.`] : ['', html`<strong>You are in Duffel test mode.</strong> Flights are real schedules from Duffel, but no real tickets are issued and no money changes hands.`];
  return html`${badge ? html`<div class=${'modestrip ' + badge[0]} role="note">${badge[1]}</div>` : null}<${View} key=${route} />${S.toast ? html`<div class="toast" role="status">${S.toast}</div>` : null}`;""")

open(sys.argv[2], 'w', encoding='utf-8').write(src)
print('part 3 ok')
