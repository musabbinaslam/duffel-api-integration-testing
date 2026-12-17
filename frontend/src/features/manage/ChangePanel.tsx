import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { confirmChange, quoteChange } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { LegRow } from '../../components/ui/LegRow';
import { formatMoney } from '../../lib/money';
import type { Booking, ChangeOption, Leg, Money } from '../../types/api';
import { todayIso } from '../booking/helpers';

interface Props {
  booking: Booking;
  lastName: string;
  onChanged: (b: Booking, message: string) => void;
}

/** What tells options on the same flight apart: the cabin, the fare and the bags. */
const legDetails = (l: Leg) =>
  [
    l.cabin,
    l.fareBrand,
    l.baggage.checked ? `${l.baggage.checked} checked bag${l.baggage.checked > 1 ? 's' : ''}` : 'No checked bag',
  ]
    .filter(Boolean)
    .join(' · ');

const toPay = (m: Money) => (m.amount > 0 ? formatMoney(m) : 'Nothing extra to pay');

/**
 * Change one flight to another date: pick the flight and date, see what the airline offers, then confirm one.
 * The price is what the airline charges for the change, fees included.
 */
export function ChangePanel({ booking: b, lastName, onChanged }: Props) {
  const [sliceId, setSliceId] = useState(b.legs[0]?.sliceId ?? '');
  const leg = b.legs.find((l) => l.sliceId === sliceId) ?? b.legs[0];
  const [date, setDate] = useState(leg?.date ?? '');
  const [options, setOptions] = useState<ChangeOption[] | null>(null);
  const [chosen, setChosen] = useState<ChangeOption | null>(null);
  const [newPrice, setNewPrice] = useState<Money | null>(null);

  const search = useMutation({
    mutationFn: () => quoteChange(b.ref, lastName, sliceId, date),
    onSuccess: (o) => {
      setOptions(o);
      setChosen(null);
      setNewPrice(null);
    },
  });
  const change = useMutation({
    mutationFn: (v: { option: ChangeOption; expected: Money }) =>
      confirmChange(b.ref, lastName, v.option.id, v.expected),
    onSuccess: (x, v) => {
      setOptions(null);
      setChosen(null);
      setNewPrice(null);
      onChanged(
        x,
        v.expected.amount > 0
          ? `Flight changed. ${formatMoney(v.expected)} was charged for the change.`
          : 'Flight changed. There was nothing extra to pay.',
      );
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) return;
      // The airline's price moved: show it and ask again before charging.
      const price = (e.details as { price?: Money } | undefined)?.price;
      if (e.code === 'PRICE_CHANGED' && price) setNewPrice(price);
      // The options are stale (another search happened, or they expired): search again.
      if (e.code === 'QUOTE_NEEDED') {
        setOptions(null);
        setChosen(null);
      }
    },
  });

  if (b.status !== 'ticketed' && b.status !== 'confirmed') return null;
  if (b.conditions.change && !b.conditions.change.allowed)
    return (
      <section className="glass pad stack" aria-label="Change a flight">
        <h3>Change a flight</h3>
        <p className="soft small">The airline does not allow changes on this fare.</p>
      </section>
    );

  const pickLeg = (id: string) => {
    setSliceId(id);
    setDate(b.legs.find((l) => l.sliceId === id)?.date ?? date);
    setOptions(null);
    setChosen(null);
  };
  const stale = change.error instanceof ApiError && change.error.code === 'QUOTE_NEEDED';
  const expected = newPrice ?? chosen?.price ?? null;

  return (
    <section className="glass pad stack" aria-label="Change a flight">
      <h3>Change a flight</h3>
      {b.legs.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Flight to change">
          {b.legs.map((l) => (
            <button
              key={l.sliceId}
              type="button"
              role="tab"
              aria-selected={l.sliceId === sliceId}
              className={`tab${l.sliceId === sliceId ? ' active' : ''}`}
              onClick={() => pickLeg(l.sliceId)}
            >
              {l.from} → {l.to}
            </button>
          ))}
        </div>
      )}
      <form
        className="stack"
        style={{ gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          search.mutate();
        }}
      >
        <label className="field">
          New date
          <input type="date" value={date} min={todayIso()} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <button type="submit" className="btn" disabled={search.isPending || !date}>
          {search.isPending ? 'Asking the airline…' : 'Find flights'}
        </button>
      </form>
      {stale && (
        <p className="alert wait" role="alert">
          Those flights are no longer on offer. Please search again.
        </p>
      )}
      {search.isError && <ErrorBox error={search.error} />}

      {options && options.length === 0 && (
        <p className="soft small" role="status">
          The airline has no flights to offer on that date. Try another day.
        </p>
      )}
      {options && options.length > 0 && (
        <div className="stack" style={{ gap: 8 }} role="radiogroup" aria-label="New flight">
          {options.map((o) => (
            <label key={o.id} className={`pay-option${chosen?.id === o.id ? ' active' : ''}`}>
              <input
                type="radio"
                name="change-option"
                checked={chosen?.id === o.id}
                onChange={() => {
                  setChosen(o);
                  setNewPrice(null);
                }}
              />
              <span className="stack grow" style={{ gap: 6 }}>
                {o.legs.map((l) => (
                  <span key={l.sliceId} className="stack" style={{ gap: 4 }}>
                    <LegRow leg={l} />
                    <span className="soft small">{legDetails(l)}</span>
                  </span>
                ))}
                <strong className="num">{toPay(o.price)}</strong>
                {o.penalty && o.penalty.amount > 0 && (
                  <span className="muted small">Includes an airline fee of {formatMoney(o.penalty)}</span>
                )}
              </span>
            </label>
          ))}
        </div>
      )}

      {chosen && expected && (
        <div className="stack" style={{ gap: 10 }}>
          {newPrice && (
            <p className="alert wait" role="alert">
              The airline&apos;s price for this change is now {toPay(newPrice)}. Confirm again to accept it.
            </p>
          )}
          {change.isError && !newPrice && !stale && <ErrorBox error={change.error} />}
          <button
            type="button"
            className="btn primary"
            disabled={change.isPending}
            onClick={() => change.mutate({ option: chosen, expected })}
          >
            {change.isPending
              ? 'Changing…'
              : expected.amount > 0
                ? `Change flight and pay ${formatMoney(expected)}`
                : 'Change flight'}
          </button>
          <p className="muted small">
            {b.testMode ? 'Test mode: no money is taken. ' : ''}Your other flights and seats stay as they are.
          </p>
        </div>
      )}
    </section>
  );
}
