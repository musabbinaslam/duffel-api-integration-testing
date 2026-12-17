import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import { confirmCancel, quoteCancel } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { formatMoney } from '../../lib/money';
import type { Booking } from '../../types/api';

const time = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

interface Props {
  booking: Booking;
  lastName: string;
  onCancelled: (b: Booking, message: string) => void;
}

/** Cancel in two steps: ask the airline what it refunds, then confirm. Nothing is cancelled until the second step. */
export function CancelPanel({ booking: b, lastName, onCancelled }: Props) {
  const [quoted, setQuoted] = useState<Booking['cancellation']>(null);
  const [sure, setSure] = useState(false);

  const quote = useMutation({
    mutationFn: () => quoteCancel(b.ref, lastName),
    onSuccess: (x) => {
      setQuoted(x.cancellation);
      setSure(false);
    },
  });
  const cancel = useMutation({
    mutationFn: () => confirmCancel(b.ref, lastName),
    onSuccess: (x) => {
      setQuoted(null);
      const refund = x.cancellation?.refund;
      onCancelled(
        x,
        refund && refund.amount > 0
          ? `Booking cancelled. We will refund ${formatMoney(refund)}.`
          : 'Booking cancelled. There is no refund on this booking.',
      );
    },
    onError: (e) => {
      // An old or missing quote: forget it, so the customer asks again.
      if (e instanceof ApiError && (e.code === 'QUOTE_EXPIRED' || e.code === 'QUOTE_NEEDED')) setQuoted(null);
    },
  });

  if (b.status === 'cancelled') return null;
  const held = b.status === 'on_hold';
  const expired = cancel.error instanceof ApiError && cancel.error.code === 'QUOTE_EXPIRED';

  return (
    <section className="glass pad stack" aria-label="Cancel booking">
      <h3>Cancel booking</h3>
      {!quoted ? (
        <>
          <p className="soft small">
            {held
              ? 'This booking is not paid yet, so cancelling releases the seats and nothing is refunded.'
              : 'First we ask the airline what it will refund. Nothing is cancelled until you confirm.'}
          </p>
          {expired && (
            <p className="alert wait" role="alert">
              The refund offer expired. Please ask for it again.
            </p>
          )}
          {quote.isError && <ErrorBox error={quote.error} />}
          <button type="button" className="btn" disabled={quote.isPending} onClick={() => quote.mutate()}>
            {quote.isPending ? 'Asking the airline…' : 'See refund amount'}
          </button>
        </>
      ) : (
        <>
          <div className="cell">
            <span className="lbl">You get back</span>
            <span className="price num">{formatMoney(quoted.refund)}</span>
            {quoted.expiresAt && <span className="muted small">Offer valid until {time(quoted.expiresAt)}</span>}
          </div>
          {quoted.refund.amount === 0 && !held && (
            <p className="alert wait">
              The airline refunds nothing on this fare. If you cancel, the money paid is not returned.
            </p>
          )}
          <label className="check">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />I understand this
            cancels the whole booking for every traveller and cannot be undone.
          </label>
          {cancel.isError && !expired && <ErrorBox error={cancel.error} />}
          <div className="row">
            <button
              type="button"
              className="btn danger"
              disabled={!sure || cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {cancel.isPending ? 'Cancelling…' : 'Cancel booking'}
            </button>
            <button type="button" className="btn link" disabled={cancel.isPending} onClick={() => setQuoted(null)}>
              Keep my booking
            </button>
          </div>
        </>
      )}
    </section>
  );
}
