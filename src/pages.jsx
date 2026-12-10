import { useState } from 'react';
import { ArrowRight, Bell, Building2, CheckCircle2, ClipboardList, Clock3, MapPin, Plus, ThumbsUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { categories, city, departments, roles } from '../shared/civic.js';
import { api, useApi } from './api.js';
import { useSession } from './session.jsx';
import { CategoryIcon, Empty, ErrorNotice, Filters, formatDate, Loading, PageHeading, ReportTable, StatusBadge } from './components.jsx';

const initialFilters = { search: '', category: '', status: '' };
const pageNames = { citizen: 'My reports', admin: 'All complaints', department: 'Work queue' };
const newReport = <Link className="button primary" to="/reports/new"><Plus size={18} /> Report an issue</Link>;

function filterItems(items, { search, category, status }) {
  const term = search.trim().toLowerCase();
  return items.filter((item) => (!category || item.category === category) && (!status || item.status === status) &&
    [item.title, item.address, item.id].some((value) => value.toLowerCase().includes(term)));
}

export function Dashboard() {
  const { user, version } = useSession();
  const { data, error, loading, refresh } = useApi('/complaints', version);
  const items = data?.complaints || [];
  const resolved = items.filter((item) => item.status === 'resolved').length;
  const assigned = items.filter((item) => item.status === 'assigned' || item.status === 'in_progress').length;
  const tiles = [
    ['Total reports', items.length, ClipboardList, 'tile-green'],
    ['Open reports', items.length - resolved, Clock3, 'tile-gold'],
    ['With a department', assigned, Building2, 'tile-blue'],
    ['Resolved', resolved, CheckCircle2, 'tile-mint'],
  ];
  const citizen = user.role === 'citizen';
  const admin = user.role === 'admin';
  return <>
    <PageHeading label="Overview" title={citizen ? 'Welcome, ' + user.name.split(/\s+/)[0] + '.' : admin ? 'City operations' : 'Municipal dashboard'}
      description={citizen ? 'Track your reports and help keep ' + city.name + ' running.' : admin ? 'Monitor complaints, assignments, and citywide progress.' : 'Keep residents informed as you work through assigned complaints.'}
      action={citizen ? newReport : <Link className="button primary" to="/reports">Open {admin ? 'complaints' : 'work queue'} <ArrowRight size={18} /></Link>} />
    <ErrorNotice>{error}</ErrorNotice>
    {error && <button className="button secondary" onClick={refresh}>Retry</button>}
    {loading ? <Loading /> : data && <>
      <section aria-label="Report statistics" className="stats-grid">
        {tiles.map(([label, value, Icon, className]) => <article className="stat-card" key={label}>
          <span className={'stat-icon ' + className}><Icon size={20} /></span><span>{label}</span><strong>{value}</strong>
        </article>)}
      </section>
      <section className="panel recent-panel">
        <div className="panel-heading"><div><h2>Recent reports</h2><p>Latest submissions and their current status.</p></div>
          <Link to="/reports" className="text-link">View all <ArrowRight size={16} /></Link></div>
        <ReportTable items={items.slice(0, 5)} showDepartment={admin} />
      </section>
      {admin && <section className="panel analytics">
        <div className="panel-heading"><div><h2>Reports by category</h2><p>Open and resolved complaints across the city.</p></div></div>
        <div className="chart">{Object.entries(categories).map(([category, name]) => {
          const count = items.filter((item) => item.category === category).length;
          return <div key={category}><span>{name}</span><progress value={count} max={items.length || 1} aria-label={name} /><strong>{count}</strong></div>;
        })}</div>
      </section>}
    </>}
  </>;
}

export function Reports() {
  const { user, version } = useSession();
  const [filters, setFilters] = useState(initialFilters);
  const { data, error, loading, refresh } = useApi('/complaints', version);
  const items = filterItems(data?.complaints || [], filters);
  return <>
    <PageHeading label="Reports" title={pageNames[user.role]}
      description={user.role === 'citizen' ? 'See the status and history of the issues you’ve submitted.' : 'Search complaints by issue, location, or reference number.'}
      action={user.role === 'citizen' && newReport} />
    <section className="panel">
      <Filters filters={filters} setFilters={setFilters} />
      <ErrorNotice>{error}</ErrorNotice>
      {error && <button className="button secondary m-4" onClick={refresh}>Retry</button>}
      {loading ? <Loading /> : data && <ReportTable items={items} showDepartment={user.role === 'admin'} />}
    </section>
  </>;
}

export function Community() {
  const { version } = useSession();
  const { data, error, loading, refresh } = useApi('/complaints?scope=community', version);
  const [filters, setFilters] = useState(initialFilters);
  const items = filterItems(data?.complaints || [], filters);
  return <>
    <PageHeading label="Community" title="Community reports" description="See issues reported around the city and support open reports from your neighbors." />
    <section className="panel"><Filters filters={filters} setFilters={setFilters} /></section>
    <ErrorNotice>{error}</ErrorNotice>
    {error && <button className="button secondary" onClick={refresh}>Retry</button>}
    {loading ? <Loading /> : data && (items.length ? <div className="community-grid">
      {items.map((item) => <article className="panel community-card" key={item.id}>
        <div><CategoryIcon category={item.category} /><StatusBadge status={item.status} /></div>
        <Link to={'/reports/' + item.id} className="community-title">{item.title}</Link>
        <p><MapPin size={15} />{item.address}</p>
        <footer><span><ThumbsUp size={16} /> {item.votes} supporting</span><Link to={'/reports/' + item.id} className="text-link">View report <ArrowRight size={15} /></Link></footer>
      </article>)}
    </div> : <Empty />)}
  </>;
}

export function Inbox() {
  const { inboxVersion } = useSession();
  const { data, error, loading, refresh, replace } = useApi('/complaints/notifications', inboxVersion);
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState(false);
  const notifications = data?.notifications || [];
  const count = notifications.filter((item) => item.unread).length;
  async function markRead() {
    setFailure('');
    setPending(true);
    try {
      await api('/complaints/notifications/read', { method: 'POST', body: { through: notifications[0].at } });
      replace({ notifications: notifications.map((item) => ({ ...item, unread: false })) });
      window.dispatchEvent(new Event('fmc:inbox-read'));
    } catch (problem) {
      setFailure(problem.message);
    } finally {
      setPending(false);
    }
  }
  return <>
    <PageHeading label="Inbox" title="Notifications" description="Updates from administrators and municipal teams."
      action={count > 0 && <button className="button secondary" disabled={pending} onClick={markRead}>Mark all as read</button>} />
    <ErrorNotice>{error || failure}</ErrorNotice>
    {error && <button className="button secondary" onClick={refresh}>Retry</button>}
    {loading ? <Loading /> : data && <div className="panel inbox-list">
      {notifications.length ? notifications.map((item) => <Link to={'/reports/' + item.complaintId} key={item.id} className={'inbox-item' + (item.unread ? ' unread' : '')}>
        <span className="stat-icon tile-mint"><Bell size={18} /></span><div><strong>{item.text}</strong><span>{item.title}</span></div>
        <time dateTime={item.at}>{formatDate(item.at, true)}</time>
      </Link>) : <Empty title="You’re up to date" message="New complaint updates will appear here." />}
    </div>}
  </>;
}

function AccountRow({ user, onSaved }) {
  const [changes, setChanges] = useState({ role: user.role, department: user.department, active: user.active });
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = user.role === 'admin';
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      const result = await api('/auth/users/' + encodeURIComponent(user.id), { method: 'PATCH', body: changes });
      onSaved(result.user);
      setFeedback('Saved.');
    } catch (error) { setFeedback(error.message); }
    finally { setSaving(false); }
  }
  return <form className="account-row" onSubmit={submit}>
    <div><strong>{user.name}</strong><p>{user.email}</p></div>
    {locked ? <span>{roles[user.role]}</span> : <>
      <label>Role <select value={changes.role} onChange={(event) => setChanges({ ...changes, role: event.target.value })}>
        <option value="citizen">Citizen</option><option value="department">Department staff</option>
      </select></label>
      {changes.role === 'department' && <label>Department <select required value={changes.department} onChange={(event) => setChanges({ ...changes, department: event.target.value })}>
        <option value="">Choose</option>{Object.entries(departments).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>}
      <label className="checkbox"><input type="checkbox" checked={changes.active} onChange={(event) => setChanges({ ...changes, active: event.target.checked })} /> Active</label>
      <button className="button secondary" disabled={saving}>Save</button>
    </>}
    {feedback && <p role="status" className="account-feedback">{feedback}</p>}
  </form>;
}

export function Accounts() {
  const { data, error, loading, refresh, replace } = useApi('/auth/users');
  return <>
    <PageHeading label="Administration" title="Manage users" description="Activate accounts and assign municipal workers to departments." />
    <ErrorNotice>{error}</ErrorNotice>
    {error && <button className="button secondary" onClick={refresh}>Retry</button>}
    {loading ? <Loading /> : data && <div className="panel accounts">
      {data.users.map((user) => <AccountRow key={user.id} user={user} onSaved={(updated) => replace({ users: data.users.map((account) => account.id === updated.id ? updated : account) })} />)}
    </div>}
  </>;
}
