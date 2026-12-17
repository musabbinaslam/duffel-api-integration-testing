import { formatDate } from '../../lib/dates';
import { formatDuration } from '../../lib/money';
import type { Leg } from '../../types/api';

const stopsLabel = (l: Leg) =>
  l.stops === 0 ? 'Direct' : `${l.stops} stop${l.stops > 1 ? 's' : ''} via ${l.via.join(', ')}`;

/** One flight leg as a timeline: date, departure, duration line with stops, arrival, flight number. */
export function LegRow({ leg: l }: { leg: Leg }) {
  return (
    <div className="leg">
      <span className="d lbl">{formatDate(l.date)}</span>
      <span>
        <span className="t num">{l.departTime}</span> <span className="code">{l.from}</span>
      </span>
      <span className="mid">
        <span className="muted">{formatDuration(l.durationMins)}</span>
        <i />
        <span className={l.stops ? 'wait' : 'good'}>{stopsLabel(l)}</span>
      </span>
      <span>
        <span className="t num">
          {l.arriveTime}
          {l.dayOffset > 0 && <sup className="muted"> +{l.dayOffset}</sup>}
        </span>{' '}
        <span className="code">{l.to}</span>
      </span>
      <span className="fno">{l.flightNumber}</span>
    </div>
  );
}
