import { useMutation, useQuery } from '@tanstack/react-query';
import { getPublicSettings, searchFlights } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { OfferCard } from './OfferCard';
import { SearchForm } from './SearchForm';
import { StatusCard } from './StatusCard';

export function HomePage() {
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings, staleTime: 5 * 60_000 });
  const search = useMutation({ mutationFn: searchFlights });
  const testMode = settings.data?.duffelMode === 'test';

  return (
    <div className="stack">
      <div>
        <h1>Book flights</h1>
        <p className="muted">Live fares from the airlines, with fixed prices and instant e-tickets.</p>
      </div>
      <StatusCard />
      <SearchForm busy={search.isPending} onSearch={(req) => search.mutate(req)} />
      {search.isError && <ErrorBox error={search.error} />}
      {search.data && (
        <section className="stack" aria-label="Results">
          <h2>
            {search.data.offers.length} flight{search.data.offers.length === 1 ? '' : 's'} found
          </h2>
          {search.data.offers.slice(0, 50).map((o) => (
            <OfferCard key={o.id} offer={o} testMode={testMode} />
          ))}
          {search.data.offers.length > 50 && <p className="muted">Showing the 50 cheapest.</p>}
        </section>
      )}
    </div>
  );
}
