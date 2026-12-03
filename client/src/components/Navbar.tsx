import { NavLink } from 'react-router-dom';
import {
  Flag,
  Globe2,
  Landmark,
  LayoutDashboard,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useSocketConnected } from '@client/lib/socket';

const NAV_ITEMS = [
  { to: '/', label: 'Live Board', icon: LayoutDashboard, end: true },
  { to: '/countries', label: 'All Countries', icon: Globe2, end: false },
  { to: '/register', label: 'Register Team', icon: Flag, end: false },
  { to: '/seating-plan', label: 'Seating Plan', icon: Users, end: false },
  { to: '/banker', label: 'Banker', icon: Landmark, end: false },
  { to: '/admin', label: 'Admin', icon: ShieldCheck, end: false },
];

export function Navbar() {
  const connected = useSocketConnected();

  return (
    <nav
      aria-label="Primary"
      className="no-print sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 text-slate-100 backdrop-blur"
    >
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                  isActive
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white',
                ].join(' ')
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>

        <div
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300"
          title={connected ? 'Live updates connected' : 'Reconnecting to server'}
        >
          {connected ? (
            <>
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              <span>Live</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              <span>Offline</span>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
