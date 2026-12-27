// Snow Tracker — verified resort + sensor metadata.
// Resort list: 2026-27 Mountain Collective destinations (mountaincollective.com + Aspen Snowmass
// 2026-27 partner page), Western US only. Coordinates: OpenStreetMap upper-mountain lift terminals,
// elevation from USGS 3DEP (EPQS). SNOTEL metadata from USDA NRCS AWDB station list.
// Drive times: OSRM routing from Idaho Falls, ID (approximate, no traffic).
export const HOME = { name: 'Idaho Falls, ID', lat: 43.4917, lon: -112.0339 };
export const DRIVEABLE_MAX_HOURS = 4.5;

export const RESORTS = [
  {
    id: 'grand-targhee', name: 'Grand Targhee', state: 'WY', area: 'Teton Range',
    lat: 43.78709, lon: -110.93442, pointNote: 'Top of Dreamcatcher lift, near Freds Mountain summit',
    elevationFt: 9841, summitFt: 9875, driveHours: 2.0, driveMiles: 85, tz: 'America/Denver',
    snotel: { triplet: '1082:WY:SNTL', name: 'Grand Targhee', elevationFt: 9260, lat: 43.77933, lon: -110.92783, distanceKm: 1.0 },
  },
  {
    id: 'jackson-hole', name: 'Jackson Hole', state: 'WY', area: 'Teton Village',
    lat: 43.59718, lon: -110.87037, pointNote: 'Top of the Aerial Tram on Rendezvous Mountain',
    elevationFt: 10402, summitFt: 10438, driveHours: 2.1, driveMiles: 90, tz: 'America/Denver',
    snotel: { triplet: '689:WY:SNTL', name: 'Phillips Bench', elevationFt: 8170, lat: 43.51687, lon: -110.91258, distanceKm: 9.5 },
  },
  {
    id: 'sun-valley', name: 'Sun Valley', state: 'ID', area: 'Bald Mountain',
    lat: 43.65486, lon: -114.40937, pointNote: 'Top of Lookout lift, Bald Mountain summit',
    elevationFt: 9153, summitFt: 9143, driveHours: 3.2, driveMiles: 158, tz: 'America/Boise',
    snotel: { triplet: '450:ID:SNTL', name: 'Dollarhide Summit', elevationFt: 8390, lat: 43.6025, lon: -114.67417, distanceKm: 22.1 },
  },
  {
    id: 'big-sky', name: 'Big Sky', state: 'MT', area: 'Lone Mountain',
    lat: 45.28028, lon: -111.44371, pointNote: 'Top of Powder Seeker lift, upper Lone Mountain',
    elevationFt: 9799, summitFt: 11143, driveHours: 3.3, driveMiles: 163, tz: 'America/Denver',
    snotel: { triplet: '590:MT:SNTL', name: 'Lone Mountain', elevationFt: 8820, lat: 45.27412, lon: -111.42692, distanceKm: 1.5 },
  },
  {
    id: 'snowbasin', name: 'Snowbasin', state: 'UT', area: 'Ogden Valley',
    lat: 41.20477, lon: -111.88429, pointNote: 'Top of Allen Peak Tram',
    elevationFt: 9366, summitFt: 9546, driveHours: 3.5, driveMiles: 203, tz: 'America/Denver',
    snotel: { triplet: '1300:UT:SNTL', name: 'Powder Mountain', elevationFt: 8490, lat: 41.37428, lon: -111.76673, distanceKm: 21.2 },
  },
  {
    id: 'snowbird', name: 'Snowbird', state: 'UT', area: 'Little Cottonwood Canyon',
    lat: 40.56105, lon: -111.64522, pointNote: 'Top of the Aerial Tram on Hidden Peak',
    elevationFt: 10965, summitFt: 10965, driveHours: 4.2, driveMiles: 240, tz: 'America/Denver',
    snotel: { triplet: '766:UT:SNTL', name: 'Snowbird', elevationFt: 9170, lat: 40.56914, lon: -111.65852, distanceKm: 1.4 },
  },
  {
    id: 'alta', name: 'Alta', state: 'UT', area: 'Little Cottonwood Canyon',
    lat: 40.56721, lon: -111.62837, pointNote: 'Top of Sugarloaf lift',
    elevationFt: 10556, summitFt: 11052, driveHours: 4.2, driveMiles: 241, tz: 'America/Denver',
    snotel: { triplet: '1308:UT:SNTL', name: 'Atwater', elevationFt: 8750, lat: 40.59124, lon: -111.63775, distanceKm: 2.8 },
  },
  {
    id: 'snowmass', name: 'Aspen Snowmass', state: 'CO', area: 'Snowmass',
    lat: 39.16876, lon: -106.95262, pointNote: 'Top of High Alpine lift, Snowmass',
    elevationFt: 11885, summitFt: 11885, driveHours: 11.1, driveMiles: 620, tz: 'America/Denver',
    snotel: { triplet: '737:CO:SNTL', name: 'Schofield Pass', elevationFt: 10640, lat: 39.01467, lon: -107.04933, distanceKm: 19.0 },
  },
  {
    id: 'sugar-bowl', name: 'Sugar Bowl', state: 'CA', area: 'Donner Summit',
    lat: 39.28823, lon: -120.32659, pointNote: 'Top of Mount Lincoln Express',
    elevationFt: 8370, summitFt: 8381, driveHours: 12.5, driveMiles: 657, tz: 'America/Los_Angeles',
    snotel: { triplet: '428:CA:SNTL', name: 'CSS Lab', elevationFt: 6890, lat: 39.32565, lon: -120.36807, distanceKm: 5.5 },
  },
  {
    id: 'taos', name: 'Taos Ski Valley', state: 'NM', area: 'Sangre de Cristo',
    lat: 36.57670, lon: -105.45506, pointNote: 'Top of Lift 2',
    elevationFt: 11820, summitFt: 12447, driveHours: 16.4, driveMiles: 817, tz: 'America/Denver',
    snotel: { triplet: '1168:NM:SNTL', name: 'Taos Powderhorn', elevationFt: 11020, lat: 36.58195, lon: -105.45617, distanceKm: 0.6 },
  },
];
