import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, Camera, Check, Crosshair, MapPin, Send, ThumbsUp } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { categories, departments, nextStatuses, priorities, statuses } from '../shared/civic.js';
import { api, useApi } from './api.js';
import { CategoryIcon, ErrorNotice, formatDate, Loading, PageHeading, StatusBadge } from './components.jsx';
import { useDeviceLocation } from './location.jsx';
import { useSession } from './session.jsx';

const initial = { title: '', category: '', description: '', address: '' };
const emptyCoordinates = { lat: '', lng: '' };
const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const Map = lazy(() => import('./map.jsx'));

function LocationMap(props) {
  return <Suspense fallback={<Loading />}><Map {...props} /></Suspense>;
}

function coordinates(lat, lng) {
  if (!lat.trim() || !lng.trim()) return null;
  const first = Number(lat);
  const second = Number(lng);
  return Number.isFinite(first) && Number.isFinite(second) && Math.abs(first) <= 90 && Math.abs(second) <= 180 ? [first, second] : null;
}

export function ReportForm() {
  const navigate = useNavigate();
  const [input, setInput] = useState(initial);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [duplicate, setDuplicate] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [manualCoordinates, setManualCoordinates] = useState(null);
  const { position, status, requestLocation } = useDeviceLocation();
  const liveCoordinates = position ? { lat: position.latitude.toFixed(6), lng: position.longitude.toFixed(6) } : emptyCoordinates;
  const fields = manualCoordinates ?? liveCoordinates;
  const point = manualCoordinates ? coordinates(fields.lat, fields.lng) : position && [position.latitude, position.longitude];
  const accuracy = manualCoordinates === null && Number.isFinite(position?.accuracy) ? Math.ceil(position.accuracy) : null;

  useEffect(() => {
    if (!photo) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function update(name, value) {
    setInput((prior) => ({ ...prior, [name]: value }));
    setDuplicate(null);
  }
  const field = (name) => ({ value: input[name], onChange: (event) => update(name, event.target.value) });

  function setReportCoordinates(next) {
    setManualCoordinates(next);
    setDuplicate(null);
  }

  function pin([latitude, longitude]) {
    setReportCoordinates({ lat: latitude.toFixed(6), lng: longitude.toFixed(6) });
  }

  function useCurrentPosition() {
    setReportCoordinates(null);
    if (status !== 'ready' && status !== 'locating') requestLocation();
  }

  const coordinateField = (name) => ({
    value: fields[name],
    onChange: (event) => setReportCoordinates({ ...fields, [name]: event.target.value }),
  });

  function selectPhoto(event) {
    const file = event.target.files[0];
    if (file && (!photoTypes.includes(file.type) || file.size > 4 * 1024 * 1024)) {
      setError('Choose a JPEG, PNG, or WebP image up to 4 MB.');
      event.target.value = '';
      setPhoto(null);
      return;
    }
    setError('');
    setPhoto(file || null);
  }

  async function submit(event, confirmed = false) {
    event?.preventDefault();
    setError('');
    if ((fields.lat || fields.lng) && !point) { setError('Enter a valid latitude and longitude, or clear both.'); return; }
    if (input.title.trim().length < 8 || input.description.trim().length < 15) {
      setError('Enter at least 8 characters for the title and 15 for the description.');
      return;
    }
    if ((!point || input.address.trim()) && input.address.trim().length < 3) {
      setError('Use a location pin or enter an address or landmark of at least 3 characters.');
      return;
    }
    setSaving(true);
    const form = new FormData();
    for (const name of ['title', 'category', 'description', 'address']) form.set(name, input[name].trim());
    if (point) { form.set('lat', point[0]); form.set('lng', point[1]); }
    if (photo) form.set('photo', photo);
    if (confirmed && duplicate) form.set('confirmDuplicate', duplicate.id);
    try {
      const { complaint } = await api('/complaints', { method: 'POST', body: form });
      navigate('/reports/' + complaint.id, { state: { submitted: true } });
    } catch (problem) {
      if (problem.data?.duplicate) setDuplicate(problem.data.duplicate);
      else setError(problem.message);
    } finally { setSaving(false); }
  }

  return <>
    <Link to="/reports" className="back"><ArrowLeft size={17} /> My reports</Link>
    <PageHeading label="New report" title="Report an issue" description="Share what happened and where so the right team can follow up." />
    <form className="report-form" onSubmit={submit}>
      <section className="panel form-panel">
        <div className="section-title"><h2>Issue details</h2><p>Provide a short title and describe what needs attention.</p></div>
        <label>Issue title <input required minLength={8} maxLength={100} placeholder="Pothole near the bus stop" {...field('title')} /></label>
        <label>Category <select required {...field('category')}><option value="">Choose a category</option>
          {Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Description <textarea required minLength={15} maxLength={2000} rows={4} placeholder="Describe what you saw and how to identify the issue." {...field('description')} /></label>
        <div className="section-title"><h2>Photo <small>Optional</small></h2><p>JPEG, PNG, or WebP, up to 4 MB. Visible to you and authorized staff.</p></div>
        <label className="upload-field"><Camera size={22} /><span>Choose a photo</span><input type="file" aria-label="Choose a photo" accept={photoTypes.join(',')} onChange={selectPhoto} /></label>
        {preview && <img className="photo-preview" alt="Selected photo preview" src={preview} />}
      </section>
      <section className="panel form-panel">
        <div className="section-title"><h2>Location</h2><p>{position && manualCoordinates === null
          ? 'The pin follows your device. Move it to report a different location.'
          : 'Use a location pin or enter an address or landmark.'}</p></div>
        <label>Address or landmark <input minLength={3} maxLength={180} placeholder={point ? 'Optional with a pin' : 'Enter a nearby landmark'} {...field('address')} /></label>
        <LocationMap point={point} onPick={pin} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="button secondary" disabled={status === 'locating' && manualCoordinates === null} onClick={useCurrentPosition}>
            <Crosshair size={17} /> {status === 'locating' && manualCoordinates === null ? 'Finding location…' : 'Use my location'}
          </button>
          {(fields.lat || fields.lng) && <button type="button" className="button secondary" onClick={() => setReportCoordinates(emptyCoordinates)}>Clear pin</button>}
        </div>
        {manualCoordinates === null && <ErrorNotice>{status === 'denied'
          ? 'Location access is blocked. Allow it in your browser or enter the location manually.'
          : status === 'unavailable' ? 'Your location could not be read. Pick a point on the map or enter the address.' : ''}</ErrorNotice>}
        {accuracy !== null && <p className="muted" role="status">Estimated location accuracy: ±{accuracy} m</p>}
        <div className="coordinates"><label>Latitude <input inputMode="decimal" placeholder="Optional" {...coordinateField('lat')} /></label>
          <label>Longitude <input inputMode="decimal" placeholder="Optional" {...coordinateField('lng')} /></label></div>
      </section>
      <div className="form-actions">
        <ErrorNotice>{error}</ErrorNotice>
        {duplicate && <div className="notice warning" role="status"><div><strong>A similar open report exists nearby</strong>
          <p><Link to={'/reports/' + duplicate.id}>{duplicate.title}</Link> · {duplicate.address}</p></div>
          <button type="button" className="button secondary" disabled={saving} onClick={() => submit(null, true)}>Submit a separate report</button></div>}
        <Link to="/reports" className="button secondary">Cancel</Link>
        <button className="button primary" disabled={saving || Boolean(duplicate)}><Send size={16} />{saving ? 'Submitting…' : 'Submit report'}</button>
      </div>
    </form>
  </>;
}

function WorkControls({ item, role, save, busy }) {
  const [department, setDepartment] = useState(item.department || '');
  const [priority, setPriority] = useState(item.priority);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const available = item.department ? nextStatuses[item.status] : [];
  const admin = role === 'admin';
  return <section className="panel form-panel">
    <div className="section-title"><h2>Manage complaint</h2></div>
    {admin && <>
      <form onSubmit={(event) => { event.preventDefault(); save({ department }); }}>
        <label>Assign department <select required value={department} disabled={item.status === 'resolved'} onChange={(event) => setDepartment(event.target.value)}>
          <option value="">Choose a department</option>{Object.entries(departments).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <button className="button secondary" disabled={busy || !department || department === item.department || item.status === 'resolved'}>Assign department</button>
      </form>
      <form onSubmit={(event) => { event.preventDefault(); save({ priority }); }}>
        <label>Priority <select value={priority} onChange={(event) => setPriority(event.target.value)}>
          {Object.entries(priorities).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <button className="button secondary" disabled={busy || priority === item.priority}>Save priority</button>
      </form>
    </>}
    {available.length ? <form onSubmit={(event) => { event.preventDefault(); save({ status, note }); }}>
      <label>Next status <select required value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">Select a status</option>{available.map((id) => <option key={id} value={id}>{statuses[id]}</option>)}
      </select></label>
      <label>Update note <textarea rows={2} maxLength={400} placeholder="Optional note for the resident" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <button className="button primary" disabled={busy || !status}>Update status</button>
    </form> : <p className="muted">Assign a department to begin status updates.</p>}
  </section>;
}

export function ReportDetail() {
  const { id } = useParams();
  return <ReportDetailContent key={id} id={id} />;
}

function ReportDetailContent({ id }) {
  const { state } = useLocation();
  const { version, user } = useSession();
  const route = '/complaints/' + encodeURIComponent(id);
  const { data, error, loading, replace, refresh } = useApi(route, version);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState(state?.submitted ? 'Report submitted.' : '');
  const item = data?.complaint;

  async function save(body) {
    setBusy(true);
    setFailure('');
    setMessage('');
    try {
      const result = await api(route, { method: 'PATCH', body: { ...body, revision: item.revision } });
      replace(result);
      setMessage('Complaint updated.');
    } catch (problem) {
      if (problem.status === 409) refresh();
      setFailure(problem.message);
    } finally { setBusy(false); }
  }

  async function vote() {
    setBusy(true);
    setFailure('');
    try {
      const { complaint } = await api(route + '/vote', { method: 'PUT', body: { voted: !item.voted } });
      replace({ complaint: { ...item, ...complaint } });
    } catch (problem) { setFailure(problem.message); }
    finally { setBusy(false); }
  }

  if (loading) return <Loading />;
  if (!item) return <><Link to="/reports" className="back"><ArrowLeft size={18} /> Reports</Link><ErrorNotice>{error}</ErrorNotice>
    <button className="button secondary" onClick={refresh}>Retry</button></>;
  const point = item.location ? [...item.location.coordinates].reverse() : null;
  const community = user.role === 'citizen' && !item.details;
  return <>
    <Link to={community ? '/community' : '/reports'} className="back"><ArrowLeft size={18} /> {community ? 'Community reports' : 'Reports'}</Link>
    <PageHeading label={item.id} title={item.title} description={categories[item.category]} action={<StatusBadge status={item.status} />} />
    <ErrorNotice>{failure}</ErrorNotice>
    {message && <div className="notice success" role="status"><Check size={18} />{message}</div>}
    <div className="detail-grid">
      <section className="panel form-panel">
        <div className="report-meta"><CategoryIcon category={item.category} />
          <div><strong><MapPin size={15} />{item.address}</strong><p>Submitted {formatDate(item.createdAt)}</p></div></div>
        <dl className="report-facts"><div><dt>Department</dt><dd>{departments[item.department] || 'Awaiting assignment'}</dd></div>
          <div><dt>Priority</dt><dd>{priorities[item.priority]}</dd></div><div><dt>Support</dt><dd>{item.votes}</dd></div></dl>
        {item.canVote && <button className="button secondary support-button" aria-pressed={item.voted} disabled={busy} onClick={vote}>
          <ThumbsUp size={16} />{item.voted ? 'Remove support' : 'Support this report'}</button>}
        {item.details && <>
          <div className="section-title"><h2>Description</h2><p className="report-description">{item.description}</p></div>
          {item.hasPhoto && <img className="report-photo" alt={'Photo attached to ' + item.title} src={'/api' + route + '/photo'} />}
          {point && <LocationMap point={point} />}
          {item.duplicateOf && <p>Related report <Link className="text-link" to={'/reports/' + item.duplicateOf}>{item.duplicateOf}</Link></p>}
        </>}
      </section>
      {item.details && item.history && <section className="panel form-panel">
        <div className="section-title"><h2>Status history</h2></div>
        <ol className="timeline">{[...item.history].reverse().map((entry, index) => <li key={entry.at + entry.kind + index}>
          <div><strong>{entry.text}</strong><time dateTime={entry.at}>{formatDate(entry.at, true)}</time></div>
          {entry.note && <p>{entry.note}</p>}
        </li>)}</ol>
      </section>}
      {item.details && user.role !== 'citizen' && <WorkControls key={item.id + '-' + item.revision} item={item} role={user.role} busy={busy} save={save} />}
    </div>
  </>;
}
