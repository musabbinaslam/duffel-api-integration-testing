import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router';
import { getPublicSettings } from '../../api/endpoints';

export function Shell() {
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings, staleTime: 5 * 60_000 });
  return (
    <div className="shell">
      {settings.data?.duffelMode === 'test' && (
        <div className="modestrip" role="status">
          Test mode: bookings are not real and no money is taken. Only Duffel Airways (ZZ) flights can be booked.
        </div>
      )}
      <header className="topbar">
        <NavLink to="/" className="brand">
          Parwaz<span>.</span>
        </NavLink>
        <nav className="nav" aria-label="Main">
          <NavLink to="/" end>
            Flights
          </NavLink>
          <NavLink to="/manage">Manage booking</NavLink>
          <NavLink to="/admin">Admin</NavLink>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
      <footer>Parwaz Travel · flights by Duffel</footer>
    </div>
  );
}
