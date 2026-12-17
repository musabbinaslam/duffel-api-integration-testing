# 4. Idempotent booking creation

Status: accepted

`POST /api/bookings` needs an `Idempotency-Key`. The key is claimed before calling Duffel. On a Duffel failure it is
released so the customer can retry; on success it points at the booking, so a retried request (double click, flaky
network) returns the same booking. If Duffel booked but saving failed, the key stays claimed and the error is logged
with the Duffel order id for manual recovery, so nobody is booked twice.
