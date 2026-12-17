import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A small stand-in for the Duffel API, enough for the booking flow: search, offer, seat map, orders,
 * payments, cancellations and changes. Tests can make the next call to a path fail with `failNext`.
 */
export interface FakeDuffel {
  url: string;
  calls: { method: string; path: string; body: unknown }[];
  orders: Map<string, Record<string, unknown>>;
  /** Make the next request whose path starts with `prefix` fail with this status and error. */
  failNext(prefix: string, status: number, error: { code: string; message: string; type?: string }): void;
  /** Change the price the offer returns from now on (as Duffel's decimal string). */
  setOfferTotal(total: string): void;
  close(): Promise<void>;
}

const place = (code: string, city: string) => ({
  iata_code: code,
  name: `${city} Airport`,
  city_name: city,
  iata_country_code: 'XX',
  type: 'airport',
});

function slice(id: string, from: string, to: string, date: string) {
  return {
    id,
    origin: place(from, from),
    destination: place(to, to),
    duration: 'PT3H30M',
    fare_brand_name: 'Basic',
    segments: [
      {
        id: `seg_${id}`,
        origin: place(from, from),
        destination: place(to, to),
        departing_at: `${date}T09:00:00`,
        arriving_at: `${date}T12:30:00`,
        duration: 'PT3H30M',
        marketing_carrier: { iata_code: 'ZZ', name: 'Duffel Airways' },
        operating_carrier: { iata_code: 'ZZ', name: 'Duffel Airways' },
        marketing_carrier_flight_number: '0123',
        aircraft: { name: 'Airbus A320' },
        passengers: [
          {
            passenger_id: 'pas_A',
            cabin_class: 'economy',
            cabin_class_marketing_name: 'Economy',
            baggages: [
              { type: 'checked', quantity: 1 },
              { type: 'carry_on', quantity: 1 },
            ],
          },
        ],
      },
    ],
  };
}

