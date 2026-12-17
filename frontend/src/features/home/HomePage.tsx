import { useMutation, useQuery } from '@tanstack/react-query';
import type { SearchResponse } from '../../types/api';
import { getPublicSettings, searchFlights } from '../../api/endpoints';
import { ErrorBox } from '../../components/ui/ErrorBox';
import { OfferCard } from './OfferCard';
import { SearchForm } from './SearchForm';
import { StatusCard } from './StatusCard';

// The last results, kept for this browser tab so "Back to results" from the booking page shows them again.
const LAST_SEARCH = 'parwaz:lastSearch';
function readLastSearch(): SearchResponse | undefined {
  try {
    const raw = sessionStorage.getItem(LAST_SEARCH);
    return raw ? (JSON.parse(raw) as SearchResponse) : undefined;
  } catch {
    return undefined;
  }
}

export function HomePage() {
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings, staleTime: 5 * 60_000 });
  const search = useMutation({
    mutationFn: searchFlights,
    onSuccess: (r) => {
      try {
        sessionStorage.setItem(LAST_SEARCH, JSON.stringify(r));
      } catch {
        /* storage full or blocked: results just won't come back */
      }
    },
  });
  const results = search.data ?? (search.isIdle ? readLastSearch() : undefined);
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
      {results && (
        <section className="stack" aria-label="Results">
          <h2>
            {results.offers.length} flight{results.offers.length === 1 ? '' : 's'} found
          </h2>
          {results.offers.slice(0, 50).map((o) => (
            <OfferCard key={o.id} offer={o} testMode={testMode} />
          ))}
          {results.offers.length > 50 && <p className="muted">Showing the 50 cheapest.</p>}
        </section>
      )}
    </div>
  );
}
