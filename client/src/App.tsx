import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from '@client/components/Navbar';
import { LiveBoardPage } from '@client/pages/LiveBoardPage';
import { CountriesPage } from '@client/pages/CountriesPage';
import { TeamPortalPage } from '@client/pages/TeamPortalPage';
import { RegisterPage } from '@client/pages/RegisterPage';
import { SeatingPlanPage } from '@client/pages/SeatingPlanPage';
import { BankerPage } from '@client/pages/BankerPage';
import { AdminPage } from '@client/pages/AdminPage';

function AppShell() {
  const location = useLocation();
  const isKiosk =
    location.pathname === '/seating-plan' &&
    new URLSearchParams(location.search).get('kiosk') === '1';

  return (
    <div className="min-h-dvh">
      {!isKiosk && <Navbar />}
      <Routes>
        <Route path="/" element={<LiveBoardPage />} />
        <Route path="/countries" element={<CountriesPage />} />
        <Route path="/team/:teamId" element={<TeamPortalPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/seating-plan" element={<SeatingPlanPage />} />
        <Route path="/banker" element={<BankerPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
