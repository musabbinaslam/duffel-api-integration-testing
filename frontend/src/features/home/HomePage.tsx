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
    <>
      <div className="stack" style={{ gap: 12, marginTop: 20 }}>
        <h1>Where to next?</h1>
        <p className="soft" style={{ maxWidth: 560, fontSize: 19 }}>
          Live fares from the airlines, with fixed prices and instant e-tickets.
        </p>
      </div>
      <SearchForm busy={search.isPending} onSearch={(req) => search.mutate(req)} />
      <StatusCard />
      {search.isError && <ErrorBox error={search.error} />}
      {results && (
        <section className="stack results" aria-label="Results" style={{ marginTop: 12 }}>
          <div className="row between end">
            <h2>
              {results.offers.length} flight{results.offers.length === 1 ? '' : 's'} found
            </h2>
            <span className="lbl">
              {results.offers.length > 50 ? 'Showing the 50 cheapest · ' : ''}Prices include taxes
            </span>
          </div>
          <div className="results-list" key={results.offers[0]?.id ?? 'none'}>
            {results.offers.slice(0, 50).map((o) => (
              <OfferCard key={o.id} offer={o} testMode={testMode} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
