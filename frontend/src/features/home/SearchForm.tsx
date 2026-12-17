import { useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { isoDaysFromNow } from '../../lib/dates';
import type { SearchRequest } from '../../types/api';

interface Props {
  busy: boolean;
  onSearch: (req: SearchRequest) => void;
}

const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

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
  const chooseDepart = (d: string) => {
    setDepart(d);
    if (ret < d) setRet(addDays(d, 7));
  };
  const trip = (r: boolean) => {
    setReturnTrip(r);
    if (r && ret < depart) setRet(addDays(depart, 7));
  };

  return (
    <form className="glass stack searchbox" onSubmit={submit} aria-label="Search flights">
      <div className="row between">
        <div className="seg" role="group" aria-label="Trip type">
          <button type="button" aria-pressed={returnTrip} onClick={() => trip(true)}>
            Return
          </button>
          <button type="button" aria-pressed={!returnTrip} onClick={() => trip(false)}>
            One way
          </button>
        </div>
        <div className="row minis">
          <label className="mini">
            <span className="sr-only">Adults</span>
            <select value={adults} onChange={(e) => setAdults(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <option key={n} value={n}>
                  {n} adult{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="mini">
            <span className="sr-only">Cabin</span>
            <select value={cabin} onChange={(e) => setCabin(e.target.value as SearchRequest['cabin'])}>
              <option value="economy">Economy</option>
              <option value="premium_economy">Premium economy</option>
              <option value="business">Business</option>
              <option value="first">First</option>
            </select>
          </label>
        </div>
      </div>

      <div className="fsearch">
        <div className="pair route">
          <label className="scell">
            <span className="lbl">
              <Icon name="airplane-takeoff" size={15} />
              From
            </span>
            <input
              className="code"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              maxLength={3}
              required
              pattern="[A-Za-z]{3}"
              autoComplete="off"
              placeholder="LHE"
            />
          </label>
          <button
            type="button"
            className="swap"
            aria-label="Swap from and to"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
          >
            <Icon name="arrows-left-right-bold" />
          </button>
          <label className="scell">
            <span className="lbl">
              <Icon name="airplane-landing" size={15} />
              To
            </span>
            <input
              className="code"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              maxLength={3}
              required
              pattern="[A-Za-z]{3}"
              autoComplete="off"
              placeholder="DXB"
            />
          </label>
        </div>

        <div className="pair dates">
          <label className="scell">
            <span className="lbl">
              <Icon name="calendar-blank" size={15} />
              Depart
            </span>
            <input
              type="date"
              value={depart}
              min={isoDaysFromNow(1)}
              onChange={(e) => chooseDepart(e.target.value)}
              required
            />
          </label>
          {returnTrip ? (
            <label className="scell">
              <span className="lbl">
                <Icon name="calendar-check" size={15} />
                Return
              </span>
              <input type="date" value={ret} min={depart} onChange={(e) => setRet(e.target.value)} required />
            </label>
          ) : (
            <button type="button" className="scell addret" onClick={() => trip(true)}>
              <span className="lbl">
                <Icon name="calendar-check" size={15} />
                Return
              </span>
              <strong>+ Add return</strong>
            </button>
          )}
        </div>

        <button className="btn primary" type="submit" disabled={busy}>
          <Icon name="magnifying-glass" size={20} />
          {busy ? 'Searching…' : 'Search flights'}
        </button>
      </div>
      <p className="lbl">Airport codes, e.g. LHE · KHI · ISB · DXB · JED</p>
    </form>
  );
}
