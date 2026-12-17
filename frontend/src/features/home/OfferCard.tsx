import { Link } from 'react-router';
import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { formatDate } from '../../lib/dates';
import { formatDuration, formatMoney } from '../../lib/money';
import type { Offer } from '../../types/api';

export function OfferCard({ offer, testMode }: { offer: Offer; testMode: boolean }) {
  return (
    <article className="card offer" aria-label={`${offer.airline.name} ${formatMoney(offer.price)}`}>
      <AirlineLogo code={offer.airline.code} name={offer.airline.name} url={offer.airline.logoUrl} />
      <div className="stack" style={{ gap: 6 }}>
        <div className="row">
          <strong>{offer.airline.name}</strong>
          {testMode && offer.airline.code === 'ZZ' && <span className="pill good">Bookable in test mode</span>}
        </div>
        {offer.legs.map((l) => (
          <div className="leg-line" key={l.sliceId}>
            <span className="muted">{formatDate(l.date)}</span>
            <span className="time">{l.departTime}</span>
            <span>
              {l.from} → {l.to}
            </span>
            <span className="time">
              {l.arriveTime}
              {l.dayOffset > 0 && <sup>+{l.dayOffset}</sup>}
            </span>
            <span className="muted">
              {formatDuration(l.durationMins)} ·{' '}
              {l.stops === 0 ? 'Direct' : `${l.stops} stop${l.stops > 1 ? 's' : ''} via ${l.via.join(', ')}`}
            </span>
          </div>
        ))}
        <span className="muted">
          {offer.checkedBags ? `${offer.checkedBags} checked bag${offer.checkedBags > 1 ? 's' : ''}` : 'No checked bag'}
          {offer.legs[0]?.fareBrand ? ` · ${offer.legs[0].fareBrand}` : ''}
        </span>
      </div>
      <div className="price">
        <strong>{formatMoney(offer.price)}</strong>
        <div className="muted">total for all travellers</div>
        <Link
          className="btn primary select"
          to={`/book/${offer.id}`}
          aria-label={`Select ${offer.airline.name} ${formatMoney(offer.price)}`}
        >
          Select
        </Link>
      </div>
    </article>
  );
}
