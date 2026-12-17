import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../router';
import type { Booking, ChangeOption, Leg } from '../../types/api';

const leg = (sliceId: string, from: string, to: string, date: string, departTime = '12:23'): Leg => ({
  sliceId,
  date,
  from,
  to,
  departTime,
  arriveTime: '14:36',
  dayOffset: 0,
  durationMins: 193,
  stops: 0,
  via: [],
  flightNumber: 'ZZ 8085',
  operatedBy: '',
  fareBrand: 'Basic',
  cabin: 'Economy',
  baggage: { checked: 1, carryOn: 1 },
  segments: [],
  places: [],
});

const booking: Booking = {
  ref: 'PW2W54',
  status: 'ticketed',
  createdAt: '2026-12-17T10:00:00Z',
  pnr: 'PNWSGB',
  ticketNumbers: ['1'],
  paymentRequiredBy: null,
  testMode: true,
  airline: { code: 'ZZ', name: 'Duffel Airways', logoUrl: null },
  trip: { kind: 'return', cabin: 'economy', origin: 'LHE', destination: 'DXB', departureDate: '2027-01-17' },
  legs: [leg('sli_out', 'LHE', 'DXB', '2027-01-17'), leg('sli_back', 'DXB', 'LHE', '2027-01-24')],
  passengers: [
    { type: 'adult', title: 'mr', firstName: 'Ahmed', lastName: 'Testuser', gender: 'm', bornOn: '1990-05-15' },
  ],
  contact: { email: 'ahmed.test@example.com', phone: '+923001234567' },
  conditions: {
    change: { allowed: true, fee: 3000, currency: 'USD' },
    refund: { allowed: false, fee: null, currency: null },
  },
  total: { amount: 21873, currency: 'USD' },
  extras: { seats: ['28C'], bags: 1, price: { amount: 4000, currency: 'USD' } },
  payment: { method: 'jazzcash', status: 'paid', paidAt: '2026-12-17T10:00:00Z' },
  cancellation: null,
  events: [],
};

const option = (id: string, amount: number): ChangeOption => ({
  id,
  price: { amount, currency: 'USD' },
  penalty: { amount: 3000, currency: 'USD' },
  expiresAt: null,
  legs: [leg('sli_new', 'LHE', 'DXB', '2027-01-20', '08:10')],
});

type Reply = { status: number; body: unknown };
const json = (status: number, body: unknown): Reply => ({ status, body });

/** A fake backend: each route answers from its queue of replies (the last one repeats). */
function mockApi(table: Record<string, Reply[]>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = String(url).replace(/^.*\/api/, '');
      if (path.startsWith('/bookings'))
        calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const queue = table[`${method} ${path.split('?')[0]}`] ?? (method === 'GET' ? [json(404, {})] : undefined);
      if (!queue) throw new Error(`Unexpected request ${method} ${path}`);
      const reply = queue.length > 1 ? queue.shift()! : queue[0]!;
      return new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}

function renderManage(path = '/manage') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

