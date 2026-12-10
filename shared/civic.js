export const departments = {
  roads: 'Roads & Infrastructure',
  sanitation: 'Sanitation',
  electrical: 'Street Lighting',
  water: 'Water Supply',
  parks: 'Parks & Public Spaces',
};

export const categories = {
  roads: 'Road damage',
  sanitation: 'Waste & dumping',
  electrical: 'Street lighting',
  water: 'Water leakage',
  parks: 'Parks & public spaces',
};

export const statuses = {
  reported: 'Reported',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

export const priorities = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
export const roles = { citizen: 'Citizen', admin: 'Administrator', department: 'Department staff' };

export const city = {
  name: 'Kolkata',
  region: 'West Bengal',
  center: [22.5675, 88.37],
  landmarks: {
    howrahBridge: { name: 'Howrah Bridge', coordinates: [22.5851, 88.3469] },
    bbdBagh: { name: 'B.B.D. Bagh', coordinates: [22.5721, 88.3486] },
    esplanade: { name: 'Esplanade', coordinates: [22.564955, 88.346346] },
    maidan: { name: 'Maidan', coordinates: [22.5529, 88.3414] },
    victoriaMemorial: { name: 'Victoria Memorial', coordinates: [22.543529, 88.345144] },
    parkStreet: { name: 'Park Street', coordinates: [22.5544, 88.3515] },
    sealdah: { name: 'Sealdah', coordinates: [22.566235, 88.368611] },
  },
};

export const cityLabel = city.name + ', ' + city.region;

export const nextStatuses = {
  reported: [],
  assigned: ['in_progress'],
  in_progress: ['resolved'],
  resolved: ['in_progress'],
};
