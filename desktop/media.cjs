// The phone's Photos and Camera: pictures live in your Pictures folder and videos in your Videos folder, both under Oversite. The phone can only
// list, open, save and bin files with these names in these two folders; nothing is sent anywhere by this.
const { app, nativeImage, shell } = require('electron');
const { existsSync, mkdirSync, readdirSync, statSync } = require('fs'), { readFile, writeFile } = require('fs/promises'), { join } = require('path');
const PIC = () => process.env.OVERSITE_PICTURES || join(app.getPath('pictures'), 'Oversite'), VID = () => process.env.OVERSITE_CLIPS || join(app.getPath('videos'), 'Oversite Clips');
const NAME = /^[\w .-]{1,80}\.(jpg|png|mp4|webm)$/, TYPE = { jpg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', webm: 'video/webm' }, isVid = f => /\.(mp4|webm)$/.test(f);
const at = f => { if (typeof f !== 'string' || !NAME.test(f)) throw new Error('That file can’t be opened.'); return join(isVid(f) ? VID() : PIC(), f); };
const scan = d => { try { return readdirSync(d).filter(f => NAME.test(f)).map(f => { const s = statSync(join(d, f)); return { f, at: s.mtimeMs, mb: Math.round(s.size / 104857.6) / 10, v: isVid(f) }; }); } catch (e) { return []; } };
const DO = {
  list: async () => [...scan(PIC()), ...scan(VID())].sort((a, b) => b.at - a.at).slice(0, 400),
  thumb: async f => { const p = at(f); let i = null; try { i = await nativeImage.createThumbnailFromPath(p, { width: 300, height: 300 }); } catch (e) {} if ((!i || i.isEmpty()) && !isVid(f)) i = nativeImage.createFromPath(p).resize({ width: 300 }); return i && !i.isEmpty() ? `data:image/jpeg;base64,${i.toJPEG(75).toString('base64')}` : ''; },
  read: async f => { const p = at(f); if (statSync(p).size > 6e8) throw new Error('That video is too big to open here. It’s in your Videos folder.'); return { data: await readFile(p), type: TYPE[f.split('.').pop()] }; },
  save: async (f, data) => { let p = at(f), n = 2; if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) throw new Error('Nothing to save.'); mkdirSync(isVid(f) ? VID() : PIC(), { recursive: true }); while (existsSync(p)) p = at(f.replace(/(\.\w+)$/, ` ${n++}$1`)); await writeFile(p, Buffer.from(data instanceof ArrayBuffer ? data : data.buffer)); return true; },
  bin: async f => { await shell.trashItem(at(f)); return true; }, folder: async () => { mkdirSync(PIC(), { recursive: true }); await shell.openPath(PIC()); return true; } };
module.exports.run = async (what, f, data) => { if (!Object.hasOwn(DO, what)) throw new Error('Bad request.'); try { return await DO[what](f, data); } catch (e) { throw new Error(e.code === 'ENOENT' ? 'That file is gone.' : e.code ? 'Windows wouldn’t allow that. Check your Pictures and Videos folders.' : e.message); } };