async function findBooking(ref = 'pw2w54', lastName = 'testuser') {
  fireEvent.change(await screen.findByLabelText('Booking reference'), { target: { value: ref } });
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: lastName } });
  fireEvent.click(screen.getByRole('button', { name: 'Find booking' }));
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('Manage booking', () => {
  it('finds a booking by reference and last name', async () => {
    const calls = mockApi({ 'GET /bookings/lookup': [json(200, { booking })] });
    renderManage();
    await findBooking();
    const details = await screen.findByRole('article', { name: 'Booking details' });
    expect(within(details).getByText('PW2W54')).toBeInTheDocument();
    expect(within(details).getByText('PNWSGB')).toBeInTheDocument();
    expect(within(details).getByText('USD 218.73')).toBeInTheDocument();
    expect(screen.getByText('Mr Ahmed Testuser')).toBeInTheDocument();
    expect(calls[0]!.path).toBe('/bookings/lookup?ref=PW2W54&lastName=testuser');
    // The e-ticket page can now show it in this tab.
    expect(sessionStorage.getItem('parwaz:booking:PW2W54')).toContain('PNWSGB');
  });

  it('checks the form before asking the server', async () => {
    const calls = mockApi({});
    renderManage();
    await findBooking('ab', 'Khan');
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter the booking reference');
    expect(calls).toHaveLength(0);
  });

  it('says plainly when nothing matches', async () => {
    mockApi({
      'GET /bookings/lookup': [
        json(404, { error: { code: 'NOT_FOUND', message: 'No booking matches this reference and last name' } }),
      ],
    });
    renderManage('/manage?ref=PW2W54');
    expect(await screen.findByLabelText('Booking reference')).toHaveValue('PW2W54');
    await findBooking('PW2W54', 'Wrong');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not find a booking');
  });

  it('cancels only after showing the refund and a confirmation', async () => {
    const quoted = {
      ...booking,
      cancellation: { refund: { amount: 0, currency: 'USD' }, expiresAt: null, confirmedAt: null },
    };
    const cancelled = {
      ...quoted,
      status: 'cancelled' as const,
      cancellation: { ...quoted.cancellation, confirmedAt: '2026-12-18T10:00:00Z' },
    };
    const calls = mockApi({
      'GET /bookings/lookup': [json(200, { booking })],
      'POST /bookings/PW2W54/cancel-quote': [json(200, { booking: quoted })],
      'POST /bookings/PW2W54/cancel': [json(200, { booking: cancelled })],
    });
    renderManage();
    await findBooking();
    fireEvent.click(await screen.findByRole('button', { name: 'See refund amount' }));
    const panel = screen.getByRole('region', { name: 'Cancel booking' });
    expect(await within(panel).findByText('USD 0.00')).toBeInTheDocument();
    expect(within(panel).getByText(/refunds nothing on this fare/)).toBeInTheDocument();

    const confirm = within(panel).getByRole('button', { name: 'Cancel booking' });
    expect(confirm).toBeDisabled();
    expect(calls.filter((c) => c.path.endsWith('/cancel'))).toHaveLength(0);
    fireEvent.click(within(panel).getByRole('checkbox'));
    fireEvent.click(confirm);

    expect(await screen.findByRole('status')).toHaveTextContent('Booking cancelled. There is no refund');
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Cancel booking' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Change a flight' })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === '/bookings/PW2W54/cancel')!.body).toEqual({ lastName: 'testuser' });
  });

  it('asks for the refund again when the quote has expired', async () => {
    const quoted = {
      ...booking,
      cancellation: { refund: { amount: 1500, currency: 'USD' }, expiresAt: null, confirmedAt: null },
    };
    mockApi({
      'GET /bookings/lookup': [json(200, { booking })],
      'POST /bookings/PW2W54/cancel-quote': [json(200, { booking: quoted })],
      'POST /bookings/PW2W54/cancel': [json(409, { error: { code: 'QUOTE_EXPIRED', message: 'expired' } })],
    });
    renderManage();
    await findBooking();
    fireEvent.click(await screen.findByRole('button', { name: 'See refund amount' }));
    const panel = screen.getByRole('region', { name: 'Cancel booking' });
    fireEvent.click(await within(panel).findByRole('checkbox'));
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel booking' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('refund offer expired');
    expect(within(panel).getByRole('button', { name: 'See refund amount' })).toBeInTheDocument();
  });

  it('changes a flight at the price shown, and asks again if the airline price moved', async () => {
    const changed = { ...booking, legs: [option('oco_1', 0).legs[0]!, booking.legs[1]!] };
    const calls = mockApi({
      'GET /bookings/lookup': [json(200, { booking })],
      'POST /bookings/PW2W54/change-quote': [json(200, { options: [option('oco_1', 4500), option('oco_2', 9000)] })],
      'POST /bookings/PW2W54/change': [
        json(409, {
          error: { code: 'PRICE_CHANGED', message: 'moved', details: { price: { amount: 5200, currency: 'USD' } } },
        }),
        json(200, { booking: changed }),
      ],
    });
    renderManage();
    await findBooking();
    const panel = await screen.findByRole('region', { name: 'Change a flight' });

    // Pick the return flight, then a date.
    fireEvent.click(within(panel).getByRole('tab', { name: 'DXB → LHE' }));
    expect(within(panel).getByLabelText('New date')).toHaveValue('2027-01-24');
    fireEvent.click(within(panel).getByRole('tab', { name: 'LHE → DXB' }));
    fireEvent.change(within(panel).getByLabelText('New date'), { target: { value: '2027-01-20' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Find flights' }));

    const radios = await within(panel).findAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(within(panel).getAllByText('Economy · Basic · 1 checked bag')).toHaveLength(2);
    expect(calls.find((c) => c.path.endsWith('/change-quote'))!.body).toEqual({
      lastName: 'testuser',
      sliceId: 'sli_out',
      date: '2027-01-20',
    });
    fireEvent.click(radios[0]!);
    fireEvent.click(within(panel).getByRole('button', { name: 'Change flight and pay USD 45.00' }));

    expect(await within(panel).findByRole('alert')).toHaveTextContent('now USD 52.00');
    fireEvent.click(within(panel).getByRole('button', { name: 'Change flight and pay USD 52.00' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Flight changed. USD 52.00 was charged');

    const confirms = calls.filter((c) => c.path === '/bookings/PW2W54/change');
    expect(confirms.map((c) => (c.body as { expectedChangeTotal: unknown }).expectedChangeTotal)).toEqual([
      { amount: 4500, currency: 'USD' },
      { amount: 5200, currency: 'USD' },
    ]);
    await waitFor(() => expect(screen.getByText('08:10')).toBeInTheDocument());
  });

  it('does not offer changes the airline does not allow', async () => {
    mockApi({
      'GET /bookings/lookup': [
        json(200, {
          booking: {
            ...booking,
            conditions: { ...booking.conditions, change: { allowed: false, fee: null, currency: null } },
          },
        }),
      ],
    });
    renderManage();
    await findBooking();
    const panel = await screen.findByRole('region', { name: 'Change a flight' });
    expect(within(panel).getByText(/does not allow changes/)).toBeInTheDocument();
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument();
  });
});
