# Duffel notes

- API v2, header `Duffel-Version: v2`. Token only on the backend, never in the browser.
- Test mode: offers come in USD. Only **Duffel Airways (ZZ)** reliably books. Others (e.g. Emirates) answer
  `internal_error`, shown to customers as AIRLINE_ERROR with nothing charged.
- A child's `bornOn` must match the age given at search, or Duffel answers `born_on_does_not_match` (DETAILS_REJECTED).
- Phone numbers must be E.164 (`+923001234567`).
- Instant orders are paid from the Duffel balance at **cost** (fare + extras). The agency markup is what the customer
  pays on top; it is recorded in `money.markup` and never sent to Duffel or the browser.
- Held orders (bank transfer) cannot carry seats or bags, and the price can change before payment: mark-paid checks it.
- Cancellations refund to the Duffel balance. The customer refund is the airline refund; the markup is kept.
- See bookings in app.duffel.com with the Test mode switch on → Flights. Each order has `metadata.portal_ref`.
