import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type FakeDuffel, startFakeDuffel } from './helpers/fake-duffel.js';
import { ADMIN_KEY, buildTestApp } from './helpers/test-app.js';

let fake: FakeDuffel;
beforeAll(async () => (fake = await startFakeDuffel()));
afterAll(() => fake.close());
beforeEach(() => fake.setOfferTotal('200.00'));

let keyN = 0;
const key = () => `test-key-${Date.now()}-${++keyN}-abcdef`;

const passengers = [
  { id: 'pas_A', title: 'mr', firstName: 'Ali', lastName: 'Khan', gender: 'm', bornOn: '1990-01-01' },
  { id: 'pas_C', title: 'miss', firstName: 'Sara', lastName: 'Khan', gender: 'f', bornOn: '2022-01-01' },
];
const body = (over: Record<string, unknown> = {}) => ({
  offerId: 'off_TEST1',
  passengers,
  contact: { email: 'ali@example.com', phone: '+923001234567' },
  services: [],
  paymentMethod: 'card',
  expectedTotal: { amount: 21000, currency: 'USD' },
  ...over,
});

describe('booking flow', () => {
  it('books, pays Duffel the cost, and hides cost from the customer', async () => {
    const { app, ctx } = buildTestApp(fake);
    const res = await request(app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(201);
    const b = res.body.booking;
    expect(b.ref).toMatch(/^PW[A-Z0-9]{4}$/);
    expect(b.status).toBe('ticketed');
    expect(b.pnr).toMatch(/^ABC/);
    expect(b.ticketNumbers).toHaveLength(2);
    expect(b.total).toEqual({ amount: 21000, currency: 'USD' });
    expect(b.trip).toMatchObject({ kind: 'return', origin: 'LHE', destination: 'DXB' });
    expect(JSON.stringify(b)).not.toMatch(/supplier|markup|orderId|ord_/);

    const order = fake.calls.filter((c) => c.path === '/air/orders').at(-1)!.body as {
      payments: { amount: string }[];
      metadata: { portal_ref: string };
    };
    expect(order.payments[0]!.amount).toBe('200.00'); // Duffel is paid the cost, not the customer price
    expect(order.metadata.portal_ref).toBe(b.ref);

    const saved = await ctx.store.bookings.get(b.ref);
    expect(saved!.money).toMatchObject({ supplier: 20000, markup: 1000, extras: 0, total: 21000, pkrRate: 280 });
  });

  it('prices a bag and a seat on the server', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(
        body({
          services: [
            { id: 'ase_BAG1', quantity: 1 },
            { id: 'ase_SEAT12A', quantity: 1 },
          ],
          expectedTotal: { amount: 25500, currency: 'USD' },
        }),
      )
      .expect(201);
    expect(res.body.booking.extras).toEqual({ seats: ['12A'], bags: 1, price: { amount: 4500, currency: 'USD' } });
    const order = fake.calls.filter((c) => c.path === '/air/orders').at(-1)!.body as { payments: { amount: string }[] };
    expect(order.payments[0]!.amount).toBe('245.00');
  });

  it('stops with PRICE_CHANGED when the airline price moved, without booking', async () => {
    const { app } = buildTestApp(fake);
    fake.setOfferTotal('210.00');
    const before = fake.orders.size;
    const res = await request(app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(409);
    expect(res.body.error.code).toBe('PRICE_CHANGED');
    expect(res.body.error.details.total).toEqual({ amount: 22050, currency: 'USD' });
    expect(fake.orders.size).toBe(before);
  });

  it('never books twice for the same Idempotency-Key', async () => {
    const { app } = buildTestApp(fake);
    const k = key();
    const first = await request(app).post('/api/bookings').set('Idempotency-Key', k).send(body()).expect(201);
    const count = fake.orders.size;
    const again = await request(app).post('/api/bookings').set('Idempotency-Key', k).send(body()).expect(200);
    expect(again.body.replayed).toBe(true);
    expect(again.body.booking.ref).toBe(first.body.booking.ref);
    expect(fake.orders.size).toBe(count);
    const other = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', k)
      .send(body({ paymentMethod: 'jazzcash' }))
      .expect(422);
    expect(other.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('requires an Idempotency-Key', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app).post('/api/bookings').send(body()).expect(400);
    expect(res.body.error.message).toMatch(/Idempotency-Key/);
  });

  it('lets the key be used again when the airline refuses', async () => {
    const { app } = buildTestApp(fake);
    const k = key();
    fake.failNext('/air/orders', 500, { code: 'internal_error', message: 'Airline system error' });
    const res = await request(app).post('/api/bookings').set('Idempotency-Key', k).send(body()).expect(502);
    expect(res.body.error).toMatchObject({ code: 'AIRLINE_ERROR', details: { duffelCode: 'internal_error' } });
    await request(app).post('/api/bookings').set('Idempotency-Key', k).send(body()).expect(201);
  });

  it('checks the passengers match the offer', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(body({ passengers: [passengers[0]] }))
      .expect(400);
    expect(res.body.error.message).toMatch(/exactly the passengers/);
  });

  it('rejects an unknown extra', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(body({ services: [{ id: 'ase_NOPE', quantity: 1 }] }))
      .expect(409);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('passes on Duffel detail errors as DETAILS_REJECTED', async () => {
    const { app } = buildTestApp(fake);
    fake.failNext('/air/orders', 422, {
      code: 'born_on_does_not_match',
      message: 'Date of birth does not match the age',
      type: 'validation_error',
    });
    const res = await request(app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(422);
    expect(res.body.error).toMatchObject({
      code: 'DETAILS_REJECTED',
      details: { duffelCode: 'born_on_does_not_match' },
    });
  });

  it('honours payment settings', async () => {
    const { app } = buildTestApp(fake);
    await request(app)
      .put('/api/admin/settings/payments')
      .set('x-admin-key', ADMIN_KEY)
      .send({ methods: { card: false, jazzcash: true, easypaisa: true, bank: true } })
      .expect(200);
    const res = await request(app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(400);
    expect(res.body.error.message).toMatch(/card is not available/);
  });
});

describe('booking quote', () => {
  it('prices fare, seats and bags on the server, and booking at that total succeeds', async () => {
    const { app } = buildTestApp(fake);
    const services = [
      { id: 'ase_BAG1', quantity: 1 },
      { id: 'ase_SEAT12A', quantity: 1 },
    ];
    const q = await request(app)
      .post('/api/bookings/quote')
      .send({ offerId: 'off_TEST1', services, paymentMethod: 'card' })
      .expect(200);
    expect(q.body.quote).toEqual({
      fare: { amount: 21000, currency: 'USD' },
      seats: { amount: 1500, currency: 'USD' },
      bags: { amount: 3000, currency: 'USD' },
      extras: { amount: 4500, currency: 'USD' },
      total: { amount: 25500, currency: 'USD' },
      seatNumbers: ['12A'],
      bagCount: 1,
    });
    expect(JSON.stringify(q.body)).not.toMatch(/supplier|markup/);
    await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(body({ services, expectedTotal: q.body.quote.total }))
      .expect(201);
  });

  it('refuses extras on a bank-transfer quote', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings/quote')
      .send({ offerId: 'off_TEST1', services: [{ id: 'ase_BAG1', quantity: 1 }], paymentMethod: 'bank' })
      .expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('hold, bank transfer and admin', () => {
  it('holds for bank transfer, then admin marks it paid and tickets issue', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(body({ paymentMethod: 'bank' }))
      .expect(201);
    const b = res.body.booking;
    expect(b.status).toBe('on_hold');
    expect(b.payment).toMatchObject({ method: 'bank', status: 'pending' });
    expect(b.paymentRequiredBy).toBeTruthy();
    const order = fake.calls.filter((c) => c.path === '/air/orders').at(-1)!.body as Record<string, unknown>;
    expect(order.type).toBe('hold');
    expect(order.payments).toBeUndefined();

    await request(app).post(`/api/admin/bookings/${b.ref}/mark-paid`).expect(401);
    const paid = await request(app)
      .post(`/api/admin/bookings/${b.ref}/mark-paid`)
      .set('x-admin-key', ADMIN_KEY)
      .send({})
      .expect(200);
    expect(paid.body.booking).toMatchObject({ status: 'ticketed', payment: { status: 'paid' } });
    expect(paid.body.booking.money).toMatchObject({ supplier: 20000, markup: 1000 }); // admin sees cost
  });

  it('will not hold with seats or bags', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(
        body({
          paymentMethod: 'bank',
          services: [{ id: 'ase_BAG1', quantity: 1 }],
          expectedTotal: { amount: 24000, currency: 'USD' },
        }),
      )
      .expect(400);
    expect(res.body.error.message).toMatch(/held booking/);
  });

  it('lists bookings for admin, newest first, filtered by status', async () => {
    const { app } = buildTestApp(fake);
    await request(app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(201);
    await request(app)
      .post('/api/bookings')
      .set('Idempotency-Key', key())
      .send(body({ paymentMethod: 'bank' }))
      .expect(201);
    const all = await request(app).get('/api/admin/bookings').set('x-admin-key', ADMIN_KEY).expect(200);
    expect(all.body.bookings).toHaveLength(2);
    const held = await request(app).get('/api/admin/bookings?status=on_hold').set('x-admin-key', ADMIN_KEY).expect(200);
    expect(held.body.bookings.map((x: { status: string }) => x.status)).toEqual(['on_hold']);
    await request(app).get('/api/admin/bookings').set('x-admin-key', 'wrong').expect(401);
  });

  it('applies a pricing rule saved by admin', async () => {
    const { app } = buildTestApp(fake);
    await request(app)
      .put('/api/admin/settings/pricing')
      .set('x-admin-key', ADMIN_KEY)
      .send({ flightMarkupPct: 5, airlineRules: [{ code: 'ZZ', pct: 10, enabled: true }], fxToPkr: { USD: 280 } })
      .expect(200);
    const res = await request(app).get('/api/flights/offers/off_TEST1').expect(200);
    expect(res.body.offer.price.amount).toBe(22000);
    const bad = await request(app)
      .put('/api/admin/settings/pricing')
      .set('x-admin-key', ADMIN_KEY)
      .send({ flightMarkupPct: 500, airlineRules: [], fxToPkr: {} })
      .expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('manage booking', () => {
  async function booked() {
    const t = buildTestApp(fake);
    const res = await request(t.app).post('/api/bookings').set('Idempotency-Key', key()).send(body()).expect(201);
    return { ...t, b: res.body.booking };
  }

  it('finds a booking by portal ref or PNR with a passenger last name, and nothing with a wrong name', async () => {
    const { app, b } = await booked();
    await request(app).get(`/api/bookings/lookup?ref=${b.ref}&lastName=khan`).expect(200);
    await request(app).get(`/api/bookings/lookup?ref=${b.pnr.toLowerCase()}&lastName=KHAN`).expect(200);
    const wrong = await request(app).get(`/api/bookings/lookup?ref=${b.ref}&lastName=Smith`).expect(404);
    expect(wrong.body.error.message).toMatch(/No booking matches/);
  });

  it('quotes and confirms a cancellation', async () => {
    const { app, b } = await booked();
    await request(app).post(`/api/bookings/${b.ref}/cancel`).send({ lastName: 'Khan' }).expect(409);
    const q = await request(app).post(`/api/bookings/${b.ref}/cancel-quote`).send({ lastName: 'Khan' }).expect(200);
    expect(q.body.booking.cancellation.refund).toEqual({ amount: 12000, currency: 'USD' });
    const done = await request(app).post(`/api/bookings/${b.ref}/cancel`).send({ lastName: 'Khan' }).expect(200);
    expect(done.body.booking.status).toBe('cancelled');
    await request(app).post(`/api/bookings/${b.ref}/cancel-quote`).send({ lastName: 'Khan' }).expect(409);
  });

  it('quotes and confirms a date change, adding its price to the total', async () => {
    const { app, b } = await booked();
    const q = await request(app)
      .post(`/api/bookings/${b.ref}/change-quote`)
      .send({ lastName: 'Khan', sliceId: 'sli_OUT', date: '2030-03-12' })
      .expect(200);
    expect(q.body.options.map((o: { id: string }) => o.id)).toEqual(['oco_A', 'oco_B']); // cheapest first
    const stale = await request(app)
      .post(`/api/bookings/${b.ref}/change`)
      .send({ lastName: 'Khan', changeOfferId: 'oco_A', expectedChangeTotal: { amount: 1, currency: 'USD' } })
      .expect(409);
    expect(stale.body.error.code).toBe('PRICE_CHANGED');
    const done = await request(app)
      .post(`/api/bookings/${b.ref}/change`)
      .send({ lastName: 'Khan', changeOfferId: 'oco_A', expectedChangeTotal: { amount: 7500, currency: 'USD' } })
      .expect(200);
    expect(done.body.booking.total).toEqual({ amount: 28500, currency: 'USD' });
    expect(done.body.booking.legs[0].date).toBe('2030-03-12');
    const confirm = fake.calls.filter((c) => c.path.endsWith('/actions/confirm')).at(-1)!.body as {
      payment: { amount: string };
    };
    expect(confirm.payment.amount).toBe('75.00');
  });

  it('refuses a change option that was not quoted for this booking', async () => {
    const { app, b } = await booked();
    const res = await request(app)
      .post(`/api/bookings/${b.ref}/change`)
      .send({ lastName: 'Khan', changeOfferId: 'oco_OTHER', expectedChangeTotal: { amount: 0, currency: 'USD' } })
      .expect(409);
    expect(res.body.error.code).toBe('QUOTE_NEEDED');
  });
});
