// makes the made-up test server and one signed-in player; prints the session
import { users, communities, members, sessions } from '../app/db.mjs'; import { writeFileSync } from 'node:fs';
const id = users.create({ name: 'Tester' }); users.update(id, { roblox_id: '900000000000001', roblox_name: 'Demo_Officer', roblox_via: 'demo' });
const c = communities.create(users.create({ name: 'Oversite Demo' }), 'store-demo', 'Oversite Demo'); members.raise(c, id, 'member'); writeFileSync(process.env.TOK, sessions.create(id)); process.exit(0);
