import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { categories, departments, nextStatuses, priorities, statuses } from '../shared/civic.js';

const upload = multer({ limits: { fileSize: 4 * 1024 * 1024, fields: 8, files: 1, fieldSize: 3000 } });
const omitPhoto = { projection: { photo: 0 } };

function canAccessDetails(complaint, user) {
  return complaint.citizenId === user._id || user.role === 'admin' ||
    (user.role === 'department' && Boolean(user.department) && complaint.department === user.department);
}

function complaintView(complaint, user, details = false) {
  const { _id: id, title, address, category, department, priority, status, createdAt, updatedAt, voters = [] } = complaint;
  const canVote = user.role === 'citizen' && complaint.citizenId !== user._id && status !== 'resolved';
  const view = { id, title, address, category, department, priority, status, createdAt, updatedAt, canVote, votes: voters.length, voted: voters.includes(user._id) };
  if (details && canAccessDetails(complaint, user)) {
    const { description, location, history, revision, hasPhoto, duplicateOf } = complaint;
    return { ...view, details: true, description, location, history, revision, hasPhoto, duplicateOf };
  }
  return view;
}

function photoType(bytes) {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export function createComplaintsRouter({ complaints, users, requireUser, allowRoles, integrations, onChanged, onNotificationsChanged }) {
  const router = Router();
  router.use(requireUser);

  router.get('/', async (req, res) => {
    let query = {};
    if (req.query.scope !== 'community') {
      if (req.user.role === 'citizen') query = { citizenId: req.user._id };
      if (req.user.role === 'department') query = { department: req.user.department || '__none__' };
    }
    const items = await complaints.find(query, omitPhoto).sort({ createdAt: -1, _id: 1 }).toArray();
    res.json({ complaints: items.map((item) => complaintView(item, req.user)) });
  });

  router.get('/notifications', async (req, res) => {
    const items = await complaints.find(
      { citizenId: req.user._id, 'history.notify': true },
      { projection: { title: 1, history: 1 } },
    ).toArray();
    const seenAt = req.user.notificationsSeenAt || new Date(0);
    const notifications = items.flatMap((item) => item.history
      .filter((entry) => entry.notify)
      .map((entry, index) => ({
        id: item._id + '-' + index, complaintId: item._id, title: item.title,
        text: entry.text, at: entry.at, unread: entry.at > seenAt,
      })))
      .sort((first, second) => second.at - first.at)
      .slice(0, 50);
    res.json({ notifications });
  });

  router.post('/notifications/read', async (req, res) => {
    const seenAt = new Date(req.body?.through);
    if (Number.isNaN(seenAt.getTime()) || seenAt > new Date()) {
      return res.status(400).json({ message: 'A valid notification date is required.' });
    }
    await users.updateOne({ _id: req.user._id }, { $max: { notificationsSeenAt: seenAt } });
    onNotificationsChanged(req.user._id);
    res.status(204).end();
  });

  router.post('/', allowRoles('citizen'), upload.single('photo'), async (req, res) => {
    const { title = '', address = '', description = '', category, lat, lng, confirmDuplicate } = req.body || {};
    if (typeof title !== 'string' || title.trim().length < 8 || title.length > 100 ||
        typeof description !== 'string' || description.trim().length < 15 || description.length > 2000 ||
        typeof address !== 'string' || address.length > 180 ||
        !Object.hasOwn(categories, category)) {
      return res.status(400).json({ message: 'Provide a title (8–100 characters), description (15–2,000), category and location.' });
    }
    let location;
    if (lat !== undefined || lng !== undefined) {
      const latitude = Number(lat);
      const longitude = Number(lng);
      if (typeof lat !== 'string' || !lat.trim() || typeof lng !== 'string' || !lng.trim() ||
          !Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
        return res.status(400).json({ message: 'The map coordinates are invalid.' });
      }
      location = { type: 'Point', coordinates: [longitude, latitude] };
    }
    const landmark = address.trim();
    if ((!location || landmark) && landmark.length < 3) {
      return res.status(400).json({ message: 'Use a location pin or enter an address or landmark of at least 3 characters.' });
    }
    let type;
    if (req.file) {
      type = photoType(req.file.buffer);
      if (!type) return res.status(400).json({ message: 'Upload a JPEG, PNG, or WebP image.' });
    }
    const openCategory = { category, status: { $ne: 'resolved' } };
    const duplicate = location
      ? await complaints.findOne({
        ...openCategory,
        location: { $near: { $geometry: location, $maxDistance: 200 } },
      }, omitPhoto)
      : await complaints.findOne({ ...openCategory, addressKey: landmark.toLowerCase() }, omitPhoto);
    if (duplicate && confirmDuplicate !== duplicate._id) {
      return res.status(409).json({ message: 'A similar open report already exists nearby.', duplicate: complaintView(duplicate, req.user) });
    }
    const now = new Date();
    const id = 'FMC-' + randomBytes(5).toString('hex').toUpperCase();
    const photo = req.file && await integrations.savePhoto(id, req.file.buffer, type);
    const complaint = {
      _id: id,
      title: title.trim(), description: description.trim(), address: landmark || 'Pinned location',
      ...(landmark && { addressKey: landmark.toLowerCase() }), category, citizenId: req.user._id,
      status: 'reported', priority: 'normal', department: '', hasPhoto: Boolean(photo),
      revision: 0, voters: [], createdAt: now, updatedAt: now,
      history: [{ kind: 'reported', at: now, text: 'Complaint submitted', notify: false }],
      ...(location && { location }), ...(photo && { photo }), ...(duplicate && { duplicateOf: duplicate._id }),
    };
    try {
      await complaints.insertOne(complaint);
    } catch (error) {
      await integrations.discardPhoto(photo).catch(() => console.error('Photo cleanup failed.'));
      throw error;
    }
    onChanged(complaint._id);
    res.status(201).json({ complaint: complaintView(complaint, req.user, true) });
  });

  router.get('/:id', async (req, res) => {
    const complaint = await complaints.findOne({ _id: req.params.id }, omitPhoto);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    res.json({ complaint: complaintView(complaint, req.user, true) });
  });

  router.get('/:id/photo', async (req, res) => {
    const complaint = await complaints.findOne({ _id: req.params.id });
    if (!complaint?.photo || !canAccessDetails(complaint, req.user)) {
      return res.status(404).json({ message: 'Photo not found.' });
    }
    const bytes = await integrations.readPhoto(complaint.photo);
    if (!bytes) return res.status(503).json({ message: 'The photo is temporarily unavailable.' });
    res.type(complaint.photo.type).send(bytes);
  });

  router.put('/:id/vote', allowRoles('citizen'), async (req, res) => {
    const { voted } = req.body || {};
    if (typeof voted !== 'boolean') return res.status(400).json({ message: 'Choose whether to support this complaint.' });
    const update = voted ? { $addToSet: { voters: req.user._id } } : { $pull: { voters: req.user._id } };
    const complaint = await complaints.findOneAndUpdate(
      { _id: req.params.id, citizenId: { $ne: req.user._id }, status: { $ne: 'resolved' } },
      update,
      { ...omitPhoto, returnDocument: 'after' },
    );
    if (!complaint) return res.status(409).json({ message: 'You can support open complaints submitted by another citizen.' });
    onChanged(complaint._id);
    res.json({ complaint: complaintView(complaint, req.user) });
  });

  router.patch('/:id', allowRoles('admin', 'department'), async (req, res) => {
    const complaint = await complaints.findOne({ _id: req.params.id }, omitPhoto);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    if (!canAccessDetails(complaint, req.user)) return res.status(403).json({ message: 'This complaint is assigned to another department.' });
    const { revision, department, priority, status, note = '' } = req.body || {};
    if (revision !== complaint.revision) return res.status(409).json({ message: 'The complaint changed. Refresh and try again.' });
    if (typeof note !== 'string' || note.length > 400) return res.status(400).json({ message: 'Notes can be up to 400 characters.' });
    const changes = {};
    const events = [];
    const now = new Date();
    const event = (kind, text) => events.push({ kind, text, at: now, notify: true });

    if (department !== undefined || priority !== undefined) {
      if (req.user.role !== 'admin') return res.status(403).json({ message: 'Only an administrator can assign a department or change priority.' });
      if (department !== undefined && department !== complaint.department) {
        if (!Object.hasOwn(departments, department) || complaint.status === 'resolved' || status !== undefined) {
          return res.status(400).json({ message: 'Choose a department for an open complaint and save assignment separately from status.' });
        }
        changes.department = department;
        changes.status = 'assigned';
        event('assigned', 'Assigned to ' + departments[department]);
      }
      if (priority !== undefined && priority !== complaint.priority) {
        if (!Object.hasOwn(priorities, priority)) return res.status(400).json({ message: 'Choose a valid priority.' });
        changes.priority = priority;
        event('priority', 'Priority set to ' + priorities[priority]);
      }
    }
    if (status !== undefined && status !== complaint.status) {
      if (!complaint.department || !nextStatuses[complaint.status].includes(status)) {
        return res.status(400).json({ message: 'This status change is unavailable.' });
      }
      changes.status = status;
      event(status, 'Status updated to ' + statuses[status]);
    }
    if (!events.length) return res.status(400).json({ message: 'Select a change before saving.' });
    if (note.trim()) events.at(-1).note = note.trim();
    const updated = await complaints.findOneAndUpdate(
      { _id: complaint._id, revision },
      { $set: { ...changes, updatedAt: now }, $inc: { revision: 1 }, $push: { history: { $each: events } } },
      { ...omitPhoto, returnDocument: 'after' },
    );
    if (!updated) return res.status(409).json({ message: 'The complaint changed. Refresh and try again.' });
    onChanged(updated._id, updated.citizenId);
    res.json({ complaint: complaintView(updated, req.user, true) });
  });

  return router;
}
