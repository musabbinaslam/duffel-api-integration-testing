import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../router';

const offer = {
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
      places: [],
    },
  ],
  stops: 0,
  checkedBags: 1,
  price: { amount: 17509, currency: 'USD' },
  passengers: [{ id: 'pas_1', type: 'adult', age: null }],
  conditions: { change: null, refund: null },
  holdAllowed: true,
  passportRequired: false,
};

function mockApi() {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const body = url.endsWith('/api/health')
      ? {
          ok: true,
          duffel: { mode: 'test', reachable: true, error: null },
          store: { kind: 'memory', ok: true, error: null },
          time: '',
        }
      : url.endsWith('/api/settings/public')
        ? { paymentMethods: { card: true, jazzcash: true, easypaisa: true, bank: true }, duffelMode: 'test' }
        : { offerRequestId: 'orq_1', liveMode: false, offers: [offer] };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderApp() {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('home page', () => {
  it('shows system status and the test-mode strip', async () => {
    mockApi();
    renderApp();
    expect(await screen.findByText(/Duffel test/)).toBeInTheDocument();
    expect(await screen.findByText(/Test mode: bookings are not real/)).toBeInTheDocument();
  });

  it('searches and lists offers with the customer price', async () => {
    const fetchMock = mockApi();
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    expect(await screen.findByText('USD 175.09')).toBeInTheDocument();
    expect(screen.getByText('Bookable in test mode')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/api/flights/search'));
    const sent = JSON.parse(String(call?.[1]?.body));
    expect(sent.slices).toHaveLength(2);
    expect(sent.slices[0]).toMatchObject({ from: 'LHE', to: 'DXB' });
  });
});
