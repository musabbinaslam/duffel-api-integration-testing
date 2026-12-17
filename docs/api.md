# API

Base path `/api`. JSON in and out. Money is always `{ "amount": <integer minor units>, "currency": "USD" }`:
`{ "amount": 21000, "currency": "USD" }` is USD 210.00.

Errors: `{ "error": { "code": "PRICE_CHANGED", "message": "...", "details": {...} } }`.

| Code                                 | Status | Meaning                                                         |
| ------------------------------------ | ------ | --------------------------------------------------------------- |
| VALIDATION_FAILED                    | 400    | Request is wrong; `details.issues` lists each field             |
| BAD_REQUEST                          | 400    | Request is valid but not allowed, e.g. extras on a bank hold    |
| UNAUTHORIZED                         | 401    | Admin key missing or wrong                                      |
| NOT_FOUND                            | 404    |                                                                 |
| OFFER_UNAVAILABLE                    | 409    | Fare gone or expired: search again                              |
| PRICE_CHANGED                        | 409    | Total differs from what the customer saw; `details` has the new |
| HOLD_NOT_AVAILABLE                   | 409    | Fare must be paid now                                           |
| SERVICE_UNAVAILABLE                  | 409    | A chosen seat or bag is no longer offered                       |
| QUOTE_NEEDED / QUOTE_EXPIRED         | 409    | Ask for a cancel or change quote first                          |
| REQUEST_IN_PROGRESS                  | 409    | Same Idempotency-Key still running                              |
| IDEMPOTENCY_KEY_REUSED               | 422    | Same key, different booking body                                |
| DETAILS_REJECTED                     | 422    | Airline rejected passenger details; `details.duffelCode`        |
| RATE_LIMITED                         | 429    |                                                                 |
| AIRLINE_ERROR                        | 502    | Airline did not confirm. Nothing charged                        |
| SUPPLIER_BUSY / SUPPLIER_UNAVAILABLE | 503    | Duffel slow, or token wrong/expired                             |

## Public

- `GET /health`: `{ ok, duffel: { mode, reachable, error }, store: { kind, ok } }`
- `GET /settings/public`: payment methods on/off, Duffel mode
- `GET /places?q=lah`: airport suggestions
- `POST /flights/search`: `{ slices: [{from,to,date}], adults, childAges: [8], cabin }` → offers with customer `price`
- `GET /flights/offers/:id`: fresh offer with extras (`services`)
- `GET /flights/offers/:id/seats`: seat maps, each seat with `options: [{ serviceId, passengerId, price }]`

## Bookings

`POST /bookings/quote` `{ offerId, services, paymentMethod }` → `quote: { fare, seats, bags, extras, total, seatNumbers,
bagCount }`. Prices the booking with the same code `POST /bookings` uses, from fresh Duffel data. The booking page shows
this total and sends it back as `expectedTotal`.

`POST /bookings` with header `Idempotency-Key: <16-100 chars, new per booking attempt, reuse on retry>`:

```json
{
  "offerId": "off_...",
  "passengers": [
    { "id": "pas_...", "title": "mr", "firstName": "Ali", "lastName": "Khan", "gender": "m", "bornOn": "1990-01-01" }
  ],
  "contact": { "email": "ali@example.com", "phone": "+923001234567" },
  "services": [{ "id": "ase_...", "quantity": 1 }],
  "paymentMethod": "card | jazzcash | easypaisa | bank",
  "expectedTotal": { "amount": 25500, "currency": "USD" }
}
```

The server re-reads the offer, prices fare, markup, seats and bags itself, and refuses with `PRICE_CHANGED` if
`expectedTotal` differs. `bank` holds the seats (no extras allowed) until an admin marks it paid. Retrying with the same
key returns the same booking (`200`, `replayed: true`) and never books twice.

Manage (until customer sign-in, the passenger last name proves ownership):

- `GET /bookings/lookup?ref=PWAB12&lastName=Khan` (`ref` may also be the airline PNR)
- `POST /bookings/:ref/cancel-quote` `{ lastName }` → `booking.cancellation.refund`
- `POST /bookings/:ref/cancel` `{ lastName }`
- `POST /bookings/:ref/change-quote` `{ lastName, sliceId, date }` → `options` (cheapest first)
- `POST /bookings/:ref/change` `{ lastName, changeOfferId, expectedChangeTotal }`

## Admin (`x-admin-key` header)

- `GET /admin/bookings?status=on_hold&limit=25&before=<createdAt>`: full records incl. `money.supplier` and `money.markup`
- `GET /admin/bookings/:ref`
- `POST /admin/bookings/:ref/mark-paid` `{ acceptNewPrice?: boolean }`: pays a held order, issues tickets
- `POST /admin/bookings/:ref/sync`: re-read from Duffel
- `GET /admin/settings`, `PUT /admin/settings/pricing`, `PUT /admin/settings/payments`
