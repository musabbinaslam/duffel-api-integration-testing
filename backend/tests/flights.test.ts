import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type FakeDuffel, startFakeDuffel } from './helpers/fake-duffel.js';
import { buildTestApp } from './helpers/test-app.js';

let fake: FakeDuffel;
beforeAll(async () => (fake = await startFakeDuffel()));
afterAll(() => fake.close());

describe('flights API', () => {
  it('health reports Duffel and the store', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toMatchObject({
      ok: true,
      duffel: { mode: 'test', reachable: true },
      store: { kind: 'memory', ok: true },
    });
  });

  it('health says when the token is rejected', async () => {
    const { app } = buildTestApp(fake, 'duffel_test_expired');
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.ok).toBe(false);
    expect(res.body.duffel.error).toMatch(/expired/);
  });

  it('searches and returns customer prices only', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/flights/search')
      .send({
        slices: [
          { from: 'lhe', to: 'DXB', date: '2030-03-10' },
          { from: 'DXB', to: 'LHE', date: '2030-03-17' },
        ],
        adults: 1,
        childAges: [8],
      })
      .expect(200);
    const o = res.body.offers[0];
    expect(o.price).toEqual({ amount: 21000, currency: 'USD' }); // 200.00 + 5%
    expect(o.legs).toHaveLength(2);
    expect(o.legs[0]).toMatchObject({ from: 'LHE', to: 'DXB', departTime: '09:00', durationMins: 210, stops: 0 });
    expect(o.passengers[1]).toMatchObject({ type: 'child', age: 8 });
    expect(JSON.stringify(res.body)).not.toMatch(/supplier|markup/i);
    const sent = fake.calls.find((c) => c.path.startsWith('/air/offer_requests'))!.body as { passengers: unknown[] };
    expect(sent.passengers).toEqual([{ type: 'adult' }, { age: 8 }]);
  });

  it('rejects a bad search with a clear message', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app)
      .post('/api/flights/search')
      .send({ slices: [{ from: 'LH', to: 'DXB', date: 'soon' }], adults: 1 })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details.issues.length).toBeGreaterThan(0);
  });

  it('maps a vanished offer to OFFER_UNAVAILABLE', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app).get('/api/flights/offers/off_GONE').expect(409);
    expect(res.body.error.code).toBe('OFFER_UNAVAILABLE');
  });

  it('maps an expired token to SUPPLIER_UNAVAILABLE without leaking details', async () => {
    const { app } = buildTestApp(fake, 'duffel_test_expired');
    const res = await request(app).get('/api/flights/offers/off_TEST1').expect(503);
    expect(res.body.error.code).toBe('SUPPLIER_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
  });

  it('returns seat maps with prices', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app).get('/api/flights/offers/off_TEST1/seats').expect(200);
    const seat = res.body.seatMaps[0].cabins[0].rows[0][0][0];
    expect(seat).toMatchObject({
      designator: '12A',
      options: [{ serviceId: 'ase_SEAT12A', price: { amount: 1500, currency: 'USD' } }],
    });
  });

  it('suggests places', async () => {
    const { app } = buildTestApp(fake);
    const res = await request(app).get('/api/places?q=lah').expect(200);
    expect(res.body.data[0]).toMatchObject({ code: 'LHE', city: 'Lahore' });
  });
});
