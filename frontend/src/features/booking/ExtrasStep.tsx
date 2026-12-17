import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getSeatMaps } from '../../api/endpoints';
import { formatMoney } from '../../lib/money';
import type { Offer, PassengerInput, SeatElement, SeatMap } from '../../types/api';
import { type BagChoices, type SeatChoices, displayName, passengerLabels, seatSlot, segmentLabels } from './helpers';

interface Props {
  offer: Offer;
  passengers: PassengerInput[];
  seats: SeatChoices;
  bags: BagChoices;
  onSeats: (s: SeatChoices) => void;
  onBags: (b: BagChoices) => void;
  onContinue: () => void;
  onBack: () => void;
}

const priceText = (m: { amount: number; currency: string }) => (m.amount === 0 ? 'Free' : formatMoney(m));

export function ExtrasStep({ offer, passengers, seats, bags, onSeats, onBags, onContinue, onBack }: Props) {
  const labels = passengerLabels(offer);
  const names = Object.fromEntries(passengers.map((p) => [p.id, displayName(p, labels[p.id] ?? '')]));
  const segments = segmentLabels(offer);
  const bagServices = (offer.services ?? []).filter((s) => s.type === 'baggage');

  return (
    <div className="stack">
      <section className="card stack" aria-labelledby="seats-h">
        <h2 id="seats-h">Seats</h2>
        <SeatSection offer={offer} names={names} segments={segments} seats={seats} onSeats={onSeats} />
      </section>

      <section className="card stack" aria-labelledby="bags-h">
        <h2 id="bags-h">Bags</h2>
        <p className="muted">
          Included in the fare:{' '}
          {offer.legs
            .map(
              (l) =>
                `${l.from} → ${l.to}: ${l.baggage.checked} checked, ${l.baggage.carryOn} cabin bag${l.baggage.carryOn === 1 ? '' : 's'}`,
            )
            .join(' · ')}
        </p>
        {bagServices.length === 0 ? (
          <p className="muted">The airline does not sell extra bags online for this flight.</p>
        ) : (
          <ul className="plain-list">
            {bagServices.map((s) => {
              const qty = bags[s.id] ?? 0;
              const who = s.passengerIds.map((id) => names[id] ?? id).join(', ');
              const where = s.segmentIds.map((id) => segments[id] ?? '').filter(Boolean);
              const kind = s.meta.type === 'carry_on' ? 'Cabin bag' : 'Extra checked bag';
              const kg = s.meta.maximum_weight_kg ? ` up to ${s.meta.maximum_weight_kg} kg` : '';
              const label = `${kind}${kg} for ${who}`;
              return (
                <li key={s.id} className="extra-row">
                  <div>
                    <strong>{label}</strong>
                    <div className="muted">
                      {where.length ? `${where.join(', ')} · ` : ''}
                      {formatMoney(s.price)} each
                    </div>
                  </div>
                  {s.maxQuantity <= 1 ? (
                    <label className="row">
                      <input
                        type="checkbox"
                        checked={qty > 0}
                        aria-label={`Add ${label}`}
                        onChange={(e) => onBags({ ...bags, [s.id]: e.target.checked ? 1 : 0 })}
                      />
                      Add
                    </label>
                  ) : (
                    <div className="stepper" role="group" aria-label={label}>
                      <button
                        type="button"
                        className="btn"
                        aria-label="One fewer"
                        disabled={qty === 0}
                        onClick={() => onBags({ ...bags, [s.id]: qty - 1 })}
                      >
                        −
                      </button>
                      <span aria-live="polite">{qty}</span>
                      <button
                        type="button"
                        className="btn"
                        aria-label="One more"
                        disabled={qty >= s.maxQuantity}
                        onClick={() => onBags({ ...bags, [s.id]: qty + 1 })}
                      >
                        +
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="row">
        <button className="btn" type="button" onClick={onBack}>
          Back
        </button>
        <button className="btn primary" type="button" onClick={onContinue}>
          Continue to payment
        </button>
      </div>
    </div>
  );
}

function SeatSection({
  offer,
  names,
  segments,
  seats,
  onSeats,
}: {
  offer: Offer;
  names: Record<string, string>;
  segments: Record<string, string>;
  seats: SeatChoices;
  onSeats: (s: SeatChoices) => void;
}) {
  const maps = useQuery({
    queryKey: ['seats', offer.id],
    queryFn: () => getSeatMaps(offer.id),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const [segIdx, setSegIdx] = useState(0);
  const [paxId, setPaxId] = useState(offer.passengers[0]?.id ?? '');

  if (maps.isPending) return <p className="muted">Loading the seat map…</p>;
  // A failed request is not the same as an airline without seat maps: say so and let the customer try again.
  if (maps.isError)
    return (
      <div className="stack" role="alert">
        <p className="muted">
          We could not load the seat map just now. You can try again, or carry on without a seat: the airline gives one
          free at check-in.
        </p>
        <div>
          <button type="button" className="btn" onClick={() => void maps.refetch()} disabled={maps.isFetching}>
            {maps.isFetching ? 'Loading…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  const list = (maps.data ?? []).filter((m) => m.cabins.length);
  if (list.length === 0)
    return (
      <p className="muted">
        The airline does not offer seat selection online for this flight. Seats are given free at check-in.
      </p>
    );

  const map = list[Math.min(segIdx, list.length - 1)]!;
  return (
    <div className="stack">
      <p className="muted">Optional. Without a seat, the airline gives one free at check-in.</p>
      {list.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Flights">
          {list.map((m, i) => (
            <button
              key={m.segmentId}
              type="button"
              role="tab"
              aria-selected={m === map}
              className={`tab${m === map ? ' active' : ''}`}
              onClick={() => setSegIdx(i)}
            >
              {segments[m.segmentId] ?? `Flight ${i + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className="row" role="radiogroup" aria-label="Choosing a seat for">
        {offer.passengers.map((p) => {
          const s = seats[seatSlot(p.id, map.segmentId)];
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={paxId === p.id}
              className={`chip${paxId === p.id ? ' active' : ''}`}
              onClick={() => setPaxId(p.id)}
            >
              {names[p.id]}
              <span className="muted"> · {s ? `${s.designator}, ${priceText(s.price)}` : 'no seat'}</span>
            </button>
          );
        })}
      </div>
      <SeatGrid map={map} paxId={paxId} names={names} seats={seats} onSeats={onSeats} />
      <div className="row muted legend-row" aria-hidden>
        <span className="seat-key free" /> Free <span className="seat-key paid" /> Paid
        <span className="seat-key taken" /> Not available <span className="seat-key mine" /> Chosen
      </div>
    </div>
  );
}

function SeatGrid({
  map,
  paxId,
  names,
  seats,
  onSeats,
}: {
  map: SeatMap;
  paxId: string;
  names: Record<string, string>;
  seats: SeatChoices;
  onSeats: (s: SeatChoices) => void;
}) {
  // Who has which seat on this flight: designator -> passenger id.
  const holder = new Map<string, string>();
  for (const [slot, s] of Object.entries(seats)) {
    const [pid, seg] = slot.split(':');
    if (seg === map.segmentId && pid) holder.set(s.designator, pid);
  }
  const initials = (pid: string) =>
    (names[pid] ?? '?')
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

  const pick = (el: SeatElement) => {
    const slot = seatSlot(paxId, map.segmentId);
    if (seats[slot]?.designator === el.designator) {
      const { [slot]: _drop, ...rest } = seats;
      onSeats(rest);
      return;
    }
    const opt = el.options.find((o) => o.passengerId === paxId);
    if (!opt || !el.designator) return;
    onSeats({ ...seats, [slot]: { serviceId: opt.serviceId, designator: el.designator, price: opt.price } });
  };

  return (
    <div className="seatmap" aria-label="Seat map">
      {map.cabins.map((cabin, ci) => (
        <div key={ci} className="cabin">
          {cabin.rows.map((row, ri) => (
            <div key={ri} className="seat-row">
              {row.map((section, si) => (
                <div key={si} className="seat-section">
                  {section.map((el, ei) => {
                    if (el.type === 'exit_row')
                      return (
                        <span key={ei} className="seat-cell exit">
                          Exit
                        </span>
                      );
                    if (el.type !== 'seat' || !el.designator) return <span key={ei} className="seat-cell" />;
                    const who = holder.get(el.designator);
                    const opt = el.options.find((o) => o.passengerId === paxId);
                    const mine = who === paxId;
                    const usable = mine || (!who && Boolean(opt));
                    const label = `Seat ${el.designator}${
                      who ? `, chosen for ${names[who]}` : opt ? `, ${priceText(opt.price)}` : ', not available'
                    }`;
                    return (
                      <button
                        key={ei}
                        type="button"
                        className={`seat-cell seat${who ? ' mine' : opt ? (opt.price.amount ? ' paid' : ' free') : ' taken'}`}
                        disabled={!usable}
                        aria-pressed={mine}
                        aria-label={label}
                        title={[label, ...el.disclosures].join('. ')}
                        onClick={() => pick(el)}
                      >
                        {who ? initials(who) : el.designator}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
