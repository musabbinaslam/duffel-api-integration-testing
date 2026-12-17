import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../router';
import type { Booking, Offer } from '../../types/api';

const offer: Offer = {
  id: 'off_1',
  liveMode: false,
  expiresAt: '2030-01-01T00:00:00Z',
  airline: { code: 'ZZ', name: 'Duffel Airways', logoUrl: null, conditionsUrl: null },
  legs: [
    {
      sliceId: 'sli_1',
      date: '2030-01-10',
      from: 'LHE',
      to: 'DXB',
      departTime: '09:00',
      arriveTime: '11:30',
      dayOffset: 0,
      durationMins: 210,
      stops: 0,
      via: [],
      flightNumber: 'ZZ 1',
      operatedBy: '',
      fareBrand: 'Basic',
      cabin: 'Economy',
      baggage: { checked: 1, carryOn: 1 },
      segments: [
        {
          id: 'seg_1',
          from: 'LHE',
          to: 'DXB',
          departingAt: '2030-01-10T09:00:00',
          arrivingAt: '2030-01-10T11:30:00',
          flightNumber: 'ZZ 1',
          durationMins: 210,
          aircraft: '',
        },
      ],
      places: [],
    },
  ],
  stops: 0,
  checkedBags: 1,
  price: { amount: 21000, currency: 'USD' },
  passengers: [
    { id: 'pas_A', type: 'adult', age: null },
    { id: 'pas_C', type: 'child', age: 8 },
  ],
  conditions: { change: null, refund: null },
  holdAllowed: true,
  passportRequired: false,
  services: [
    {
      id: 'ase_BAG1',
      type: 'baggage',
      price: { amount: 3000, currency: 'USD' },
      maxQuantity: 1,
      passengerIds: ['pas_A'],
      segmentIds: ['seg_1'],
      meta: { type: 'checked', maximum_weight_kg: 23 },
    },
  ],
};

const quote = (total: number) => ({
  quote: {
    fare: { amount: total, currency: 'USD' },
    seats: { amount: 0, currency: 'USD' },
    bags: { amount: 0, currency: 'USD' },
    extras: { amount: 0, currency: 'USD' },
    total: { amount: total, currency: 'USD' },
    seatNumbers: [],
    bagCount: 0,
  },
});

const booking: Partial<Booking> = {
  ref: 'PWAB12',
  status: 'ticketed',
  pnr: 'ABC123',
  ticketNumbers: ['0001'],
  paymentRequiredBy: null,
  testMode: true,
  airline: offer.airline,
  legs: offer.legs,
  passengers: [
    { type: 'adult', title: 'mr', firstName: 'Ali', lastName: 'Khan', gender: 'm', bornOn: '1990-01-01' },
    { type: 'child', title: 'miss', firstName: 'Sara', lastName: 'Khan', gender: 'f', bornOn: '2021-06-01' },
  ],
  contact: { email: 'ali@example.com', phone: '+923001234567' },
  total: { amount: 21000, currency: 'USD' },
  extras: { seats: [], bags: 0, price: { amount: 0, currency: 'USD' } },
  payment: { method: 'card', status: 'paid', paidAt: '' },
};

type Reply = { status: number; body: unknown } | 'network';
const json = (status: number, body: unknown) => ({ status, body });

