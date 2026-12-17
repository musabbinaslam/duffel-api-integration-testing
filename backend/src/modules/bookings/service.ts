import { createHash } from 'node:crypto';
import type { AppContext } from '../../context.js';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.js';
import { newBookingRef } from '../../lib/ids.js';
import { add, type Money, parseMoney, toDecimalString } from '../../lib/money.js';
import { type Booking, type BookingStatus, DEFAULT_PAYMENTS, type PaymentSettings } from '../../store/types.js';
import type { DCancellation, DChangeRequest, DOrder, DOrderChange } from '../flights/duffel-types.js';
import {
  mapChangeOffer,
  mapConditions,
  mapSlice,
  type Offer,
  orderStatus,
  seatIndex,
  ticketNumbers,
} from '../flights/mappers.js';
import { duffelCall, getOffer, getPricing, getSeatMaps } from '../flights/service.js';
import { priceFare } from '../pricing/pricing.js';
import type { CreateBookingInput, QuoteInput } from './schema.js';

const now = () => new Date().toISOString();
const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const event = (text: string) => ({ at: now(), text });
const money = (amount: number, currency: string): Money => ({ amount, currency });

/** What a customer may see: no supplier cost, markup or Duffel ids. */
export function publicBooking(b: Booking) {
  return {
    ref: b.ref,
    status: b.status,
    createdAt: b.createdAt,
    pnr: b.duffel.bookingReference,
    ticketNumbers: b.duffel.ticketNumbers,
    paymentRequiredBy: b.duffel.paymentRequiredBy,
    testMode: !b.duffel.liveMode,
    airline: b.airline,
    trip: b.trip,
    legs: b.legs,
    passengers: b.passengers.map(({ duffelId: _id, ...p }) => p),
    contact: { email: b.customer.email, phone: b.customer.phone },
    conditions: b.conditions,
    total: money(b.money.total, b.money.currency),
    extras: { ...b.extras, price: money(b.money.extras, b.money.currency) },
    payment: b.payment,
    cancellation: b.cancellation && {
      refund: money(b.cancellation.customerRefund, b.cancellation.currency),
      expiresAt: b.cancellation.quoteExpiresAt,
      confirmedAt: b.cancellation.confirmedAt,
    },
    events: b.events,
  };
}
export type PublicBooking = ReturnType<typeof publicBooking>;

// ---------------------------------------------------------------- create

interface PricedServices {
  duffel: { id: string; quantity: number }[];
  total: Money;
  seatsTotal: Money;
  bagsTotal: Money;
  seats: string[];
  bags: number;
}

/** Check every requested extra against the offer and its seat map, and price it from Duffel's data, not the browser's. */
async function priceServices(ctx: AppContext, offer: Offer, input: QuoteInput): Promise<PricedServices> {
  const cur = offer.supplierTotal.currency;
  const out: PricedServices = {
    duffel: [],
    total: money(0, cur),
    seatsTotal: money(0, cur),
    bagsTotal: money(0, cur),
    seats: [],
    bags: 0,
  };
  if (!input.services.length) return out;
  const paxIds = new Set(offer.passengers.map((p) => p.id));
  const byId = new Map(offer.services.map((s) => [s.id, s]));
  let seats: ReturnType<typeof seatIndex> | null = null;
  const seatTaken = new Set<string>();
  for (const req of input.services) {
    const svc = byId.get(req.id);
    if (svc) {
      if (req.quantity > svc.maxQuantity) throw badRequest(`At most ${svc.maxQuantity} of ${svc.type} ${svc.id}`);
      if (svc.passengerIds.some((p) => !paxIds.has(p)))
        throw badRequest(`Service ${svc.id} is not for these passengers`);
      const cost = money(svc.cost.amount * req.quantity, svc.cost.currency);
      out.total = add(out.total, cost);
      if (svc.type === 'baggage') {
        out.bags += req.quantity;
        out.bagsTotal = add(out.bagsTotal, cost);
      }
      out.duffel.push({ id: req.id, quantity: req.quantity });
      continue;
    }
    seats ??= seatIndex(await getSeatMaps(ctx, offer.id));
    const seat = seats.get(req.id);
    if (!seat)
      throw new AppError(
        409,
        'SERVICE_UNAVAILABLE',
        'One of the chosen extras is no longer available. Please choose again.',
      );
    if (req.quantity !== 1) throw badRequest('A seat has quantity 1');
    const slot = `${seat.passengerId}:${seat.segmentId}`;
    if (seatTaken.has(slot)) throw badRequest('Only one seat per passenger on each flight');
    seatTaken.add(slot);
    out.total = add(out.total, seat.cost);
    out.seatsTotal = add(out.seatsTotal, seat.cost);
    out.seats.push(seat.designator);
    out.duffel.push({ id: req.id, quantity: 1 });
  }
  return out;
}

