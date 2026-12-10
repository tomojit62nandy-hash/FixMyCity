import bcrypt from 'bcryptjs';
import { city } from '../shared/civic.js';

export const demoAccounts = [
  { _id: 'demo-citizen', name: 'Ananya Rao', email: 'citizen@fixmycity.demo', role: 'citizen' },
  { _id: 'demo-neighbor', name: 'Kabir Shah', email: 'neighbor@fixmycity.demo', role: 'citizen' },
  { _id: 'demo-admin', name: 'Meera Iyer', email: 'admin@fixmycity.demo', role: 'admin' },
  { _id: 'demo-roads', name: 'Ravi Kumar', email: 'roads@fixmycity.demo', role: 'department', department: 'roads' },
];

const sampleComplaints = [
  ['FMC-1048', 'Pothole near the bus stop', 'roads', 'esplanade', 'Madhapur', 'in_progress', 'high', 1, 'demo-citizen', 'The left lane near the bus shelter has a deep pothole. Drivers are swerving into the next lane during rush hour.'],
  ['FMC-1042', 'Streetlights out on Lane 3', 'electrical', 'parkStreet', 'Jubilee Hills', 'assigned', 'normal', 2, 'demo-citizen', 'Several lamps on the walking route have been out for three nights. The lane is particularly dark after the evening commute.'],
  ['FMC-1036', 'Overflowing bins near the park', 'sanitation', 'maidan', 'Kondapur', 'resolved', 'normal', 6, 'demo-citizen', 'The public bins near the park entrance were full and rubbish had spilled across the footpath.'],
  ['FMC-1051', 'Water flowing onto the main road', 'water', 'sealdah', 'Begumpet', 'reported', 'normal', 1, 'demo-neighbor', 'Water is continually flowing out of a pipe beside the pavement and pooling at the junction.'],
  ['FMC-1039', 'Damaged railing near the junction', 'roads', 'bbdBagh', 'Ameerpet', 'assigned', 'low', 5, 'demo-neighbor', 'The pedestrian railing by the crossing is bent into the sidewalk.'],
  ['FMC-1032', 'Broken bench beside the playground', 'parks', 'victoriaMemorial', 'Banjara Hills', 'resolved', 'low', 8, 'demo-neighbor', 'A wooden seat at the playground entrance had a broken plank.'],
];

export async function seedDatabase(db, demoMode) {
  const now = new Date();
  if (!demoMode) {
    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
      const existing = await db.users.findOne({ email });
      if (!existing) {
        const { randomUUID } = await import('node:crypto');
        const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
        await db.users.insertOne({
          _id: randomUUID(), name: 'City Administrator', email, passwordHash,
          role: 'admin', department: '', active: true, createdAt: now,
        });
      }
    }
    return;
  }
  if (!await db.users.findOne({ _id: 'demo-admin' })) {
    const passwordHash = await bcrypt.hash('CityDemo123!', 12);
    await db.users.bulkWrite(demoAccounts.map(({ _id, ...account }) => ({
      updateOne: {
        filter: { _id },
        update: { $setOnInsert: { department: '', ...account, passwordHash, active: true, createdAt: now } },
        upsert: true,
      },
    })));
  }

  await db.complaints.bulkWrite(sampleComplaints.flatMap((sample) => {
    const [_id, title, category, landmark, formerAddress, status, priority, age, citizenId, description] = sample;
    const { name: address, coordinates: [lat, lng] } = city.landmarks[landmark];
    const place = { address, addressKey: address.toLowerCase(), location: { type: 'Point', coordinates: [lng, lat] } };
    const createdAt = new Date(now.getTime() - age * 86400000);
    const history = [{ kind: 'reported', at: createdAt, text: 'Complaint submitted', notify: false }];
    if (status !== 'reported') {
      history.push({ kind: 'assigned', at: new Date(createdAt.getTime() + 3600000), text: 'Assigned to a department', notify: false });
    }
    if (['in_progress', 'resolved'].includes(status)) {
      history.push({ kind: 'in_progress', at: new Date(createdAt.getTime() + 7200000), text: 'Work started', notify: false });
    }
    if (status === 'resolved') {
      history.push({ kind: 'resolved', at: new Date(createdAt.getTime() + 10800000), text: 'Complaint marked resolved', notify: true });
    }
    return [{
      updateOne: {
        filter: { _id },
        update: {
          $setOnInsert: {
            ...place, title, category, status, priority, citizenId, description, history, createdAt,
            updatedAt: history.at(-1).at,
            department: status === 'reported' ? '' : category, voters: status === 'resolved' ? [] : ['demo-neighbor'].filter((id) => id !== citizenId),
            revision: 0,
          },
        },
        upsert: true,
      },
    }, {
      updateOne: {
        // Relocate only the original sample record. Keep its status, history, and votes.
        filter: { _id, citizenId, address: formerAddress },
        update: { $set: place },
      },
    }];
  }));
}
