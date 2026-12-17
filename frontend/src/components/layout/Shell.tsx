import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet } from 'react-router';
import { getPublicSettings } from '../../api/endpoints';
import { Icon } from '../ui/Icon';
import { Backdrop } from './Backdrop';

export function Shell() {
  const settings = useQuery({ queryKey: ['settings', 'public'], queryFn: getPublicSettings, staleTime: 5 * 60_000 });
  return (
    <div className="page">
      <Backdrop />
      {settings.data?.duffelMode === 'test' && (
        <div className="modestrip" role="status">
          Test mode: bookings are not real and no money is taken. Only Duffel Airways (ZZ) flights can be booked.
        </div>
      )}
      <header className="top">
        <div className="wrap">
          <NavLink to="/" className="logo">
            <span className="mark">
              <Icon name="airplane-tilt-fill" size={19} />
            </span>
            Parwaz
          </NavLink>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              <Icon name="airplane-tilt" />
              Flights
            </NavLink>
            <NavLink to="/manage">
              <Icon name="ticket" />
              Manage booking
            </NavLink>
            <NavLink to="/admin">
              <Icon name="gear-six" />
              Admin
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="wrap view">
        <Outlet />
      </main>
      <footer className="foot">
        <div className="wrap">
          <span>© {new Date().getFullYear()} Parwaz Travel · flights by Duffel</span>
          <span>Card · JazzCash · Easypaisa · bank transfer</span>
        </div>
      </footer>
    </div>
  );
}
