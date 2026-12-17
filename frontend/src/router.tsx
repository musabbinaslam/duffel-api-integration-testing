import { createBrowserRouter } from 'react-router';
import { Shell } from './components/layout/Shell';
import { AdminPage } from './features/admin/AdminPage';
import { BookingPage } from './features/booking/BookingPage';
import { TicketPage } from './features/booking/TicketPage';
import { HomePage } from './features/home/HomePage';
import { ManagePage } from './features/manage/ManagePage';
import { NotFoundPage } from './features/NotFoundPage';

export const routes = [
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'book/:offerId', element: <BookingPage /> },
      { path: 'booking/:ref', element: <TicketPage /> },
      { path: 'manage', element: <ManagePage /> },
      { path: 'admin/*', element: <AdminPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