export async function startFakeDuffel(): Promise<FakeDuffel> {
  const calls: FakeDuffel['calls'] = [];
  const orders = new Map<string, Record<string, unknown>>();
  const failures: { prefix: string; status: number; error: { code: string; message: string; type?: string } }[] = [];
  let offerTotal = '200.00';
  let n = 0;
  const cancellations = new Map<string, { order_id: string }>();
  const changes = new Map<string, { order_id: string; amount: string }>();

  const offer = () => ({
    id: 'off_TEST1',
    live_mode: false,
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    total_amount: offerTotal,
    total_currency: 'USD',
    owner: { iata_code: 'ZZ', name: 'Duffel Airways', logo_symbol_url: null },
    slices: [slice('sli_OUT', 'LHE', 'DXB', '2030-03-10'), slice('sli_BACK', 'DXB', 'LHE', '2030-03-17')],
    passengers: [
      { id: 'pas_A', type: 'adult' },
      { id: 'pas_C', type: null, age: 8 },
    ],
    conditions: {
      change_before_departure: { allowed: true, penalty_amount: '50.00', penalty_currency: 'USD' },
      refund_before_departure: { allowed: true, penalty_amount: '80.00', penalty_currency: 'USD' },
    },
    payment_requirements: { requires_instant_payment: false, payment_required_by: '2030-03-01T00:00:00Z' },
    passenger_identity_documents_required: false,
    available_services: [
      {
        id: 'ase_BAG1',
        type: 'baggage',
        total_amount: '30.00',
        total_currency: 'USD',
        maximum_quantity: 2,
        passenger_ids: ['pas_A'],
        segment_ids: ['seg_sli_OUT'],
        metadata: { type: 'checked', maximum_weight_kg: 23 },
      },
    ],
  });

  const seatMaps = () => [
    {
      id: 'sea_1',
      segment_id: 'seg_sli_OUT',
      slice_id: 'sli_OUT',
      cabins: [
        {
          cabin_class: 'economy',
          deck: 0,
          aisles: 1,
          rows: [
            {
              sections: [
                {
                  elements: [
                    {
                      type: 'seat',
                      designator: '12A',
                      available_services: [
                        { id: 'ase_SEAT12A', passenger_id: 'pas_A', total_amount: '15.00', total_currency: 'USD' },
                      ],
                    },
                    { type: 'seat', designator: '12B', available_services: [] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ];

  const readBody = (req: IncomingMessage) =>
    new Promise<unknown>((resolve) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => resolve(s ? JSON.parse(s).data : undefined));
    });

  const server: Server = createServer(async (req, res) => {
    const body = await readBody(req);
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    calls.push({ method: req.method ?? 'GET', path: path + url.search, body });
    const send = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    const ok = (data: unknown, status = 200) => send(status, { data });
    if (req.headers.authorization !== 'Bearer duffel_test_fake')
      return send(401, {
        errors: [{ code: 'unauthorized', message: 'The access token set in the Authorization header is expired.' }],
      });
    const f = failures.findIndex((x) => path.startsWith(x.prefix));
    if (f >= 0) {
      const [fail] = failures.splice(f, 1);
      return send(fail!.status, { errors: [{ type: 'api_error', ...fail!.error }], meta: { request_id: 'req_fake' } });
    }

    if (path === '/air/airlines') return ok([{ id: 'arl_1', name: 'Duffel Airways' }]);
    if (path === '/places/suggestions')
      return ok([place('LHE', 'Lahore'), { ...place('DXB', 'Dubai'), iata_code: 'DXB' }]);
    if (path === '/air/offer_requests' && req.method === 'POST')
      return ok({ id: 'orq_1', live_mode: false, offers: [offer()], passengers: offer().passengers }, 201);
    if (path === '/air/offers/off_TEST1') return ok(offer());
    if (path.startsWith('/air/offers/'))
      return send(404, { errors: [{ code: 'not_found', message: 'Offer not found', type: 'invalid_request_error' }] });
    if (path === '/air/seat_maps') return ok(seatMaps());

    if (path === '/air/orders' && req.method === 'POST') {
      const b = body as {
        type: string;
        passengers: { id: string; given_name: string; family_name: string }[];
        services?: { id: string; quantity: number }[];
        payments?: { amount: string }[];
      };
      const extras = (b.services ?? []).reduce((s, x) => s + (x.id === 'ase_BAG1' ? 30 * x.quantity : 15), 0);
      const total = (Number(offerTotal) + extras).toFixed(2);
      if (b.payments && b.payments[0]!.amount !== total)
        return send(422, {
          errors: [{ code: 'invalid_payment_amount', type: 'validation_error', message: `Payment must be ${total}` }],
        });
      const id = `ord_${++n}`;
      const hold = b.type === 'hold';
      const order = {
        id,
        live_mode: false,
        booking_reference: `ABC${100 + n}`,
        total_amount: total,
        total_currency: 'USD',
        created_at: new Date().toISOString(),
        cancelled_at: null,
        owner: { iata_code: 'ZZ', name: 'Duffel Airways' },
        slices: offer().slices,
        passengers: b.passengers.map((p) => ({ id: p.id, given_name: p.given_name, family_name: p.family_name })),
        documents: hold
          ? []
          : b.passengers.map((p, i) => ({
              type: 'electronic_ticket',
              unique_identifier: `12345678${n}${i}`,
              passenger_ids: [p.id],
            })),
        conditions: offer().conditions,
        payment_status: { awaiting_payment: hold, payment_required_by: hold ? '2030-03-01T00:00:00Z' : null },
      };
      orders.set(id, order);
      return ok(order, 201);
    }
    const orderMatch = /^\/air\/orders\/(ord_\w+)$/.exec(path);
    if (orderMatch) {
      const o = orders.get(orderMatch[1]!);
      return o ? ok(o) : send(404, { errors: [{ code: 'not_found', message: 'Order not found' }] });
    }
    if (path === '/air/payments') {
      const b = body as { order_id: string; payment: { amount: string } };
      const o = orders.get(b.order_id)!;
      if (b.payment.amount !== o.total_amount)
        return send(422, {
          errors: [{ code: 'invalid_payment_amount', type: 'validation_error', message: 'Wrong amount' }],
        });
      o.payment_status = { awaiting_payment: false, payment_required_by: null };
      o.documents = (o.passengers as { id: string }[]).map((p, i) => ({
        type: 'electronic_ticket',
        unique_identifier: `99900000${i}`,
        passenger_ids: [p.id],
      }));
      return ok({ id: 'pay_1' }, 201);
    }
    if (path === '/air/order_cancellations') {
      const id = `ore_${++n}`;
      cancellations.set(id, { order_id: (body as { order_id: string }).order_id });
      return ok(
        {
          id,
          order_id: (body as { order_id: string }).order_id,
          refund_amount: '120.00',
          refund_currency: 'USD',
          refund_to: 'balance',
          expires_at: new Date(Date.now() + 600_000).toISOString(),
          confirmed_at: null,
        },
        201,
      );
    }
    const cancelConfirm = /^\/air\/order_cancellations\/(ore_\w+)\/actions\/confirm$/.exec(path);
    if (cancelConfirm) {
      const c = cancellations.get(cancelConfirm[1]!)!;
      const o = orders.get(c.order_id)!;
      o.cancelled_at = new Date().toISOString();
      return ok({
        id: cancelConfirm[1],
        order_id: c.order_id,
        refund_amount: '120.00',
        refund_currency: 'USD',
        confirmed_at: o.cancelled_at,
      });
    }
    if (path === '/air/order_change_requests') {
      const b = body as {
        order_id: string;
        slices: { add: { origin: string; destination: string; departure_date: string }[] };
      };
      const add = b.slices.add[0]!;
      const mk = (id: string, amount: string) => {
        changes.set(id, { order_id: b.order_id, amount });
        return {
          id,
          change_total_amount: amount,
          change_total_currency: 'USD',
          new_total_amount: '275.00',
          new_total_currency: 'USD',
          penalty_total_amount: '50.00',
          penalty_total_currency: 'USD',
          expires_at: new Date(Date.now() + 600_000).toISOString(),
          slices: { add: [slice('sli_NEW', add.origin, add.destination, add.departure_date)], remove: [] },
        };
      };
      return ok({ id: 'ocr_1', order_change_offers: [mk('oco_B', '90.00'), mk('oco_A', '75.00')] }, 201);
    }
    if (path === '/air/order_changes') {
      const id = (body as { selected_order_change_offer: string }).selected_order_change_offer;
      const c = changes.get(id)!;
      return ok(
        { id: 'oce_1', order_id: c.order_id, change_total_amount: c.amount, change_total_currency: 'USD' },
        201,
      );
    }
    if (path === '/air/order_changes/oce_1/actions/confirm') {
      const [, c] = [...changes.entries()][0]!;
      const o = orders.get(c.order_id)!;
      o.slices = [slice('sli_NEW', 'LHE', 'DXB', '2030-03-12'), (o.slices as unknown[])[1]];
      return ok({
        id: 'oce_1',
        order_id: c.order_id,
        change_total_amount: c.amount,
        change_total_currency: 'USD',
        confirmed_at: new Date().toISOString(),
      });
    }
    send(404, { errors: [{ code: 'not_found', message: `Fake Duffel has no ${req.method} ${path}` }] });
  });

  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    orders,
    failNext: (prefix, status, error) => failures.push({ prefix, status, error }),
    setOfferTotal: (t) => (offerTotal = t),
    close: () => new Promise((r) => server.close(() => r())),
  };
}
