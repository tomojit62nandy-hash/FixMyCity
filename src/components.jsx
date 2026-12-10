import { ArrowDown, ArrowRight, CircleAlert, ClipboardList, Droplet, Lamp, MapPin, Mountain, Search, Trash2, Trees } from 'lucide-react';
import { Link } from 'react-router-dom';
import { categories, departments, priorities, statuses } from '../shared/civic.js';

export const categoryIcons = { roads: Mountain, sanitation: Trash2, electrical: Lamp, water: Droplet, parks: Trees };

export function Brand() {
  return <span className="brand"><span className="brand-icon"><MapPin size={21} strokeWidth={2.6} /></span>Fix My City<span className="brand-dot">.</span></span>;
}

export function ErrorNotice({ children }) {
  return children ? <div role="alert" className="notice error"><CircleAlert size={18} /> <span>{children}</span></div> : null;
}

export function Loading() {
  return <div role="status" className="loading"><span /> Loading…</div>;
}

export function Empty({ title = 'No reports found', message = 'Try changing your filters.', children }) {
  return <div className="empty"><span className="empty-icon"><ClipboardList size={25} /></span><h3>{title}</h3><p>{message}</p>{children}</div>;
}

export function PageHeading({ label, title, description, action }) {
  return <div className="page-heading">
    <div>{label && <p className="eyebrow">{label}</p>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
    {action}
  </div>;
}

export function StatusBadge({ status }) {
  return <span className={'badge status-' + status}><span />{statuses[status]}</span>;
}

export function CategoryIcon({ category }) {
  const Icon = categoryIcons[category] || ClipboardList;
  return <span className={'category-icon cat-' + category}><Icon size={18} strokeWidth={1.8} /></span>;
}

export function formatDate(value, time = false) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'short', ...(time ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }),
  }).format(new Date(value));
}

export function Filters({ filters, setFilters }) {
  return <div className="filters">
    <label className="search-field"><Search size={17} /><span className="sr-only">Search reports</span>
      <input placeholder="Search reports…" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
    </label>
    <label><span className="sr-only">Filter by category</span>
      <select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
        <option value="">All categories</option>{Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <label><span className="sr-only">Filter by status</span>
      <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
        <option value="">All statuses</option>{Object.entries(statuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  </div>;
}

export function ReportTable({ items, showDepartment = false }) {
  if (!items.length) return <Empty />;
  return <div className="table-scroll"><table className="reports-table">
    <thead><tr><th scope="col">Report</th><th scope="col">Status</th><th scope="col" className="table-priority">Priority</th>
      {showDepartment && <th scope="col" className="table-department">Department</th>}<th scope="col" className="table-date"><span className="inline-flex items-center gap-1">Submitted <ArrowDown size={12} /></span></th>
      <th scope="col"><span className="sr-only">Open</span></th>
    </tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td><Link className="report-name" to={'/reports/' + item.id}><CategoryIcon category={item.category} />
        <span><strong>{item.title}</strong><small>{item.address} · {item.id}</small></span></Link></td>
      <td><StatusBadge status={item.status} /></td>
      <td className="table-priority"><span className={'priority priority-' + item.priority}>{priorities[item.priority]}</span></td>
      {showDepartment && <td className="table-department">{departments[item.department] || 'Unassigned'}</td>}
      <td className="table-date"><time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></td>
      <td><Link aria-label={'Open ' + item.title} className="row-open" to={'/reports/' + item.id}><ArrowRight size={17} /></Link></td>
    </tr>)}</tbody>
  </table></div>;
}