function tripOf(offer: Offer): Booking['trip'] {
  const [a, b] = offer.legs;
  if (!a) throw new Error('Offer has no legs');
  const kind =
    offer.legs.length === 1
      ? 'one_way'
      : offer.legs.length === 2 && b && b.from === a.to && b.to === a.from
        ? 'return'
        : 'multi_city';
  // For a return trip the destination is where the traveller goes, not where they end up.
  const destination = kind === 'multi_city' ? offer.legs[offer.legs.length - 1]!.to : a.to;
  return { kind, cabin: a.cabin, origin: a.from, destination, departureDate: a.date };
}

async function freeRef(ctx: AppContext): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const ref = newBookingRef('PW', 4);
    if (!(await ctx.store.bookings.get(ref))) return ref;
  }
  return newBookingRef('PW', 6);
}

/**
 * Price a booking the way createBooking will: the fare with markup, plus seats and bags at cost, all read fresh from
 * Duffel. The browser shows this total and sends it back as expectedTotal.
 */
export async function quoteBooking(ctx: AppContext, input: QuoteInput) {
  const payments = await ctx.store.settings.get<PaymentSettings>('payments', DEFAULT_PAYMENTS);
  if (!payments.methods[input.paymentMethod])
    throw badRequest(`Payment by ${input.paymentMethod} is not available right now`);

  const [offer, pricing] = await Promise.all([getOffer(ctx, input.offerId), getPricing(ctx)]);

  const hold = input.paymentMethod === 'bank';
  if (hold && !offer.holdAllowed)
    throw conflict('HOLD_NOT_AVAILABLE', 'This fare must be paid now. Choose card, JazzCash or Easypaisa.');
  if (hold && input.services.length)
    throw badRequest('Seats and bags cannot be added to a held booking. Add them after paying, or pay now.');

  const fare = priceFare(offer, pricing);
  const extras = await priceServices(ctx, offer, input);
  const total = add(fare.customer, extras.total);
  return { offer, pricing, fare, extras, total };
}

/** What the browser may see of a quote: customer prices only. */
export const publicQuote = ({ fare, extras, total }: Awaited<ReturnType<typeof quoteBooking>>) => ({
  fare: fare.customer,
  seats: extras.seatsTotal,
  bags: extras.bagsTotal,
  extras: extras.total,
  total,
  seatNumbers: extras.seats,
  bagCount: extras.bags,
});

/**
 * Book a flight. The browser sends what it showed the customer (expectedTotal); the server re-prices everything from Duffel
 * and stops with PRICE_CHANGED if the two differ. Safe to retry with the same Idempotency-Key: it never books twice.
 */
