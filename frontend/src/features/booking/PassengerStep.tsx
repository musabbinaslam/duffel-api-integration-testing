import type { Offer, PassengerInput, Title } from '../../types/api';
import { passengerLabels } from './helpers';
import type { FieldErrors } from './validation';

interface Props {
  offer: Offer;
  passengers: PassengerInput[];
  contact: { email: string; phone: string };
  errors: { passengers: FieldErrors[]; contact: FieldErrors } | null;
  onPassenger: (index: number, p: PassengerInput) => void;
  onContact: (c: { email: string; phone: string }) => void;
  onContinue: () => void;
}

const TITLES: { value: Title; label: string; gender?: 'm' | 'f' }[] = [
  { value: 'mr', label: 'Mr', gender: 'm' },
  { value: 'mrs', label: 'Mrs', gender: 'f' },
  { value: 'ms', label: 'Ms', gender: 'f' },
  { value: 'miss', label: 'Miss', gender: 'f' },
  { value: 'dr', label: 'Dr' },
];

function Err({ id, msg }: { id: string; msg: string | undefined }) {
  return msg ? (
    <span className="field-error" id={id}>
      {msg}
    </span>
  ) : null;
}

export function PassengerStep({ offer, passengers, contact, errors, onPassenger, onContact, onContinue }: Props) {
  const labels = passengerLabels(offer);
  const lastDay = offer.legs[offer.legs.length - 1]?.date;

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onContinue();
      }}
    >
      <p className="muted">
        Enter names exactly as they appear on each passport, in English letters. The airline checks them at the airport.
      </p>
      {passengers.map((p, i) => {
        const searched = offer.passengers.find((x) => x.id === p.id);
        const e = errors?.passengers[i] ?? {};
        const f = (k: string) => `p${i}-${k}`;
        const set = (patch: Partial<PassengerInput>) => onPassenger(i, { ...p, ...patch });
        const field = (k: string) => ({
          id: f(k),
          'aria-invalid': e[k] ? true : undefined,
          'aria-describedby': e[k] ? `${f(k)}-err` : undefined,
        });
        return (
          <fieldset className="card stack" key={p.id}>
            <legend className="legend">
              {labels[p.id]}
              {i === 0 && <span className="muted"> · lead passenger</span>}
            </legend>
            <div className="grid">
              <label className="field" htmlFor={f('title')}>
                Title
                <select
                  id={f('title')}
                  value={p.title}
                  onChange={(ev) => {
                    const t = TITLES.find((x) => x.value === ev.target.value)!;
                    set({ title: t.value, ...(t.gender ? { gender: t.gender } : {}) });
                  }}
                >
                  {TITLES.filter((t) => searched?.type !== 'child' || t.value !== 'mrs').map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field" htmlFor={f('firstName')}>
                First and middle names
                <input
                  {...field('firstName')}
                  autoComplete={i === 0 ? 'given-name' : 'off'}
                  value={p.firstName}
                  onChange={(ev) => set({ firstName: ev.target.value })}
                />
                <Err id={`${f('firstName')}-err`} msg={e.firstName} />
              </label>
              <label className="field" htmlFor={f('lastName')}>
                Last name
                <input
                  {...field('lastName')}
                  autoComplete={i === 0 ? 'family-name' : 'off'}
                  value={p.lastName}
                  onChange={(ev) => set({ lastName: ev.target.value })}
                />
                <Err id={`${f('lastName')}-err`} msg={e.lastName} />
              </label>
              <label className="field" htmlFor={f('gender')}>
                Gender
                <select
                  id={f('gender')}
                  value={p.gender}
                  onChange={(ev) => set({ gender: ev.target.value as 'm' | 'f' })}
                >
                  <option value="m">Male</option>
                  <option value="f">Female</option>
                </select>
              </label>
              <label className="field" htmlFor={f('bornOn')}>
                Date of birth
                <input
                  {...field('bornOn')}
                  type="date"
                  value={p.bornOn}
                  max={lastDay}
                  onChange={(ev) => set({ bornOn: ev.target.value })}
                />
                <Err id={`${f('bornOn')}-err`} msg={e.bornOn} />
              </label>
            </div>
            {offer.passportRequired && (
              <div className="grid">
                <label className="field" htmlFor={f('passportNumber')}>
                  Passport number
                  <input
                    {...field('passportNumber')}
                    value={p.passport?.number ?? ''}
                    onChange={(ev) =>
                      set({ passport: { country: '', expiresOn: '', ...p.passport, number: ev.target.value } })
                    }
                  />
                  <Err id={`${f('passportNumber')}-err`} msg={e.passportNumber} />
                </label>
                <label className="field" htmlFor={f('passportCountry')}>
                  Issuing country (2 letters)
                  <input
                    {...field('passportCountry')}
                    placeholder="PK"
                    maxLength={2}
                    value={p.passport?.country ?? ''}
                    onChange={(ev) =>
                      set({
                        passport: { number: '', expiresOn: '', ...p.passport, country: ev.target.value.toUpperCase() },
                      })
                    }
                  />
                  <Err id={`${f('passportCountry')}-err`} msg={e.passportCountry} />
                </label>
                <label className="field" htmlFor={f('passportExpiresOn')}>
                  Passport expiry
                  <input
                    {...field('passportExpiresOn')}
                    type="date"
                    value={p.passport?.expiresOn ?? ''}
                    onChange={(ev) =>
                      set({ passport: { number: '', country: '', ...p.passport, expiresOn: ev.target.value } })
                    }
                  />
                  <Err id={`${f('passportExpiresOn')}-err`} msg={e.passportExpiresOn} />
                </label>
              </div>
            )}
          </fieldset>
        );
      })}

      <fieldset className="card stack">
        <legend className="legend">Contact details</legend>
        <p className="muted">The airline uses these for schedule changes.</p>
        <div className="grid">
          <label className="field" htmlFor="contact-email">
            Email
            <input
              id="contact-email"
              type="email"
              autoComplete="email"
              value={contact.email}
              aria-invalid={errors?.contact.email ? true : undefined}
              onChange={(ev) => onContact({ ...contact, email: ev.target.value })}
            />
            <Err id="contact-email-err" msg={errors?.contact.email} />
          </label>
          <label className="field" htmlFor="contact-phone">
            Mobile number
            <input
              id="contact-phone"
              type="tel"
              autoComplete="tel"
              placeholder="0300 1234567 or +92 300 1234567"
              value={contact.phone}
              aria-invalid={errors?.contact.phone ? true : undefined}
              onChange={(ev) => onContact({ ...contact, phone: ev.target.value })}
            />
            <Err id="contact-phone-err" msg={errors?.contact.phone} />
          </label>
        </div>
      </fieldset>

      <div className="row">
        <button className="btn primary" type="submit">
          Continue to seats and bags
        </button>
      </div>
    </form>
  );
}
