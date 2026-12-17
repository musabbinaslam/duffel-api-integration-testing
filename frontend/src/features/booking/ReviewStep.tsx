import { useState } from 'react';
import { formatMoney } from '../../lib/money';
import type { Offer, PassengerInput, PaymentMethod, Quote } from '../../types/api';
import {
  type BagChoices,
  PAYMENT_LABELS,
  type SeatChoices,
  displayName,
  passengerLabels,
  segmentLabels,
} from './helpers';
import { normalisePhone } from './validation';

interface Props {
  offer: Offer;
  passengers: PassengerInput[];
  contact: { email: string; phone: string };
  seats: SeatChoices;
  bags: BagChoices;
  payment: PaymentMethod;
  quote: { data: Quote | undefined; loading: boolean; error: unknown };
  submitting: boolean;
  /** Shown above the button, e.g. a price change or a failed attempt. */
  banner: React.ReactNode;
  onEdit: (step: number) => void;
  onConfirm: () => void;
}

const TITLE: Record<string, string> = { mr: 'Mr', mrs: 'Mrs', ms: 'Ms', miss: 'Miss', dr: 'Dr' };

export function ReviewStep(p: Props) {
  const [checked, setChecked] = useState(false);
  const labels = passengerLabels(p.offer);
  const segs = segmentLabels(p.offer);
  const bagServices = (p.offer.services ?? []).filter((s) => (p.bags[s.id] ?? 0) > 0);
  const hold = p.payment === 'bank';
  const total = p.quote.data?.total;

  return (
    <div className="stack">
      <section className="card stack">
        <div className="row spread">
          <h2>Travellers</h2>
          <button type="button" className="btn link" onClick={() => p.onEdit(0)}>
            Edit
          </button>
        </div>
        <ul className="plain-list">
          {p.passengers.map((x) => (
            <li key={x.id}>
              <strong>
                {TITLE[x.title]} {x.firstName.trim()} {x.lastName.trim()}
              </strong>
              <span className="muted">
                {' '}
                · {labels[x.id]} · born {x.bornOn}
                {x.passport ? ` · passport ${x.passport.number.toUpperCase()}` : ''}
              </span>
            </li>
          ))}
        </ul>
        <div className="muted">
          Contact: {p.contact.email.trim()} · {normalisePhone(p.contact.phone)}
        </div>
      </section>

      <section className="card stack">
        <div className="row spread">
          <h2>Seats and bags</h2>
          <button type="button" className="btn link" onClick={() => p.onEdit(1)}>
            Edit
          </button>
        </div>
        {Object.keys(p.seats).length === 0 && bagServices.length === 0 && (
          <p className="muted">None. Seats are given at check-in.</p>
        )}
        <ul className="plain-list">
          {Object.entries(p.seats).map(([slot, s]) => {
            const [pid, seg] = slot.split(':');
            const who = p.passengers.find((x) => x.id === pid);
            return (
              <li key={slot}>
                Seat {s.designator} for {displayName(who, labels[pid ?? ''] ?? '')} on {segs[seg ?? ''] ?? 'flight'}{' '}
                <span className="muted">· {s.price.amount ? formatMoney(s.price) : 'Free'}</span>
              </li>
            );
          })}
          {bagServices.map((s) => (
            <li key={s.id}>
              {p.bags[s.id]} extra bag{(p.bags[s.id] ?? 0) > 1 ? 's' : ''}
              {s.meta.maximum_weight_kg ? ` (${s.meta.maximum_weight_kg} kg)` : ''} for{' '}
              {s.passengerIds
                .map((id) =>
                  displayName(
                    p.passengers.find((x) => x.id === id),
                    labels[id] ?? '',
                  ),
                )
                .join(', ')}{' '}
              <span className="muted">
                · {formatMoney({ ...s.price, amount: s.price.amount * (p.bags[s.id] ?? 0) })}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stack">
        <div className="row spread">
          <h2>Payment</h2>
          <button type="button" className="btn link" onClick={() => p.onEdit(2)}>
            Edit
          </button>
        </div>
        <p>{PAYMENT_LABELS[p.payment]}</p>
        <Conditions offer={p.offer} />
      </section>

      <section className="card stack" aria-labelledby="confirm-h">
        <h2 id="confirm-h">Confirm your booking</h2>
        {p.quote.loading && <p className="muted">Checking the price with the airline…</p>}
        {p.quote.error != null && !p.quote.loading && (
          <div className="alert" role="alert">
            We could not confirm the price with the airline:{' '}
            {p.quote.error instanceof Error ? p.quote.error.message : 'unknown error'}
          </div>
        )}
        {p.banner}
        <label className="row check">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          The names match each traveller&apos;s passport, and I accept the fare rules above.
        </label>
        <div className="row">
          <button
            type="button"
            className="btn primary big"
            disabled={!checked || !total || p.quote.loading || p.submitting}
            onClick={p.onConfirm}
          >
            {p.submitting
              ? 'Booking with the airline…'
              : total
                ? hold
                  ? `Hold seats · ${formatMoney(total)} by bank transfer`
                  : `Confirm and pay ${formatMoney(total)}`
                : 'Confirm'}
          </button>
        </div>
        {p.submitting && (
          <p className="muted" aria-live="polite">
            This can take up to a minute. Please don&apos;t close the page or press back.
          </p>
        )}
      </section>
    </div>
  );
}

function Conditions({ offer }: { offer: Offer }) {
  const line = (what: string, c: Offer['conditions']['change']) => {
    if (!c) return `${what}: ask us, the airline has not said.`;
    if (!c.allowed) return `${what}: not allowed.`;
    if (c.fee == null || !c.currency) return `${what}: allowed, the airline sets the fee.`;
    return `${what}: allowed${c.fee ? `, airline fee ${formatMoney({ amount: c.fee, currency: c.currency })}` : ', no airline fee'}.`;
  };
  return (
    <ul className="plain-list muted">
      <li>{line('Changes before departure', offer.conditions.change)}</li>
      <li>
        {line('Refund before departure', offer.conditions.refund)} If you cancel, we refund what the airline refunds.
      </li>
      {offer.airline.conditionsUrl && (
        <li>
          <a href={offer.airline.conditionsUrl} target="_blank" rel="noreferrer">
            {offer.airline.name} conditions of carriage
          </a>
        </li>
      )}
    </ul>
  );
}
