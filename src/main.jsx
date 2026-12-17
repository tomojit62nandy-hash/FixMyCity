import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { ArrowRight, Bell, Building2, ClipboardList, LayoutGrid, LogOut, MapPin, Menu, Plus, ShieldCheck, Users, X } from 'lucide-react';
import { city, cityLabel, departments, roles } from '../shared/civic.js';
import { SessionProvider, useSession } from './session.jsx';
import { LocationProvider, useDeviceLocation } from './location.jsx';
import { useApi } from './api.js';
import { Brand, Empty, ErrorNotice, Loading } from './components.jsx';
import { Accounts, Community, Dashboard, Inbox, Reports } from './pages.jsx';
import { ReportDetail, ReportForm } from './report.jsx';
import { startMonitoring } from './monitoring.js';
import './style.css';

const demoLabels = { citizen: 'Citizen', admin: 'Administrator', department: 'Municipal staff' };
const demoIcons = { citizen: Users, admin: ShieldCheck, department: Building2 };

function AuthPage({ register = false }) {
  const { user, sessionState, signIn } = useSession();
  const { data } = useApi('/auth/demo');
  const [fields, setFields] = useState({ name: '', email: '', password: '' });
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const bind = (name) => ({ value: fields[name], onChange: (event) => setFields({ ...fields, [name]: event.target.value }) });

  async function submit(input, selected = 'form') {
    setPending(selected);
    setError('');
    try {
      await signIn(input, register);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending('');
    }
  }

  if (user) return <Navigate to="/" replace />;
  return <main className="auth-page">
    <div className="auth-content">
      <Link className="brand-link" to="/login"><Brand /></Link>
      <div className="auth-form-wrap">
        <p className="eyebrow">Civic reporting portal</p>
        <h1>{register ? 'Create your account' : 'Welcome back.'}</h1>
        <p>{register ? 'Join your neighborhood and start reporting local issues.' : 'Sign in to report local issues and follow their progress.'}</p>
        <form className="auth-form" onSubmit={(event) => { event.preventDefault(); submit(fields); }}>
          {register && <label>Full name<input autoComplete="name" required minLength={2} maxLength={80} {...bind('name')} /></label>}
          <label>Email address<input type="email" autoComplete="email" placeholder="you@example.com" required {...bind('email')} /></label>
          <label>Password<input type="password" autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'At least 8 characters' : 'Enter your password'}
            required minLength={register ? 8 : undefined} maxLength={72} {...bind('password')} /></label>
          <ErrorNotice>{error || (sessionState === 'error' && 'The server is temporarily unavailable.')}</ErrorNotice>
          <button className="button primary auth-submit" disabled={Boolean(pending) || sessionState === 'loading'}>
            {pending === 'form' ? 'Please wait…' : register ? 'Create account' : 'Sign in'}<ArrowRight size={17} />
          </button>
        </form>
        <p className="auth-switch">{register ? 'Already registered?' : 'New to Fix My City?'} <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create an account'}</Link></p>
        {!register && Boolean(data?.accounts.length) && <div className="demo-options">
          <p>Explore with a demo account</p>
          <div>{data.accounts.map((account) => {
            const Icon = demoIcons[account.role];
            return <button type="button" key={account.id} className="button demo-button" disabled={Boolean(pending)}
              onClick={() => submit({ email: account.email, password: 'CityDemo123!' }, account.id)}>
              <Icon size={17} />{pending === account.id ? 'Signing in…' : demoLabels[account.role]}
            </button>;
          })}</div>
        </div>}
      </div>
      <p className="auth-footer"><MapPin size={15} /> {city.name} civic project demo</p>
    </div>
    <aside className="auth-image" aria-label="Illustration of a tree-lined neighborhood street">
      <div><p><MapPin size={17} /> {cityLabel}</p><h2>Better city services start with a report.</h2></div>
    </aside>
  </main>;
}

