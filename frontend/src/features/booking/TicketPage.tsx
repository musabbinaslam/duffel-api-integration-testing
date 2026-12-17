import { Link, useLocation, useParams } from 'react-router';
import { AirlineLogo } from '../../components/ui/AirlineLogo';
import { Icon } from '../../components/ui/Icon';
import { LegRow } from '../../components/ui/LegRow';
import { formatMoney } from '../../lib/money';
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

  const pill = `pill ${held ? 'wait' : b.status === 'cancelled' ? 'bad' : 'good'}`;
  const lead = b.passengers[0];

  return (
    <div className="stack ticket" style={{ gap: 24 }}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="row spread">
          <span className={pill}>
            <span className="dot" /> {b.status.replace('_', ' ')}
          </span>
          <button type="button" className="btn sm no-print" onClick={() => window.print()}>
            Print or save as PDF
          </button>
        </div>
        <h1>{heading}</h1>
        {b.testMode && (
          <p className="soft" style={{ fontSize: 18 }}>
            Test booking: no real ticket was issued and no money was taken.
          </p>
        )}
      </div>

      <article className="glass result" aria-label="E-ticket">
        <div className="body">
          <div className="row spread">
            <span className="row" style={{ gap: 12 }}>
              <AirlineLogo code={b.airline.code} name={b.airline.name} url={b.airline.logoUrl} size={40} />
              <span className="stack" style={{ gap: 0 }}>
                <strong>{b.airline.name}</strong>
                <span className="muted small">Parwaz e-ticket</span>
              </span>
            </span>
          </div>
          <div className="row top" style={{ gap: '14px 36px' }}>
            {lead && (
              <span className="stack" style={{ gap: 3 }}>
                <span className="lbl">Lead passenger</span>
                <strong>
                  {`${lead.lastName} / ${lead.firstName} ${TITLE[lead.title] ?? lead.title}`.toUpperCase()}
                </strong>
              </span>
            )}
            <span className="stack" style={{ gap: 3 }}>
              <span className="lbl">Airline reference (PNR)</span>
              <span className="mono big-ref" style={{ fontSize: 22 }}>
                {b.pnr}
              </span>
            </span>
            <span className="stack" style={{ gap: 3 }}>
              <span className="lbl">Class</span>
              <strong>{b.legs[0]?.cabin}</strong>
            </span>
          </div>
          {b.legs.map((l) => (
            <div key={l.sliceId} className="ticket-leg">
              <div className="route">
                {l.from} <Icon name="arrow-right-bold" size="0.62em" /> {l.to}
              </div>
              <LegRow leg={l} />
              <p className="muted small" style={{ marginTop: 8 }}>
                {l.cabin}
                {l.operatedBy ? ` · operated by ${l.operatedBy}` : ''} · {l.baggage.checked} checked bag
                {l.baggage.checked === 1 ? '' : 's'} included
              </p>
            </div>
          ))}
        </div>
        <div className="stub">
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">Parwaz reference</span>
            <span className="big-ref mono">{b.ref}</span>
          </span>
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">{b.payment.status === 'paid' ? 'Total paid' : 'Total'}</span>
            <span className="price num">{formatMoney(b.total)}</span>
            <span className="soft small">
              {PAYMENT_LABELS[b.payment.method]} · {b.payment.status === 'paid' ? 'paid' : 'waiting for payment'}
            </span>
          </span>
          <span className={pill} style={{ alignSelf: 'flex-start' }}>
            {b.status.replace('_', ' ')}
          </span>
          <div className="barcode" aria-hidden="true" />
        </div>
      </article>

      <section className="card stack">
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
        <h2>Travellers and extras</h2>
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
        <div className="row top" style={{ gap: '14px 36px' }}>
          {b.ticketNumbers.length > 0 && (
            <span className="stack" style={{ gap: 3 }}>
              <span className="lbl">E-ticket numbers</span>
              <span className="mono">{b.ticketNumbers.join(', ')}</span>
            </span>
          )}
          {(b.extras.seats.length > 0 || b.extras.bags > 0) && (
            <span className="stack" style={{ gap: 3 }}>
              <span className="lbl">Seats and bags · {formatMoney(b.extras.price)}</span>
              <span>
                {b.extras.seats.length > 0 && `Seats ${b.extras.seats.join(', ')}`}
                {b.extras.seats.length > 0 && b.extras.bags > 0 && ' · '}
                {b.extras.bags > 0 && `${b.extras.bags} extra bag${b.extras.bags > 1 ? 's' : ''}`}
              </span>
            </span>
          )}
          <span className="stack" style={{ gap: 3 }}>
            <span className="lbl">Contact on this booking</span>
            <span>
              {b.contact.email} · {b.contact.phone}
            </span>
          </span>
        </div>
      </section>

      <div className="row no-print">
        <Link className="btn sm" to="/">
          Book another flight
        </Link>
        <Link className="btn sm" to="/manage">
          Manage booking
        </Link>
      </div>
    </div>
  );
}
