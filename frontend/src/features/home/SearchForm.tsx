import { useState } from 'react';
import { isoDaysFromNow } from '../../lib/dates';
import type { SearchRequest } from '../../types/api';

interface Props {
  busy: boolean;
  onSearch: (req: SearchRequest) => void;
}

export function SearchForm({ busy, onSearch }: Props) {
  const [from, setFrom] = useState('LHE');
  const [to, setTo] = useState('DXB');
  const [depart, setDepart] = useState(isoDaysFromNow(30));
  const [ret, setRet] = useState(isoDaysFromNow(37));
  const [returnTrip, setReturnTrip] = useState(true);
  const [adults, setAdults] = useState(1);
  const [cabin, setCabin] = useState<SearchRequest['cabin']>('economy');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const slices = [{ from: from.toUpperCase(), to: to.toUpperCase(), date: depart }];
    if (returnTrip) slices.push({ from: to.toUpperCase(), to: from.toUpperCase(), date: ret });
    onSearch({ slices, adults, childAges: [], cabin });
  };

  return (
    <form className="card stack" onSubmit={submit} aria-label="Search flights">
      <div className="row">
        <label className="row muted">
          <input type="checkbox" checked={returnTrip} onChange={(e) => setReturnTrip(e.target.checked)} /> Return trip
        </label>
      </div>
      <div className="grid">
        <label className="field">
          From
          <input value={from} onChange={(e) => setFrom(e.target.value)} maxLength={3} required pattern="[A-Za-z]{3}" />
        </label>
        <label className="field">
          To
          <input value={to} onChange={(e) => setTo(e.target.value)} maxLength={3} required pattern="[A-Za-z]{3}" />
        </label>
        <label className="field">
          Depart
          <input
            type="date"
            value={depart}
            min={isoDaysFromNow(1)}
            onChange={(e) => setDepart(e.target.value)}
            required
          />
        </label>
        {returnTrip && (
          <label className="field">
            Return
            <input type="date" value={ret} min={depart} onChange={(e) => setRet(e.target.value)} required />
          </label>
        )}
        <label className="field">
          Adults
          <select value={adults} onChange={(e) => setAdults(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Cabin
          <select value={cabin} onChange={(e) => setCabin(e.target.value as SearchRequest['cabin'])}>
            <option value="economy">Economy</option>
            <option value="premium_economy">Premium economy</option>
            <option value="business">Business</option>
            <option value="first">First</option>
          </select>
        </label>
      </div>
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? 'Searching…' : 'Search flights'}
        </button>
        <span className="muted">Use 3-letter airport codes, e.g. LHE, KHI, ISB, DXB, JED.</span>
      </div>
    </form>
  );
}