function Guard({ roles: allowedRoles }) {
  const { user, sessionState } = useSession();
  if (sessionState === 'loading') return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

function Portal() {
  const { user } = useSession();
  return <LocationProvider key={user.id}><PortalLayout /></LocationProvider>;
}

function PortalLayout() {
  const { user, signOut, inboxVersion, connection } = useSession();
  const { position, status, requestLocation } = useDeviceLocation();
  const { data } = useApi(user.role === 'citizen' ? '/complaints/notifications' : null, inboxVersion);
  const unread = data?.notifications?.filter((item) => item.unread).length || 0;
  const [menu, setMenu] = useState(false);
  const [exitError, setExitError] = useState('');
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
  const pages = [
    ['/', 'Overview', LayoutGrid],
    ['/reports', user.role === 'citizen' ? 'My reports' : user.role === 'admin' ? 'All complaints' : 'Work queue', ClipboardList],
    ...(user.role === 'citizen' ? [['/reports/new', 'Report an issue', Plus], ['/community', 'Community', Users], ['/notifications', 'Notifications', Bell]] : []),
    ...(user.role === 'admin' ? [['/accounts', 'Manage users', Users]] : []),
  ];

  return <div className="portal">
    <button type="button" className="mobile-toggle icon-button" aria-label={menu ? 'Close navigation' : 'Open navigation'}
      aria-controls="portal-nav" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button>
    <aside className={'sidebar' + (menu ? ' sidebar-open' : '')} id="portal-nav">
      <Link to="/" className="brand-link" onClick={() => setMenu(false)}><Brand /></Link>
      <nav aria-label="Main navigation">
        <p>{user.role === 'citizen' ? 'Resident portal' : user.role === 'admin' ? 'Administration' : 'Municipal workspace'}</p>
        {pages.map(([path, name, Icon]) => <NavLink key={path} to={path} end={path === '/' || path === '/reports'} onClick={() => setMenu(false)}>
          <Icon size={19} strokeWidth={1.8} /><span>{name}</span>{path === '/notifications' && unread > 0 && <small>{unread}</small>}
        </NavLink>)}
      </nav>
      <div className="sidebar-profile">
        <div className="avatar" aria-hidden="true">{initials}</div><div><strong>{user.name}</strong><small>{roles[user.role]}</small></div>
        <button type="button" className="icon-button" aria-label="Sign out" title="Sign out"
          onClick={() => signOut().catch((error) => setExitError(error.message))}><LogOut size={18} /></button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="topbar-location">
          <MapPin size={16} aria-hidden="true" />
          {position
            ? <span aria-label="Current location">Live location · {position.latitude.toFixed(4)}, {position.longitude.toFixed(4)}</span>
            : <button type="button" disabled={status === 'locating'} onClick={requestLocation}>
              {status === 'locating' ? 'Finding your location…' : status === 'denied' ? 'Location blocked · try again' : 'Enable live location'}
            </button>}
        </div>
        <div>
          {departments[user.department] && <span className="hidden sm:inline">{departments[user.department]}</span>}
          <span className={'connection' + (connection ? ' online' : '')}><i />{connection ? 'Live updates' : 'Connecting'}</span>
          {user.role === 'citizen' && <Link className="icon-button bell-button" to="/notifications" aria-label={'Notifications' + (unread ? ', ' + unread + ' unread' : '')}>
            <Bell size={19} />{unread > 0 && <i />}</Link>}
        </div>
      </header>
      <main className="main-content" id="main-content">
        <ErrorNotice>{exitError}</ErrorNotice>
        <Outlet />
      </main>
    </div>
  </div>;
}

function App() {
  useEffect(() => { startMonitoring(); }, []);

  return <Routes>
    <Route path="/login" element={<AuthPage key="login" />} />
    <Route path="/register" element={<AuthPage key="register" register />} />
    <Route element={<Guard />}>
      <Route element={<Portal />}>
        <Route index element={<Dashboard />} />
        <Route path="reports" element={<Reports />} />
        <Route path="reports/:id" element={<ReportDetail />} />
        <Route element={<Guard roles={['citizen']} />}>
          <Route path="reports/new" element={<ReportForm />} />
          <Route path="community" element={<Community />} />
          <Route path="notifications" element={<Inbox />} />
        </Route>
        <Route element={<Guard roles={['admin']} />}><Route path="accounts" element={<Accounts />} /></Route>
        <Route path="*" element={<Empty title="Page not found" message="Return to the overview to continue."><Link className="button primary" to="/">Go to overview</Link></Empty>} />
      </Route>
    </Route>
  </Routes>;
}

createRoot(document.getElementById('root')).render(<StrictMode><BrowserRouter><SessionProvider><App /></SessionProvider></BrowserRouter></StrictMode>);