export async function createBooking(
  ctx: AppContext,
  key: string,
  input: CreateBookingInput,
): Promise<{ booking: Booking; replayed: boolean }> {
  const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const prior = await ctx.store.idempotency.claim(key, fingerprint);
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      throw new AppError(
        422,
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different booking.',
      );
    if (prior.state === 'done' && prior.bookingRef) {
      const b = await ctx.store.bookings.get(prior.bookingRef);
      if (b) return { booking: b, replayed: true };
    }
    throw conflict('REQUEST_IN_PROGRESS', 'This booking is already being processed. Please wait.');
  }

  let orderId: string | null = null;
  try {
    const { offer, pricing, fare, extras, total } = await quoteBooking(ctx, input);

    const offerPax = new Set(offer.passengers.map((p) => p.id));
    const givenPax = new Set(input.passengers.map((p) => p.id));
    if (offerPax.size !== givenPax.size || [...offerPax].some((id) => !givenPax.has(id)))
      throw badRequest('Give details for exactly the passengers in this offer');
    if (offer.passportRequired && input.passengers.some((p) => !p.passport))
      throw badRequest('This airline needs passport details for every passenger');

    const hold = input.paymentMethod === 'bank';
    if (input.expectedTotal.currency !== total.currency || input.expectedTotal.amount !== total.amount)
      throw conflict('PRICE_CHANGED', 'The price has changed. Please check the new total.', { total });

    const ref = await freeRef(ctx);
    const payToDuffel = add(fare.supplier, extras.total);
    const order = await duffelCall(ctx, () =>
      ctx.duffel.post<DOrder>('/air/orders', {
        type: hold ? 'hold' : 'instant',
        selected_offers: [offer.id],
        passengers: input.passengers.map((p) => ({
          id: p.id,
          title: p.title,
          given_name: p.firstName,
          family_name: p.lastName,
          gender: p.gender,
          born_on: p.bornOn,
          email: input.contact.email,
          phone_number: input.contact.phone,
          ...(p.passport
            ? {
                identity_documents: [
                  {
                    type: 'passport',
                    unique_identifier: p.passport.number.toUpperCase(),
                    issuing_country_code: p.passport.country,
                    expires_on: p.passport.expiresOn,
                  },
                ],
              }
            : {}),
        })),
        ...(extras.duffel.length ? { services: extras.duffel } : {}),
        ...(hold
          ? {}
          : { payments: [{ type: 'balance', amount: toDecimalString(payToDuffel), currency: payToDuffel.currency }] }),
        metadata: { portal_ref: ref },
      }),
    );
    orderId = order.id;
    await ctx.store.idempotency.update(key, { duffelOrderId: order.id });

    const lead = input.passengers[0]!;
    const t = now();
    const booking: Booking = {
      ref,
      type: 'flight',
      status: orderStatus(order),
      channel: 'web',
      agentId: null,
      createdAt: t,
      updatedAt: t,
      customer: {
        title: lead.title,
        firstName: lead.firstName,
        lastName: lead.lastName,
        email: input.contact.email,
        phone: input.contact.phone,
      },
      lastNameKey: nameKey(lead.lastName),
      passengers: input.passengers.map((p) => ({
        duffelId: p.id,
        type: offer.passengers.find((x) => x.id === p.id)?.type ?? 'adult',
        title: p.title,
        firstName: p.firstName,
        lastName: p.lastName,
        gender: p.gender,
        bornOn: p.bornOn,
      })),
      trip: tripOf(offer),
      airline: { code: offer.airline.code, name: offer.airline.name, logoUrl: offer.airline.logoUrl },
      legs: order.slices.map(mapSlice),
      conditions: mapConditions(order.conditions),
      duffel: {
        orderId: order.id,
        offerId: offer.id,
        bookingReference: order.booking_reference,
        liveMode: order.live_mode,
        ticketNumbers: ticketNumbers(order),
        paymentRequiredBy: order.payment_status?.payment_required_by ?? null,
      },
      money: {
        currency: total.currency,
        supplier: fare.supplier.amount,
        markup: fare.markup.amount,
        extras: extras.total.amount,
        changes: 0,
        total: total.amount,
        pkrRate: pricing.fxToPkr[total.currency] ?? 0,
      },
      payment: hold
        ? { method: 'bank', status: 'pending', paidAt: null }
        : { method: input.paymentMethod, status: 'paid', paidAt: t },
      extras: { seats: extras.seats, bags: extras.bags },
      cancellation: null,
      pendingChange: null,
      events: [
        event(
          hold
            ? `Held with the airline (PNR ${order.booking_reference}). Waiting for bank transfer.`
            : `Booked and paid by ${input.paymentMethod} (PNR ${order.booking_reference}). Customer payment is simulated until a payment gateway is added.`,
        ),
      ],
    };

    if (!(await ctx.store.bookings.create(booking))) {
      booking.ref = await freeRef(ctx);
      if (!(await ctx.store.bookings.create(booking))) throw new Error('Could not save the booking reference');
    }
    await ctx.store.idempotency.update(key, { state: 'done', bookingRef: booking.ref });
    ctx.logger.info({ ref: booking.ref, orderId: order.id, status: booking.status }, 'Booking created');
    return { booking, replayed: false };
  } catch (e) {
    if (orderId) {
      // The airline has the booking but we could not save it. Keep the key claimed so a retry cannot book again.
      ctx.logger.error(
        { err: e, duffelOrderId: orderId, idempotencyKey: key },
        'ORDER CREATED BUT NOT SAVED: recover by hand',
      );
      throw new AppError(
        500,
        'BOOKING_NOT_SAVED',
        'Your booking was made but we could not save it. Please contact us; do not book again.',
      );
    }
    await ctx.store.idempotency.release(key);
    throw e;
  }
}

