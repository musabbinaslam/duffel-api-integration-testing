# Parwaz travel portal: Duffel flights

Your portal demo with the whole flight flow running on Duffel. Hotels, Umrah, visas and tours are still the demo's sample data.

## Run it

You need Node.js 18 or newer. There is nothing to install.

1. Copy `.env.example` to `.env` and put your Duffel token in it:
   ```
   DUFFEL_ACCESS_TOKEN=duffel_test_...
   ```
2. Start the server:
   ```
   npm start
   ```
3. Open http://localhost:8080

The token stays on the server and the browser never sees it. A yellow strip at the top of the page tells you whether you're in test mode, live mode, or offline.

To swap tokens, change `.env` and restart. A `duffel_test_` token books fake tickets. A `duffel_live_` token books **real tickets and spends your Duffel balance**, and the strip turns red.

## What talks to Duffel

| Portal screen | Duffel API |
|---|---|
| Flight search (return, one way, multi-city, adults and children, cabin) | `POST /air/offer_requests` |
| Airport box suggestions | `GET /places/suggestions` |
| Choosing a flight re-checks the price and loads bags | `GET /air/offers/:id?return_available_services=true` |
| Seats and bags step | `GET /air/seat_maps`, plus services on the order |
| Pay by card / JazzCash / Easypaisa, or agent "Issue ticket" | `POST /air/orders` (type `instant`, paid from Duffel balance) |
| Bank transfer, or agent "Hold booking" | `POST /air/orders` (type `hold`) |
| Admin "Transfer received", or agent "Issue ticket" on a held booking | `POST /air/payments` |
| Manage booking: find by airline PNR | `GET /air/orders?booking_reference=` |
| Manage booking: change flight | `POST /air/order_change_requests`, `/air/order_changes`, confirm |
| Cancel (customer, admin, agent release) | `POST /air/order_cancellations`, confirm |
| Refresh from airline | `GET /air/orders/:id` |

## Money

- Flights are priced in the currency Duffel returns (USD in test mode). Your markup percentage and per-airline rules are added on top.
- Agent wallets, profit and reports stay in PKR. They are converted at the rate in **Admin › Settings › Suppliers** (default 280 PKR per USD).
- Seats and bags are passed through at the airline's price, with no markup.
- When a booking is cancelled, the customer gets back what the airline refunds (never more than they paid).

## Tests

With the server running:

```
npm run test:api    # whole flow through the backend: search, seats, order, change, cancel, hold, pay
npm run test:ui     # same flow in a real browser, plus agent wallet and admin; screenshots in test/screens/
```

`test:ui` needs Playwright: `npm i -D playwright` then `npx playwright install chromium`.

## Before going live: still demo

These parts are not production-ready yet:

1. **Customer payments are simulated.** The card, JazzCash and Easypaisa forms don't charge anyone. Duffel is paid from your Duffel balance, so you need a real payment gateway to collect from customers first.
2. **Bookings, agents and the wallet live in the browser** (localStorage). They need a database on the server. Duffel stores the orders themselves, so nothing is lost there.
3. **Admin and agent sign-in are fake.** Any login works.
4. **Hotels, Umrah, visas, tours and the prices on the Deals page are sample data.** So are the example prices on Admin › Markups.
5. Before using a live token: top up your Duffel balance, and decide your cancellation policy. Right now the customer gets back exactly what the airline refunds.
