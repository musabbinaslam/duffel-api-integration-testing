import type { Offer, PaymentMethod, PublicSettings } from '../../types/api';
import { PAYMENT_LABELS } from './helpers';

interface Props {
  offer: Offer;
  settings: PublicSettings | undefined;
  hasExtras: boolean;
  value: PaymentMethod | null;
  notice: string | null;
  onChange: (m: PaymentMethod) => void;
  onContinue: () => void;
  onBack: () => void;
}

const HINTS: Record<PaymentMethod, string> = {
  card: 'Visa or Mastercard. Tickets are issued straight away.',
  jazzcash: 'Pay from your JazzCash wallet. Tickets are issued straight away.',
  easypaisa: 'Pay from your Easypaisa account. Tickets are issued straight away.',
  bank: 'We hold your seats and issue tickets once your transfer arrives. Pay before the deadline shown, or the airline releases the seats.',
};

/** Why a method can't be chosen for this booking, or null when it can. */
function blocked(m: PaymentMethod, offer: Offer, hasExtras: boolean): string | null {
  if (m !== 'bank') return null;
  if (!offer.holdAllowed) return 'Not available: this fare must be paid now.';
  if (hasExtras) return 'Not available with seats or bags. Remove them to pay by bank transfer.';
  return null;
}

export function PaymentStep({ offer, settings, hasExtras, value, notice, onChange, onContinue, onBack }: Props) {
  const methods = (Object.keys(PAYMENT_LABELS) as PaymentMethod[]).filter((m) => settings?.paymentMethods[m]);
  const ok = value != null && methods.includes(value) && !blocked(value, offer, hasExtras);

  return (
    <div className="stack">
      <fieldset className="card stack">
        <legend className="legend">How would you like to pay?</legend>
        {notice && (
          <div className="alert" role="alert">
            {notice}
          </div>
        )}
        {!settings && <p className="muted">Loading payment options…</p>}
        {settings && methods.length === 0 && (
          <div className="alert" role="alert">
            Online booking is paused. Please call us to book.
          </div>
        )}
        {methods.map((m) => {
          const why = blocked(m, offer, hasExtras);
          return (
            <label key={m} className={`pay-option${value === m ? ' active' : ''}${why ? ' disabled' : ''}`}>
              <input
                type="radio"
                name="payment"
                value={m}
                checked={value === m}
                disabled={Boolean(why)}
                onChange={() => onChange(m)}
              />
              <div>
                <strong>{PAYMENT_LABELS[m]}</strong>
                <div className="muted">{why ?? HINTS[m]}</div>
              </div>
            </label>
          );
        })}
        {settings?.duffelMode === 'test' && (
          <p className="muted">Test mode: no money is taken, whichever method you choose.</p>
        )}
      </fieldset>
      <div className="row">
        <button className="btn" type="button" onClick={onBack}>
          Back
        </button>
        <button className="btn primary" type="button" disabled={!ok} onClick={onContinue}>
          Review booking
        </button>
      </div>
    </div>
  );
}
