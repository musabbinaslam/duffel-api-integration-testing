import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { formatDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import type { Money, Offer, Quote } from '../../types/api';

interface Props {
  offer: Offer;
  seats: Money;
  bags: Money;
  /** The server's price once the customer reaches the review step. Until then the total is an estimate. */
  quote: Quote | null;
}

export function PriceSummary({ offer, seats, bags, quote }: Props) {
  const n = offer.passengers.length;
  const fare = quote?.fare ?? offer.price;
  const seatsM = quote?.seats ?? seats;
  const bagsM = quote?.bags ?? bags;
  const total = quote?.total ?? { amount: fare.amount + seatsM.amount + bagsM.amount, currency: fare.currency };

  return (
    <aside className="card stack summary" aria-label="Trip and price">
      <div className="row">
        <AirlineLogo code={offer.airline.code} name={offer.airline.name} url={offer.airline.logoUrl} />
        <strong>{offer.airline.name}</strong>
      </div>
      {offer.legs.map((l) => (
        <div key={l.sliceId}>
          <strong>
            {l.from} → {l.to}
          </strong>
          <div className="muted">
            {formatDate(l.date)} · {l.departTime}–{l.arriveTime}
            {l.dayOffset > 0 ? ` (+${l.dayOffset})` : ''} · {l.stops === 0 ? 'Direct' : `${l.stops} stop`}
          </div>
        </div>
      ))}
      <dl className="price-lines">
        <dt>
          Fare, {n} traveller{n > 1 ? 's' : ''}
        </dt>
        <dd>{formatMoney(fare)}</dd>
        {seatsM.amount > 0 && (
          <>
            <dt>Seats</dt>
            <dd>{formatMoney(seatsM)}</dd>
          </>
        )}
        {bagsM.amount > 0 && (
          <>
            <dt>Extra bags</dt>
            <dd>{formatMoney(bagsM)}</dd>
          </>
        )}
        <dt className="total">Total</dt>
        <dd className="total" data-testid="summary-total">
          {formatMoney(total)}
        </dd>
      </dl>
      <p className="muted small">
        {quote
          ? 'Price confirmed with the airline just now.'
          : 'Taxes included. The airline confirms the price at the last step.'}
      </p>
    </aside>
  );
}
