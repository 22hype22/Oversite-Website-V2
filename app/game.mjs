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
