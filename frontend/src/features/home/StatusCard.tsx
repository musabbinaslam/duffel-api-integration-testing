import { useQuery } from '@tanstack/react-query';
import { getHealth } from '../../api/endpoints';
import { StatusPill } from '../../components/ui/StatusPill';

/** Shows whether the backend, Duffel and the database can be reached. */
export function StatusCard() {
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, refetchInterval: 60_000, retry: false });
  if (health.isPending) return <p className="lbl">Checking the system…</p>;
  if (health.isError)
    return (
      <div className="glass row status">
        <StatusPill tone="bad">Backend offline</StatusPill>
        <span className="muted small">Start it with npm run dev in the project folder.</span>
      </div>
    );
  const h = health.data;
  return (
    <div className="row status" aria-label="System status">
      <StatusPill tone="good">Backend</StatusPill>
      <StatusPill tone={h.duffel.reachable ? 'good' : 'bad'}>
        Duffel {h.duffel.mode}
        {h.duffel.reachable ? '' : ': not reachable'}
      </StatusPill>
      <StatusPill tone={h.store.ok ? 'good' : 'bad'}>Data: {h.store.kind}</StatusPill>
      {!h.duffel.reachable && h.duffel.error && <span className="muted small">{h.duffel.error}</span>}
    </div>
  );
}
