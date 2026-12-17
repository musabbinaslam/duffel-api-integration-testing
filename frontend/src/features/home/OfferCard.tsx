import { Link } from 'react-router';
import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { Icon } from '../../components/ui/Icon';
import { LegRow } from '../../components/ui/LegRow';
import { formatMoney } from '../../lib/money';
import type { Offer } from '../../types/api';

export function OfferCard({ offer, testMode }: { offer: Offer; testMode: boolean }) {
  const bags = offer.checkedBags
    ? `${offer.checkedBags} checked bag${offer.checkedBags > 1 ? 's' : ''}`
    : 'No checked bag';
  return (
    <article className="glass result" aria-label={`${offer.airline.name} ${formatMoney(offer.price)}`}>
      <div className="body">
        <div className="row">
          <AirlineLogo code={offer.airline.code} name={offer.airline.name} url={offer.airline.logoUrl} />
          <h3 className="grow">{offer.airline.name}</h3>
          {testMode && offer.airline.code === 'ZZ' && <span className="pill good">Bookable in test mode</span>}
        </div>
        {offer.legs.map((l) => (
          <LegRow key={l.sliceId} leg={l} />
        ))}
      </div>
      <div className="stub">
        <span className="price num">{formatMoney(offer.price)}</span>
        <span className="muted small">total for all travellers</span>
        <span className="muted small">
          {bags}
          {offer.legs[0]?.fareBrand ? ` · ${offer.legs[0].fareBrand}` : ''} · taxes included
        </span>
        <Link
          className="btn primary sm"
          to={`/book/${offer.id}`}
          aria-label={`Select ${offer.airline.name} ${formatMoney(offer.price)}`}
        >
          Select
          <Icon name="arrow-right-bold" size={16} className="go" />
        </Link>
      </div>
    </article>
  );
}
