import { Link, useLocation, useParams } from 'react-router';
import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { formatDate } from '../../lib/dates';
import { formatDuration, formatMoney } from '../../lib/money';
import type { Booking } from '../../types/api';
import { PAYMENT_LABELS, ticketStorageKey } from './helpers';

const TITLE: Record<string, string> = { mr: 'Mr', mrs: 'Mrs', ms: 'Ms', miss: 'Miss', dr: 'Dr' };

function readStored(ref: string): Booking | null {
  try {
    const raw = sessionStorage.getItem(ticketStorageKey(ref));
    return raw ? (JSON.parse(raw) as Booking) : null;
  } catch {
    return null;
  }
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** The page a customer lands on after booking: their e-ticket, or what to do next for a held booking. */
export function TicketPage() {
  const { ref = '' } = useParams();
  const state = useLocation().state as { booking?: Booking } | null;
  const b = state?.booking?.ref === ref ? state.booking : readStored(ref);

  if (!b)
    return (
      <div className="card stack">
        <h1>Booking {ref}</h1>
        <p className="muted">
          To see this booking, open <Link to="/manage">Manage booking</Link> and enter the reference with a
          passenger&apos;s last name.
        </p>
      </div>
    );

  const held = b.status === 'on_hold';
  const heading =
    b.status === 'ticketed'
      ? 'Your e-ticket'
      : b.status === 'confirmed'
        ? 'Booking confirmed'
        : held
          ? 'Your seats are held'
          : 'Booking cancelled';

  return (
    <div className="stack ticket">
      <div className="row spread no-print">
        <span className={`pill ${held ? 'wait' : b.status === 'cancelled' ? 'bad' : 'good'}`}>
          <span className="dot" /> {b.status.replace('_', ' ')}
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>

      <section className="card stack">
        <h1>{heading}</h1>
        {b.testMode && <p className="muted">Test booking: no real ticket was issued and no money was taken.</p>}
        <div className="refs">
          <div>
            <div className="muted small">Parwaz reference</div>
            <div className="big-ref mono">{b.ref}</div>
          </div>
          <div>
            <div className="muted small">Airline reference (PNR)</div>
            <div className="big-ref mono">{b.pnr}</div>
          </div>
        </div>
        {held && (
          <div className="alert wait" role="status">
            <strong>Pay by bank transfer to get your tickets.</strong> Transfer {formatMoney(b.total)} and write{' '}
            <span className="mono">{b.ref}</span> as the payment reference. We issue the tickets as soon as the money
            arrives.
            {b.paymentRequiredBy && (
              <>
                {' '}
                The airline keeps the seats until <strong>{dateTime(b.paymentRequiredBy)}</strong>, then releases them.
              </>
            )}
          </div>
        )}
        <p className="muted small">
          Keep the Parwaz reference. With a passenger&apos;s last name it opens this booking in{' '}
          <Link to="/manage">Manage booking</Link>.
        </p>
      </section>

      <section className="card stack">
        <div className="row">
          <AirlineLogo code={b.airline.code} name={b.airline.name} url={b.airline.logoUrl} />
          <h2>{b.airline.name}</h2>
        </div>
        {b.legs.map((l) => (
          <div key={l.sliceId} className="ticket-leg">
            <div className="muted">{formatDate(l.date)}</div>
            <div className="leg-line">
              <span className="time">{l.departTime}</span>
              <strong>{l.from}</strong>
              <span className="muted">→</span>
              <span className="time">
                {l.arriveTime}
                {l.dayOffset > 0 && <sup>+{l.dayOffset}</sup>}
              </span>
              <strong>{l.to}</strong>
            </div>
            <div className="muted">
              {l.flightNumber} · {formatDuration(l.durationMins)} ·{' '}
              {l.stops === 0 ? 'Direct' : `${l.stops} stop${l.stops > 1 ? 's' : ''} via ${l.via.join(', ')}`} ·{' '}
              {l.cabin}
              {l.operatedBy ? ` · operated by ${l.operatedBy}` : ''} · {l.baggage.checked} checked bag
              {l.baggage.checked === 1 ? '' : 's'} included
            </div>
          </div>
        ))}
      </section>

      <section className="card stack">
        <h2>Travellers</h2>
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
        {b.ticketNumbers.length > 0 && (
          <div>
            <div className="muted small">E-ticket numbers</div>
            <div className="mono">{b.ticketNumbers.join(', ')}</div>
          </div>
        )}
        {(b.extras.seats.length > 0 || b.extras.bags > 0) && (
          <div className="muted">
            {b.extras.seats.length > 0 && `Seats ${b.extras.seats.join(', ')}`}
            {b.extras.seats.length > 0 && b.extras.bags > 0 && ' · '}
            {b.extras.bags > 0 && `${b.extras.bags} extra bag${b.extras.bags > 1 ? 's' : ''}`}
          </div>
        )}
      </section>

      <section className="card stack">
        <h2>Payment</h2>
        <dl className="price-lines">
          {b.extras.price.amount > 0 && (
            <>
              <dt>Seats and bags</dt>
              <dd>{formatMoney(b.extras.price)}</dd>
            </>
          )}
          <dt className="total">Total</dt>
          <dd className="total">{formatMoney(b.total)}</dd>
        </dl>
        <p className="muted">
          {PAYMENT_LABELS[b.payment.method]} · {b.payment.status === 'paid' ? 'paid' : 'waiting for payment'}
        </p>
        <p className="muted small">
          Contact on this booking: {b.contact.email} · {b.contact.phone}
        </p>
      </section>

      <div className="row no-print">
        <Link className="btn" to="/">
          Book another flight
        </Link>
        <Link className="btn" to="/manage">
          Manage booking
        </Link>
      </div>
    </div>
  );
}
