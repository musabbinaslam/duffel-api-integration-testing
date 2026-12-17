// Prints a Duffel order and the matching portal booking side by side, for support work.
// Usage: npx tsx tools/inspect-order.ts <portal ref | PNR | ord_ id>
import { loadEnv } from '../src/config/env.js';
import { createDuffelClient } from '../src/lib/duffel.js';
import type { DOrder } from '../src/modules/flights/duffel-types.js';
import { orderStatus, ticketNumbers } from '../src/modules/flights/mappers.js';
import { openStore } from '../src/store/index.js';

try {
  process.loadEnvFile('.env');
} catch {
  /* use the real environment */
}
const arg = (process.argv[2] ?? '').trim();
if (!arg) {
  console.error('Give a portal reference, a PNR or a Duffel order id');
  process.exit(1);
}
const env = loadEnv();
const store = await openStore(env);
const duffel = createDuffelClient({ token: env.DUFFEL_ACCESS_TOKEN, baseUrl: env.DUFFEL_API_URL });

const booking = arg.startsWith('ord_')
  ? null
  : ((await store.bookings.get(arg.toUpperCase())) ?? (await store.bookings.findByPnr(arg.toUpperCase())));
const orderId = arg.startsWith('ord_') ? arg : booking?.duffel.orderId;
if (!orderId) {
  console.error('No booking found for', arg);
  process.exit(1);
}
const order = await duffel.get<DOrder>(`/air/orders/${orderId}`);
console.warn(
  JSON.stringify(
    {
      portal: booking && { ref: booking.ref, status: booking.status, money: booking.money, payment: booking.payment },
      duffel: {
        id: order.id,
        pnr: order.booking_reference,
        status: orderStatus(order),
        total: `${order.total_amount} ${order.total_currency}`,
        tickets: ticketNumbers(order),
        liveMode: order.live_mode,
      },
      inSync: booking ? booking.status === orderStatus(order) : null,
    },
    null,
    2,
  ),
);
