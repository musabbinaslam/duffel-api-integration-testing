# 2. Money as integer minor units, priced on the server

Status: accepted

Amounts are integers in the currency's smallest unit plus an ISO code. Duffel's decimal strings are parsed exactly.
Markup is rounded up to the cent. The browser sends the total it showed (`expectedTotal`); the server re-prices from
Duffel and refuses on any difference. The browser never sees supplier cost or markup.