// ---------------------------------------------------------------- customer actions

/** Find a booking by portal reference or airline PNR, checking a passenger's last name. Same answer for "no such booking" and "wrong name". */
export async function findForCustomer(ctx: AppContext, ref: string, lastName: string): Promise<Booking> {
  const b = (await ctx.store.bookings.get(ref)) ?? (await ctx.store.bookings.findByPnr(ref));
  const key = nameKey(lastName);
  if (!b || !(b.lastNameKey === key || b.passengers.some((p) => nameKey(p.lastName) === key)))
    throw notFound('No booking matches this reference and last name');
  return b;
}

const fetchOrder = (ctx: AppContext, id: string) => duffelCall(ctx, () => ctx.duffel.get<DOrder>(`/air/orders/${id}`));

function requireStatus(b: Booking, allowed: BookingStatus[], what: string) {
  if (!allowed.includes(b.status))
    throw conflict('NOT_ALLOWED', `A ${b.status.replace('_', ' ')} booking cannot be ${what}`);
}

export async function cancelQuote(ctx: AppContext, b: Booking) {
  requireStatus(b, ['ticketed', 'confirmed', 'on_hold'], 'cancelled');
  const q = await duffelCall(ctx, () =>
    ctx.duffel.post<DCancellation>('/air/order_cancellations', { order_id: b.duffel.orderId }),
  );
  const currency = q.refund_currency ?? b.money.currency;
  const airlineRefund = q.refund_amount != null ? parseMoney(q.refund_amount, currency).amount : 0;
  // Policy for now: the customer gets back what the airline refunds. The agency markup is not refunded.
  const customerRefund = b.payment.status === 'paid' ? airlineRefund : 0;
  const updated = await ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    updatedAt: now(),
    cancellation: {
      quoteId: q.id,
      currency,
      quoteExpiresAt: q.expires_at ?? null,
      airlineRefund,
      customerRefund,
      confirmedAt: null,
    },
  }));
  return updated;
}

export async function cancelConfirm(ctx: AppContext, b: Booking) {
  requireStatus(b, ['ticketed', 'confirmed', 'on_hold'], 'cancelled');
  const c = b.cancellation;
  if (!c || c.confirmedAt) throw conflict('QUOTE_NEEDED', 'Ask for the refund amount first');
  if (c.quoteExpiresAt && Date.parse(c.quoteExpiresAt) < Date.now())
    throw conflict('QUOTE_EXPIRED', 'The refund quote has expired. Please ask again.');
  const done = await duffelCall(ctx, () =>
    ctx.duffel.post<DCancellation>(`/air/order_cancellations/${c.quoteId}/actions/confirm`),
  );
  return ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    status: 'cancelled',
    updatedAt: now(),
    cancellation: { ...c, confirmedAt: done.confirmed_at ?? now() },
    events: [
      ...x.events,
      event(`Cancelled. Refund to customer: ${toDecimalString(money(c.customerRefund, c.currency))} ${c.currency}.`),
    ],
  }));
}

export async function changeQuote(ctx: AppContext, b: Booking, sliceId: string, date: string) {
  requireStatus(b, ['ticketed', 'confirmed'], 'changed');
  const order = await fetchOrder(ctx, b.duffel.orderId);
  const sl = order.slices.find((s) => s.id === sliceId);
  if (!sl) throw badRequest('That flight is not part of this booking');
  const cabin = sl.segments[0]?.passengers?.[0]?.cabin_class ?? 'economy';
  const req = await duffelCall(ctx, () =>
    ctx.duffel.post<DChangeRequest>('/air/order_change_requests', {
      order_id: b.duffel.orderId,
      slices: {
        remove: [{ slice_id: sl.id }],
        add: [
          {
            origin: sl.origin.iata_code,
            destination: sl.destination.iata_code,
            departure_date: date,
            cabin_class: cabin,
          },
        ],
      },
    }),
  );
  const options = (req.order_change_offers ?? [])
    .map(mapChangeOffer)
    .sort((x, y) => x.changeTotal.amount - y.changeTotal.amount);
  const expiries = options
    .map((o) => o.expiresAt)
    .filter((x): x is string => Boolean(x))
    .sort();
  await ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    updatedAt: now(),
    pendingChange: { requestId: req.id, offerIds: options.map((o) => o.id), expiresAt: expiries[0] ?? null },
  }));
  // Changes are passed on at cost: the price is what the airline charges for the change.
  return options.map((o) => ({
    id: o.id,
    price: o.changeTotal,
    penalty: o.penalty,
    expiresAt: o.expiresAt,
    legs: o.legs,
  }));
}

