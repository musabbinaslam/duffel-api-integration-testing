import { Link } from 'react-router';
import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { Icon } from '../../components/ui/Icon';
import { LegRow } from '../../components/ui/LegRow';
import { formatMoney } from '../../lib/money';
import type { Booking, Condition } from '../../types/api';
import { PAYMENT_LABELS } from '../booking/helpers';

const TITLE: Record<string, string> = { mr: 'Mr', mrs: 'Mrs', ms: 'Ms', miss: 'Miss', dr: 'Dr' };
const STATUS: Record<Booking['status'], [string, 'good' | 'wait' | 'bad']> = {
  ticketed: ['Ticketed', 'good'],
  confirmed: ['Confirmed', 'good'],
  on_hold: ['On hold, awaiting payment', 'wait'],
  cancelled: ['Cancelled', 'bad'],
};

function conditionText(c: Condition | null, what: 'Changes' | 'Refunds') {
  if (!c) return `${what}: ask us, the airline has not said.`;
  if (!c.allowed) return `${what}: not allowed by the airline.`;
  if (c.fee && c.currency)
    return `${what}: allowed, airline fee ${formatMoney({ amount: c.fee, currency: c.currency })}.`;
  return `${what}: allowed.`;
}

/** The booking as the customer sees it in Manage booking. */
export function BookingSummary({ booking: b }: { booking: Booking }) {
  const [label, tone] = STATUS[b.status];
  return (
    <>
      <article className="glass result" aria-label="Booking details">
        <div className="body">
          <div className="row spread">
            <span className="row" style={{ gap: 12 }}>
              <AirlineLogo code={b.airline.code} name={b.airline.name} url={b.airline.logoUrl} size={40} />
              <span className="stack" style={{ gap: 0 }}>
                <strong>{b.airline.name}</strong>
                <span className="muted small">{b.trip.cabin}</span>
              </span>
            </span>
            <span className={`pill ${tone}`}>
              <span className="dot" /> {label}
            </span>
          </div>
          {b.legs.map((l) => (
            <div key={l.sliceId} className="ticket-leg">
              <div className="route" style={{ fontSize: 32 }}>
                {l.from} <Icon name="arrow-right-bold" size="0.62em" /> {l.to}
              </div>
              <LegRow leg={l} />
            </div>
          ))}
        </div>
        <div className="stub">
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">Parwaz reference</span>
            <span className="big-ref mono">{b.ref}</span>
          </span>
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">Airline reference (PNR)</span>
            <span className="mono" style={{ fontSize: 20, fontWeight: 600, letterSpacing: '0.04em' }}>
              {b.pnr}
            </span>
          </span>
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">{b.payment.status === 'paid' ? 'Total paid' : 'Total'}</span>
            <span className="price num">{formatMoney(b.total)}</span>
            <span className="soft small">
              {PAYMENT_LABELS[b.payment.method]} · {b.payment.status === 'paid' ? 'paid' : 'waiting for payment'}
            </span>
          </span>
          {b.status !== 'cancelled' && (
            <Link className="btn sm" to={`/booking/${b.ref}`}>
              Open e-ticket
            </Link>
          )}
        </div>
      </article>

      <section className="card stack">
        <h3>Travellers</h3>
        <ul className="plain-list">
          {b.passengers.map((p, i) => (
            <li key={i}>
              <strong>
                {TITLE[p.title] ?? p.title} {p.firstName} {p.lastName}
              </strong>
              <span className="muted"> · {p.type === 'child' ? 'Child' : 'Adult'}</span>
            </li>
          ))}
        </ul>
        {(b.extras.seats.length > 0 || b.extras.bags > 0) && (
          <p className="soft">
            {b.extras.seats.length > 0 && `Seats ${b.extras.seats.join(', ')}`}
            {b.extras.seats.length > 0 && b.extras.bags > 0 && ' · '}
            {b.extras.bags > 0 && `${b.extras.bags} extra bag${b.extras.bags > 1 ? 's' : ''}`}
          </p>
        )}
        <ul className="plain-list muted small">
          <li>{conditionText(b.conditions.change, 'Changes')}</li>
          <li>{conditionText(b.conditions.refund, 'Refunds')}</li>
        </ul>
      </section>
    </>
  );
}
