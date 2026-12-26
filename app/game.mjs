// Which game a community's private server is in. Emergency Response Australia serves ER:LC's own request shapes at its own
// address (apidocs.eraus.gg, "ER:LC compatibility"), so everything that reads a server asks upstreamOf(key) where to go.
// ERA keys start with era_, which is how a key is known to belong to it.
export const GAMES = {
  erlc: { key: 'erlc', name: 'ER:LC', full: 'Emergency Response: Liberty County', number: '911', where: 'In ER:LC open your private server settings, find the API section, and copy the server key.' },
  era: { key: 'era', name: 'ERA', full: 'Emergency Response Australia', number: '000', where: 'In ERA join your server, open the console, go to Dashboard, API, Manage, and make a key. Turn on Commands if staff will kick or ban from here. The server needs the API Pack.' } };
export const gameOf = c => c?.settings?.game === 'era' ? 'era' : 'erlc';
export const isEraKey = k => /^era_/i.test(String(k || ''));
export const keyGame = k => isEraKey(k) ? 'era' : 'erlc';
export const upstreamOf = key => isEraKey(key) ? (process.env.ERA_UPSTREAM || 'https://api.eraus.gg/prc') : (process.env.ERLC_UPSTREAM || 'https://api.erlc.gg');
// ERA's square map (2700 px, apidocs.eraus.gg/map) on the CAD's 0..2000 grid: world = a * studs + b
const K = 2000 / 2700;
export const ERA_CAL = { a: 0.5 * K, bx: 2650 * 0.5 * K, bz: (1950 * 0.5 + 687) * K };

// what the CAD says on an Australian server, in place of what it says on an American one. Only words people read: each entry names the
// wording around it, so code, keys and what people typed are left alone. Used on the CAD page, its scripts and the server's own messages.
const AU = [[/LIBERTY COUNTY/g, 'AUSTRALIA'], [/Liberty County Jail/g, 'Redgum Correctional Centre'], [/Sheriff's Office holding/g, 'Police station cells'], [/<option>State Prison</g, '<option>State prison<'],
  [/Liberty County/g, 'Redgum'], [/Liberty Bank/g, 'Redgum Bank'], [/Liberty Mall/g, 'Redgum Shopping Centre'], [/ER:LC/g, 'ERA'],
  [/Miranda rights read/g, 'Caution given'], [/\['Miranda', r\.booking \? \(r\.booking\.miranda \? 'Read' : 'Not read'\)/g, "['Caution', r.booking ? (r.booking.miranda ? 'Given' : 'Not given')"],
  [/Driver(\\?'|’)s license/g, 'Driver licence'], [/driver(\\?'|’)s license/g, 'driver licence'], [/DRIVER'S LICENSE/g, 'DRIVER LICENCE'],
  [/\b(a|A|your|Your|own|The|the|its|No|no|[Bb]oating|[Bb]usiness|standard|character and|record,) license(s?)\b(?!-)/g, '$1 licence$2'], [/(names?|record) and licenses\b/g, '$1 and licences'],
  [/Boating license/g, 'Boating licence'], [/>License(s?)([ <])/g, '>Licence$1$2'], [/(['`])License(?=['`]| (on file|verified|overdue|[$'+]|'))/g, '$1Licence'],
  [/\b911 call/g, '000 call'], [/Calls 911/g, 'Calls 000'], [/Fire &amp; EMS/g, 'Fire &amp; Ambulance'], [/Fire and EMS/g, 'Fire and Ambulance'], [/>DOT<\/button>/g, '>Roads</button>'], [/dot: 'DOT' \}\)\[/g, "dot: 'roads' })["],
  [/[Nn]o felony convictions/g, m => m[0] + 'o indictable convictions'], [/a felony conviction/g, 'an indictable conviction'], [/\[k, 'Felony/g, "[k, 'Indictable"],
  [/>Color</g, '>Colour<'], [/the whole county/g, 'the whole map'], [/Whole county/g, 'Whole map'], [/around the county/g, 'around Redgum'], [/across the county/g, 'across Redgum'], [/'en-US'/g, "'en-AU'"]];
export const auText = s => AU.reduce((t, [a, b]) => t.replace(a, b), String(s ?? ''));
// a server that still has the names it was made with takes the other game's when it changes game; names someone typed stay
const DEPTS = { erlc: { pd: ['Law Enforcement', 'LE'], fd: ['Fire Department', 'FD'], dot: ['Department of Transportation', 'DOT'] }, era: { pd: ['Police Force', 'PF'], fd: ['Fire & Rescue', 'FR'], dot: ['Transport and Roads', 'TR'] } };
export const gameDepts = (s, g) => { const from = DEPTS[g === 'era' ? 'erlc' : 'era'], to = DEPTS[g]; let changed = false; const depts = { ...(s.depts || {}) };
  for (const d of ['pd', 'fd', 'dot']) { const o = depts[d]; if (!o || o.name !== from[d][0] || o.short !== from[d][1]) continue; depts[d] = { ...o, name: to[d][0], short: to[d][1] }; changed = true; }
  if (changed) s.depts = depts; return changed; };
// kilometres and km/h, or miles and MPH: what the server picked, else what its game's country uses
export const unitsOf = c => ['metric', 'imperial'].includes(c?.settings?.units) ? c.settings.units : gameOf(c) === 'era' ? 'metric' : 'imperial';
