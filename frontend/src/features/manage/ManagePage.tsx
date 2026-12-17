import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError } from '../../api/client';
import { lookupBooking } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { Icon } from '../../components/ui/Icon';
import type { Booking } from '../../types/api';
import { ticketStorageKey } from '../booking/helpers';
import { BookingSummary } from './BookingSummary';
import { CancelPanel } from './CancelPanel';
import { ChangePanel } from './ChangePanel';

const REF = /^[A-Z0-9]{5,8}$/;

/** Keep the latest copy for the e-ticket page, for this browser tab only. */
function remember(b: Booking) {
  try {
    sessionStorage.setItem(ticketStorageKey(b.ref), JSON.stringify(b));
  } catch {
    /* storage blocked: the e-ticket link then asks the customer to look the booking up again */
  }
}

/** Find a booking by reference (or airline PNR) and a passenger's last name, then change or cancel it. */
export function ManagePage() {
  const [params] = useSearchParams();
  const [ref, setRef] = useState(params.get('ref') ?? '');
  const [lastName, setLastName] = useState('');
  const [formError, setFormError] = useState('');
  const [found, setFound] = useState<{ booking: Booking; lastName: string } | null>(null);
  const [notice, setNotice] = useState('');

  const lookup = useMutation({
    mutationFn: (v: { ref: string; lastName: string }) => lookupBooking(v.ref, v.lastName),
    onSuccess: (booking, v) => {
      remember(booking);
      setNotice('');
      setFound({ booking, lastName: v.lastName });
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = ref.trim().toUpperCase();
    const n = lastName.trim();
    if (!REF.test(r)) return setFormError('Enter the booking reference from your e-ticket, for example PW2W54.');
    if (!n) return setFormError("Enter a passenger's last name.");
    setFormError('');
    lookup.mutate({ ref: r, lastName: n });
  };

  const update = (booking: Booking, message: string) => {
    remember(booking);
    setFound((f) => (f ? { ...f, booking } : f));
    setNotice(message);
  };

  if (found) {
    const b = found.booking;
    return (
      <>
        <div className="row spread end">
          <div className="stack" style={{ gap: 12 }}>
            <span className="lbl">Booking {b.ref}</span>
            <h1>Manage booking</h1>
          </div>
          <button type="button" className="backlink btn link" onClick={() => setFound(null)}>
            ← Find another booking
          </button>
        </div>
        {notice && (
          <p className="okbox" role="status">
            {notice}
          </p>
        )}
        <BookingSummary booking={b} />
        <div className="manage-actions">
          <ChangePanel booking={b} lastName={found.lastName} onChanged={update} />
          <CancelPanel booking={b} lastName={found.lastName} onCancelled={update} />
        </div>
      </>
    );
  }

  const notFound = lookup.error instanceof ApiError && lookup.error.status === 404;
  return (
    <>
      <div className="stack" style={{ gap: 12, marginTop: 20 }}>
        <h1>Manage booking</h1>
        <p className="soft" style={{ maxWidth: 560, fontSize: 19 }}>
          See your trip, change a flight date or cancel. You need the booking reference and a passenger&apos;s last
          name.
        </p>
      </div>
      <form className="glass pad stack" style={{ maxWidth: 720 }} onSubmit={submit} aria-label="Find your booking">
        <div className="grid">
          <label className="field">
            Booking reference
            <input
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="PW2W54"
              autoComplete="off"
              maxLength={8}
              style={{ textTransform: 'uppercase', fontFamily: 'var(--mono)', letterSpacing: '0.06em' }}
            />
          </label>
          <label className="field">
            Last name
            <input value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
          </label>
        </div>
        <p className="muted small">The Parwaz reference (PW…) or the airline reference (PNR) both work.</p>
        {formError && (
          <p className="alert" role="alert">
            {formError}
          </p>
        )}
        {notFound ? (
          <p className="alert" role="alert">
            We could not find a booking with that reference and last name. Check both and try again.
          </p>
        ) : (
          lookup.isError && <ErrorBox error={lookup.error} />
        )}
        <div className="row">
          <button className="btn primary" type="submit" disabled={lookup.isPending}>
            <Icon name="magnifying-glass" />
            {lookup.isPending ? 'Finding…' : 'Find booking'}
          </button>
        </div>
      </form>
    </>
  );
}