export async function changeConfirm(ctx: AppContext, b: Booking, changeOfferId: string, expected: Money) {
  requireStatus(b, ['ticketed', 'confirmed'], 'changed');
  if (!b.pendingChange?.offerIds.includes(changeOfferId))
    throw conflict('QUOTE_NEEDED', 'Choose a new flight from the latest list of options');
  const pending = await duffelCall(ctx, () =>
    ctx.duffel.post<DOrderChange>('/air/order_changes', { selected_order_change_offer: changeOfferId }),
  );
  const amount = parseMoney(pending.change_total_amount, pending.change_total_currency);
  if (amount.amount !== expected.amount || amount.currency !== expected.currency)
    throw conflict('PRICE_CHANGED', 'The change price has changed. Please check it again.', { price: amount });
  const confirmed = await duffelCall(ctx, () =>
    ctx.duffel.post<DOrderChange>(
      `/air/order_changes/${pending.id}/actions/confirm`,
      amount.amount > 0
        ? { payment: { type: 'balance', amount: pending.change_total_amount, currency: pending.change_total_currency } }
        : undefined,
    ),
  );
  const order = await fetchOrder(ctx, confirmed.order_id);
  const sameCur = amount.currency === b.money.currency;
  return ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    status: orderStatus(order),
    updatedAt: now(),
    legs: order.slices.map(mapSlice),
    conditions: mapConditions(order.conditions),
    duffel: { ...x.duffel, ticketNumbers: ticketNumbers(order) },
    money: sameCur
      ? { ...x.money, changes: x.money.changes + amount.amount, total: x.money.total + amount.amount }
      : x.money,
    pendingChange: null,
    events: [...x.events, event(`Flight changed. Change price ${toDecimalString(amount)} ${amount.currency}.`)],
  }));
}

// ---------------------------------------------------------------- admin actions

/** Bank transfer received: pay the held order from the Duffel balance and issue the tickets. */
export async function markPaid(ctx: AppContext, b: Booking, acceptNewPrice: boolean) {
  requireStatus(b, ['on_hold'], 'marked as paid');
  const order = await fetchOrder(ctx, b.duffel.orderId);
  const now$ = parseMoney(order.total_amount, order.total_currency);
  const booked = b.money.supplier + b.money.extras;
  if ((now$.amount !== booked || now$.currency !== b.money.currency) && !acceptNewPrice)
    throw conflict('PRICE_CHANGED', 'The airline price changed since the hold. Confirm the new price to pay.', {
      was: money(booked, b.money.currency),
      now: now$,
    });
  await duffelCall(ctx, () =>
    ctx.duffel.post('/air/payments', {
      order_id: order.id,
      payment: { type: 'balance', amount: order.total_amount, currency: order.total_currency },
    }),
  );
  const after = await fetchOrder(ctx, order.id);
  const diff = now$.currency === b.money.currency ? now$.amount - booked : 0;
  return ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    status: orderStatus(after),
    updatedAt: now(),
    duffel: { ...x.duffel, ticketNumbers: ticketNumbers(after), paymentRequiredBy: null },
    money: { ...x.money, supplier: x.money.supplier + diff, total: x.money.total + diff },
    payment: { method: x.payment.method, status: 'paid', paidAt: now() },
    events: [
      ...x.events,
      event(`Bank transfer received. Paid the airline ${order.total_amount} ${order.total_currency}.`),
    ],
  }));
}

/** Re-read the order from Duffel, e.g. after the airline changed something. */
export async function syncFromDuffel(ctx: AppContext, b: Booking) {
  const order = await fetchOrder(ctx, b.duffel.orderId);
  return ctx.store.bookings.update(b.ref, (x) => ({
    ...x,
    status: orderStatus(order),
    updatedAt: now(),
    legs: order.slices.map(mapSlice),
    conditions: mapConditions(order.conditions),
    duffel: {
      ...x.duffel,
      bookingReference: order.booking_reference,
      ticketNumbers: ticketNumbers(order),
      paymentRequiredBy: order.payment_status?.payment_required_by ?? null,
    },
  }));
}
