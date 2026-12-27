// Indexes for lookups that used to read a whole table. Made once, at start, after every table exists.
import { db } from './db.mjs';
const WANT = { users_roblox: 'users (roblox_id)', members_user: 'members (user_id)', call_log_t: 'call_log (received)', city_scenes_at: 'city_scenes (at)', pd_records_by: 'pd_records (by_uid)',
  civ_calls_c: 'civ_calls (community_id, at)', civ_biz_c: 'civ_biz (community_id)', civ_btx_b: 'civ_btx (biz_id, at)', civ_items_b: 'civ_items (biz_id)', civ_staff_u: 'civ_staff (user_id)', civ_apps_b: 'civ_apps (biz_id, status)',
  civ_apps_u: 'civ_apps (user_id)', civ_jobs_b: 'civ_jobs (biz_id, status)', civ_bills_who: 'civ_bills (user_id, kind, status)', civ_requests_u: 'civ_requests (user_id)', cmd_queue_c: 'cmd_queue (community_id, at)',
  invites_c: 'invites (community_id)', server_posts_c: 'server_posts (community_id, at)', server_stats_at: 'server_stats (at)', duty_since_seen: 'duty_since (seen)', staff_leave_c: 'staff_leave (community_id, user_id)',
  staff_apps_u: 'staff_apps (community_id, user_id)', staff_forms_c: 'staff_forms (community_id)', staff_courses_c: 'staff_courses (community_id)', status_incidents_c: 'status_incidents (community_id, comp)',
  transit_routes_c: 'transit_routes (community_id)', support_tickets_u: 'support_tickets (user_id, created)' };
export const build = () => { const t = Date.now(); let n = 0; for (const [name, on] of Object.entries(WANT)) try { if (db.prepare('SELECT 1 FROM sqlite_master WHERE type = \'index\' AND name = ?').get(name)) continue; db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${on}`); n++; } catch (e) { console.log(`index ${name}:`, e.message); }
  if (n) { try { db.exec('PRAGMA optimize'); } catch (e) {} console.log(`indexes: ${n} made in ${Date.now() - t} ms`); } };
