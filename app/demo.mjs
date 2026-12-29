// A test sign-in for app store reviewers, who can't use Discord or Roblox: it opens one made-up server with made-up players and calls,
// as an ordinary member of it, and nothing else on Oversite. Only the password's hash is here. DEMO_OFF=1 turns it off.
import { HIDDEN } from './deskgate.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { users, communities, members } from './db.mjs';
import { limited } from './auth.mjs';

export const SLUG = 'store-demo', USER = 'store-reviewer';
const HASH = '83e8605e64d4f4720142c11794a294a7c92da49524d9aae404c5408196da19fa', RID = '900000000000001', OWNER = 'Oversite Demo';
export const on = () => !HIDDEN && process.env.DEMO_OFF !== '1';
export const is = u => !!u && u.roblox_id === RID;
export const isServer = c => c?.slug === SLUG;
export const signIn = (req, name, pass) => { if (!on()) return { error: 'This sign-in is off.' }; if (limited(req, 'demo', 6, 60000)) return { error: 'Too many tries. Wait a minute and try again.' };
  const h = createHash('sha256').update(String(pass || '').trim()).digest(); if (String(name || '').trim().toLowerCase() !== USER || !timingSafeEqual(h, Buffer.from(HASH, 'hex'))) return { error: 'That username or password is not right.' };
  let u = users.byRoblox(RID), c = communities.bySlug(SLUG); if (!u) { const id = users.create({ name: 'Store Reviewer' }); users.update(id, { roblox_id: RID, roblox_name: 'Demo_Officer', roblox_via: 'demo' }); u = users.byId(id); }
  if (!c) { const id = communities.create(users.create({ name: OWNER }), SLUG, 'Oversite Demo'); c = communities.byId(id); c.settings.profile = { ...(c.settings.profile || {}), unlisted: true }; communities.saveSettings(id, c.settings); communities.setFlag(id, 'hidden', true); }
  members.raise(c.id, u.id, 'member'); return { user: u }; };
// what the reviewer may do outside the demo server: look, and sign out. Never link this shared account, or make or join a server
export const refused = (u, method, path) => is(u) && ((method !== 'GET' && !path.startsWith(`/c/${SLUG}/`) && path !== '/auth/logout' && path !== '/auth/demo') || /^\/auth\/(discord|roblox)/.test(path));

const P = [[`Demo_Officer:${RID}`, 'Police', '1A-1', 'Bullhorn Pueblo Pursuit 2019'], ['Demo_Hart:900000000000002', 'Sheriff', 'S-14', 'Falcon Interceptor Utility 2020'], ['Demo_Lane:900000000000003', 'Fire', 'E-12', 'Fire Engine'], ['Demo_Cole:900000000000004', 'DOT', 'T-7', 'Flatbed Tow Truck'], ['Demo_Reed:900000000000005', 'Civilian', '', 'Falcon Advance 2020']];
const PATH = [[558, 1571], [557, 1461], [561, 1449], [600, 1500], [700, 1500], [800, 1500]], K = 5355 / 2000, LEN = PATH.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1]), 0);
const at = d => { d %= 2 * LEN; if (d > LEN) d = 2 * LEN - d; for (let i = 1; i < PATH.length; i++) { const a = PATH[i - 1], b = PATH[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= L) return [a[0] + (b[0] - a[0]) * d / L, a[1] + (b[1] - a[1]) * d / L]; d -= L; } return PATH.at(-1); };
const CALLS = [['Police', 'Robbery in progress', 'Main St, Postal 214'], ['Police', 'Two cars crashed', 'Highway, Postal 305'], ['Fire', 'Smoke from a house', 'Oak Ave, Postal 118'], ['Police', 'Suspicious person', 'Gas station, Postal 402']];
// everyone drives up and down a few streets, and a new call comes in every two minutes and stays for six
export const body = c => { const s = Date.now() / 1000, n = Math.floor(s / 120);
  const Players = P.map((p, i) => { const [x, z] = at(s * 6 + i * 130); return { Player: p[0], Team: p[1], Callsign: p[2], Permission: 'Normal', WantedStars: 0, Location: { LocationX: x * K, LocationZ: z * K, PostalCode: String(200 + i), StreetName: 'Main St', BuildingNumber: '' } }; });
  return JSON.stringify({ Name: c.name, OwnerId: 0, CoOwnerIds: [], CurrentPlayers: P.length, MaxPlayers: 40, JoinKey: '', AccVerifiedReq: '', TeamBalance: false, Players, Vehicles: P.map((p, i) => ({ Name: p[3], Owner: p[0].split(':')[0], Plate: `DEMO${i + 1}`, Texture: 'Standard', ColorName: 'White' })),
    EmergencyCalls: [n, n - 1, n - 2].map(k => { const t = CALLS[((k % 4) + 4) % 4], [x, z] = at(k * 331); return { CallNumber: k % 100000, Team: t[0], Description: t[1], PositionDescriptor: t[2], Caller: 0, Players: [], Position: [x * K, z * K], StartedAt: k * 120 }; }), JoinLogs: [], Staff: { Admins: {}, Mods: {}, Helpers: {} } }); };
