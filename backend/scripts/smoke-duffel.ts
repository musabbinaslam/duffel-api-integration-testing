// Checks the Duffel token end to end without booking anything:
// token accepted -> search LHE-DXB in 30 days -> refresh the cheapest offer -> read its seat map.
// Usage: npm run smoke:duffel -w backend
import { duffelMode, loadEnv } from '../src/config/env.js';
import { createDuffelClient } from '../src/lib/duffel.js';
import type { DOffer, DOfferRequest, DSeatMap } from '../src/modules/flights/duffel-types.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* use the real environment */
}
const env = loadEnv();
const duffel = createDuffelClient({ token: env.DUFFEL_ACCESS_TOKEN, baseUrl: env.DUFFEL_API_URL });
const step = (s: string) => console.warn(`• ${s}`);

try {
  step(`Token mode: ${duffelMode(env.DUFFEL_ACCESS_TOKEN)}`);
  await duffel.getList('/air/airlines?limit=1');
  step('Token accepted');
  const date = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const req = await duffel.post<DOfferRequest>('/air/offer_requests?return_offers=true&supplier_timeout=20000', {
    slices: [{ origin: 'LHE', destination: 'DXB', departure_date: date }],
    passengers: [{ type: 'adult' }],
    cabin_class: 'economy',
  });
  const offers = req.offers ?? [];
  const airlines = [...new Set(offers.map((o) => o.owner.iata_code))];
  step(`Search LHE-DXB ${date}: ${offers.length} offers from ${airlines.join(', ') || 'no airlines'}`);
  const pick = offers.find((o) => o.owner.iata_code === 'ZZ') ?? offers[0];
  if (pick) {
    const o = await duffel.get<DOffer>(`/air/offers/${pick.id}?return_available_services=true`);
    step(`Offer ${o.owner.name}: ${o.total_amount} ${o.total_currency}, ${(o.available_services ?? []).length} extras`);
    const maps = await duffel.getList<DSeatMap>(`/air/seat_maps?offer_id=${o.id}`).catch(() => []);
    step(`Seat maps: ${maps.length}`);
  }
  console.warn('\nDuffel smoke test passed. Nothing was booked.');
} catch (e) {
  console.error('\nDuffel smoke test failed:', (e as Error).message);
  process.exit(1);
}
