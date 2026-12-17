import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { createBooking, getOffer, getPublicSettings, quoteBooking } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { formatMoney } from '../../lib/money';
import type { CreateBookingRequest, Offer, PassengerInput, PaymentMethod } from '../../types/api';
import { type BookingFailure, classifyBookingError } from './errors';
import { ExtrasStep } from './ExtrasStep';
import {
  type BagChoices,
  type SeatChoices,
  blankPassenger,
  chosenServices,
  newIdempotencyKey,
  sumMoney,
  ticketStorageKey,
  todayIso,
} from './helpers';
import { PassengerStep } from './PassengerStep';
import { PaymentStep } from './PaymentStep';
import { PriceSummary } from './PriceSummary';
import { ReviewStep } from './ReviewStep';
import { ageDay, type FieldErrors, hasErrors, normalisePhone, validateContact, validatePassenger } from './validation';

const STEPS = ['Travellers', 'Seats and bags', 'Payment', 'Review'];

export function BookingPage() {
  const { offerId = '' } = useParams();
  const offer = useQuery({
    queryKey: ['offer', offerId],
    queryFn: () => getOffer(offerId),
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (offer.isPending) return <div className="card muted">Checking this fare with the airline…</div>;
  if (offer.isError) {
    const e = offer.error;
    const gone =
      e instanceof ApiError && (e.code === 'OFFER_UNAVAILABLE' || e.code === 'NOT_FOUND' || e.status === 400);
    return gone ? <OfferGone /> : <ErrorBox error={e} />;
  }
  return <BookingFlow key={offer.data.id} offer={offer.data} />;
}

function OfferGone() {
  return (
    <div className="card stack" role="alert">
      <h1>This fare is no longer available</h1>
      <p className="muted">
        Fares are held for about 30 minutes, and airlines sell seats all the time. Search again to see today&apos;s
        prices.
      </p>
      <div className="row">
        <Link className="btn primary" to="/">
          Search again
        </Link>
      </div>
    </div>
  );
}

function BookingFlow({ offer }: { offer: Offer }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings, staleTime: 5 * 60_000 });
  const testMode = settings.data?.duffelMode === 'test';

  const [step, setStep] = useState(0);
  const [passengers, setPassengers] = useState<PassengerInput[]>(() =>
    offer.passengers.map((p) => blankPassenger(p.id)),
  );
  const [contact, setContact] = useState({ email: '', phone: '' });
  const [formErrors, setFormErrors] = useState<{ passengers: FieldErrors[]; contact: FieldErrors } | null>(null);
  const [seats, setSeats] = useState<SeatChoices>({});
  const [bags, setBags] = useState<BagChoices>({});
  const [payment, setPayment] = useState<PaymentMethod | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<BookingFailure | null>(null);
  const [priceWas, setPriceWas] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo?.({ top: 0 });
  }, [step]);

  const services = chosenServices(seats, bags);
  const cur = offer.price.currency;
  const seatsEst = sumMoney(
    cur,
    Object.values(seats).map((s) => s.price),
  );
  const bagsEst = sumMoney(
    cur,
    (offer.services ?? []).map((s) => ({ ...s.price, amount: s.price.amount * (bags[s.id] ?? 0) })),
  );

  // The server's price, asked for on the review step. It runs the same pricing code as the booking itself.
  const quote = useQuery({
    queryKey: ['quote', offer.id, services, payment],
    queryFn: () => quoteBooking({ offerId: offer.id, services, paymentMethod: payment! }),
    enabled: step === 3 && payment != null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // One Idempotency-Key per attempt: the same body retried keeps its key, a changed body gets a new one.
  const attempt = useRef<{ key: string; body: string } | null>(null);
  const book = useMutation({
    mutationFn: (body: CreateBookingRequest) => {
      const json = JSON.stringify(body);
      if (attempt.current?.body !== json) attempt.current = { key: newIdempotencyKey(), body: json };
      return createBooking(attempt.current.key, body);
    },
    onSuccess: ({ booking }) => {
      sessionStorage.setItem(ticketStorageKey(booking.ref), JSON.stringify(booking));
      navigate(`/booking/${booking.ref}`, { replace: true, state: { booking } });
    },
    onError: (e) => {
      const f = classifyBookingError(e);
      setFailure(f);
      if (f.kind === 'price_changed') {
        setPriceWas(quote.data ? formatMoney(quote.data.total) : null);
        void quote.refetch();
      } else if (f.kind === 'details_rejected') setStep(0);
      else if (f.kind === 'extras_gone') {
        setSeats({});
        setBags({});
        void queryClient.invalidateQueries({ queryKey: ['seats', offer.id] });
        setStep(1);
      } else if (f.kind === 'hold_not_available') {
        setPayment(null);
        setPaymentNotice(f.message);
        setFailure(null);
        setStep(2);
      }
    },
  });

  const goPassengersNext = () => {
    const day = ageDay(offer);
    const today = todayIso();
    const errs = {
      passengers: passengers.map((p, i) =>
        validatePassenger(p, offer.passengers[i] ?? { type: 'adult', age: null }, {
          ageDay: day,
          today,
          passportRequired: offer.passportRequired,
        }),
      ),
      contact: validateContact(contact),
    };
    setFormErrors(errs);
    if (errs.passengers.some(hasErrors) || hasErrors(errs.contact)) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setStep(1);
  };

  const confirm = () => {
    if (!payment || !quote.data) return;
    setFailure(null);
    setPriceWas(null);
    book.mutate({
      offerId: offer.id,
      passengers: passengers.map((p) => ({
        ...p,
        firstName: p.firstName.trim().replace(/\s+/g, ' '),
        lastName: p.lastName.trim().replace(/\s+/g, ' '),
        ...(offer.passportRequired && p.passport
          ? { passport: { ...p.passport, number: p.passport.number.trim().toUpperCase() } }
          : { passport: undefined }),
      })),
      contact: { email: contact.email.trim(), phone: normalisePhone(contact.phone) },
      services,
      paymentMethod: payment,
      expectedTotal: quote.data.total,
    });
  };

  // Failures that end this attempt for good: the customer starts again from search.
  if (failure?.kind === 'offer_gone') return <OfferGone />;
  if (failure?.kind === 'airline_error')
    return (
      <div className="card stack" role="alert">
        <h1>{offer.airline.name} did not confirm this booking</h1>
        <p>Nothing was booked and nothing was charged. Please choose another flight.</p>
        {testMode && offer.airline.code !== 'ZZ' && (
          <p className="muted">
            Test mode: only Duffel Airways (ZZ) flights can be booked. Other airlines refuse test bookings.
          </p>
        )}
        <div className="row">
          <Link className="btn primary" to="/">
            Choose another flight
          </Link>
        </div>
      </div>
    );
  if (failure?.kind === 'not_saved')
    return (
      <div className="card stack" role="alert">
        <h1>Please contact us before booking again</h1>
        <p>{failure.message}</p>
      </div>
    );

  const banner = (failure?.kind === 'price_changed' || failure?.kind === 'retry' || failure?.kind === 'other') && (
    <div className="alert" role="alert">
      {failure.kind === 'price_changed' && (
        <>
          <strong>The price changed while you were booking.</strong>{' '}
          {priceWas && failure.total
            ? `It was ${priceWas} and is now ${formatMoney(failure.total)}.`
            : 'Please check the new total.'}{' '}
          Confirm again to book at the new price.
        </>
      )}
      {(failure.kind === 'retry' || failure.kind === 'other') && (
        <>
          {failure.message}
          {failure.kind === 'other' && <span className="mono muted"> ({failure.code})</span>}
        </>
      )}
    </div>
  );

  const goEdit = (n: number) => {
    setFailure(null);
    setStep(n);
  };

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Book your flight</h1>
        <Link to="/" className="muted">
          ← Back to results
        </Link>
      </div>
      <ol className="steps" aria-label="Booking steps">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={i === step ? 'current' : i < step ? 'done' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            {i < step && !book.isPending ? (
              <button type="button" className="btn link" onClick={() => goEdit(i)}>
                {i + 1}. {s}
              </button>
            ) : (
              <span>
                {i + 1}. {s}
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="book-layout">
        <div className="stack">
          {failure?.kind === 'details_rejected' && step === 0 && (
            <div className="alert" role="alert">
              The airline did not accept these details: {failure.message} Please check them and try again.
            </div>
          )}
          {failure?.kind === 'extras_gone' && step === 1 && (
            <div className="alert" role="alert">
              Some seats or bags you chose were taken. Please choose again.
            </div>
          )}

          {step === 0 && (
            <PassengerStep
              offer={offer}
              passengers={passengers}
              contact={contact}
              errors={formErrors}
              onPassenger={(i, p) => setPassengers((all) => all.map((x, j) => (j === i ? p : x)))}
              onContact={setContact}
              onContinue={goPassengersNext}
            />
          )}
          {step === 1 && (
            <ExtrasStep
              offer={offer}
              passengers={passengers}
              seats={seats}
              bags={bags}
              onSeats={setSeats}
              onBags={setBags}
              onBack={() => setStep(0)}
              onContinue={() => setStep(2)}
            />
          )}
          {step === 2 && (
            <PaymentStep
              offer={offer}
              settings={settings.data}
              hasExtras={services.length > 0}
              value={payment}
              notice={paymentNotice}
              onChange={(m) => {
                setPayment(m);
                setPaymentNotice(null);
              }}
              onBack={() => setStep(1)}
              onContinue={() => {
                setFailure(null);
                setStep(3);
              }}
            />
          )}
          {step === 3 && payment && (
            <ReviewStep
              offer={offer}
              passengers={passengers}
              contact={contact}
              seats={seats}
              bags={bags}
              payment={payment}
              quote={{ data: quote.data, loading: quote.isFetching, error: quote.error }}
              submitting={book.isPending}
              banner={banner}
              onEdit={goEdit}
              onConfirm={confirm}
            />
          )}
        </div>
        <PriceSummary offer={offer} seats={seatsEst} bags={bagsEst} quote={step === 3 ? (quote.data ?? null) : null} />
      </div>
    </div>
  );
}