/** A fake backend: each route answers from its queue of replies (the last one repeats). */
function mockApi(routes: Record<string, Reply[]>) {
  const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const path = String(url).replace(/^.*\/api/, '');
    calls.push({
      url: path,
      method,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const key = `${method} ${path.split('?')[0]}`;
    const queue = routes[key];
    if (!queue) throw new Error(`Unexpected request ${key}`);
    const reply = queue.length > 1 ? queue.shift()! : queue[0]!;
    if (reply === 'network') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const baseRoutes = (over: Record<string, Reply[]> = {}): Record<string, Reply[]> => ({
  'GET /settings/public': [
    json(200, { paymentMethods: { card: true, jazzcash: true, easypaisa: true, bank: true }, duffelMode: 'test' }),
  ],
  'GET /flights/offers/off_1': [json(200, { offer })],
  'GET /flights/offers/off_1/seats': [json(200, { seatMaps: [] })],
  'POST /bookings/quote': [json(200, quote(21000))],
  'POST /bookings': [json(201, { booking, replayed: false })],
  ...over,
});

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const type = (label: string | RegExp, value: string, index = 0) =>
  fireEvent.change(screen.getAllByLabelText(label)[index]!, { target: { value } });

async function fillTravellers(childBornOn = '2021-06-01') {
  await screen.findByText('Adult 1');
  type('First and middle names', 'Ali', 0);
  type('Last name', 'Khan', 0);
  type('Date of birth', '1990-01-01', 0);
  type('First and middle names', 'Sara', 1);
  type('Last name', 'Khan', 1);
  type('Date of birth', childBornOn, 1);
  type('Email', 'ali@example.com');
  type('Mobile number', '0300 1234567');
  fireEvent.click(screen.getByRole('button', { name: 'Continue to seats and bags' }));
}

async function toReview(method = /Debit or credit card/) {
  await fillTravellers();
  fireEvent.click(await screen.findByRole('button', { name: 'Continue to payment' }));
  fireEvent.click(await screen.findByLabelText(method));
  fireEvent.click(screen.getByRole('button', { name: 'Review booking' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: /names match/ }));
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('booking page', () => {
  it('books at the server-quoted total with an Idempotency-Key and lands on the e-ticket', async () => {
    const calls = mockApi(baseRoutes());
    const router = renderAt('/book/off_1');
    await toReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and pay USD 210.00' }));

    expect(await screen.findByText('Your e-ticket')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/booking/PWAB12');
    expect(screen.getByText('ABC123')).toBeInTheDocument();

    const post = calls.find((c) => c.method === 'POST' && c.url === '/bookings')!;
    expect(post.headers['Idempotency-Key']).toMatch(/^[A-Za-z0-9_-]{16,100}$/);
    expect(post.body).toMatchObject({
      offerId: 'off_1',
      contact: { email: 'ali@example.com', phone: '+923001234567' },
      paymentMethod: 'card',
      services: [],
      expectedTotal: { amount: 21000, currency: 'USD' },
    });
    expect((post.body as { passengers: unknown[] }).passengers).toHaveLength(2);
  });

  it("stops when a child's date of birth does not match the age searched", async () => {
    mockApi(baseRoutes());
    renderAt('/book/off_1');
    await fillTravellers('2020-06-01');
    expect(await screen.findByText(/searched for a child aged 8.*makes them 9/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue to payment' })).not.toBeInTheDocument();
  });

  it('shows a price change and books at the new total with a new key', async () => {
    const calls = mockApi(
      baseRoutes({
        'POST /bookings/quote': [json(200, quote(21000)), json(200, quote(22050))],
        'POST /bookings': [
          json(409, {
            error: {
              code: 'PRICE_CHANGED',
              message: 'The price has changed.',
              details: { total: { amount: 22050, currency: 'USD' } },
            },
          }),
          json(201, { booking, replayed: false }),
        ],
      }),
    );
    renderAt('/book/off_1');
    await toReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and pay USD 210.00' }));

    expect(await screen.findByText(/It was USD 210.00 and is now USD 220.50/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and pay USD 220.50' }));
    expect(await screen.findByText('Your e-ticket')).toBeInTheDocument();

    const posts = calls.filter((c) => c.method === 'POST' && c.url === '/bookings');
    expect(posts.map((p) => (p.body as { expectedTotal: { amount: number } }).expectedTotal.amount)).toEqual([
      21000, 22050,
    ]);
    expect(posts[0]!.headers['Idempotency-Key']).not.toBe(posts[1]!.headers['Idempotency-Key']);
  });

  it('retries a failed request with the same Idempotency-Key', async () => {
    const calls = mockApi(baseRoutes({ 'POST /bookings': ['network', json(201, { booking, replayed: true })] }));
    renderAt('/book/off_1');
    await toReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and pay USD 210.00' }));
    expect(await screen.findByText(/safely try again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and pay USD 210.00' }));
    expect(await screen.findByText('Your e-ticket')).toBeInTheDocument();

    const keys = calls
      .filter((c) => c.method === 'POST' && c.url === '/bookings')
      .map((c) => c.headers['Idempotency-Key']);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('explains an airline refusal and offers another flight', async () => {
    mockApi(
      baseRoutes({
        'GET /flights/offers/off_1': [
          json(200, { offer: { ...offer, airline: { ...offer.airline, code: 'EK', name: 'Emirates' } } }),
        ],
        'POST /bookings': [json(502, { error: { code: 'AIRLINE_ERROR', message: 'The airline did not confirm.' } })],
      }),
    );
    renderAt('/book/off_1');
    await toReview();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and pay USD 210.00' }));
    expect(await screen.findByText('Emirates did not confirm this booking')).toBeInTheDocument();
    expect(screen.getByText(/only Duffel Airways \(ZZ\) flights can be booked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose another flight' })).toHaveAttribute('href', '/');
  });

  it('sends a fare that is gone back to search', async () => {
    mockApi(
      baseRoutes({
        'GET /flights/offers/off_1': [json(409, { error: { code: 'OFFER_UNAVAILABLE', message: 'Gone' } })],
      }),
    );
    renderAt('/book/off_1');
    expect(await screen.findByText('This fare is no longer available')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search again' })).toHaveAttribute('href', '/');
  });

  it('says when the seat map fails to load and loads it on retry', async () => {
    const seatMap = {
      segmentId: 'seg_1',
      sliceId: 'sli_1',
      cabins: [
        {
          cabinClass: 'economy',
          deck: 0,
          aisles: 1,
          rows: [
            [
              [
                {
                  type: 'seat',
                  designator: '12A',
                  disclosures: [],
                  options: [{ serviceId: 'ase_S12A', passengerId: 'pas_A', price: { amount: 0, currency: 'USD' } }],
                },
              ],
            ],
          ],
        },
      ],
    };
    mockApi(
      baseRoutes({
        'GET /flights/offers/off_1/seats': [
          json(502, { error: { code: 'SUPPLIER_UNAVAILABLE', message: 'Try again' } }),
          json(200, { seatMaps: [seatMap] }),
        ],
      }),
    );
    renderAt('/book/off_1');
    await fillTravellers();

    expect(await screen.findByText(/could not load the seat map/)).toBeInTheDocument();
    expect(screen.queryByText(/does not offer seat selection/)).not.toBeInTheDocument();
    // Seats are optional, so the customer can still carry on.
    expect(screen.getByRole('button', { name: 'Continue to payment' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Seat map')).toBeInTheDocument();
    expect(screen.queryByText(/could not load the seat map/)).not.toBeInTheDocument();
  });

  it('does not offer bank transfer once a bag is added', async () => {
    mockApi(baseRoutes());
    renderAt('/book/off_1');
    await fillTravellers();
    fireEvent.click(await screen.findByRole('checkbox', { name: /Add Extra checked bag up to 23 kg for Ali Khan/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    expect(await screen.findByLabelText(/Bank transfer/)).toBeDisabled();
    expect(screen.getByText(/Not available with seats or bags/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('summary-total')).toHaveTextContent('USD 240.00'));
  });
});
