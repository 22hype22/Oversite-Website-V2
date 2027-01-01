// How well the radio reaches a place in Liberty County, 0 (lost) to 1 (full). The numbers are worked out from the map's own hills and
// three towers by scripts/radio-coverage.py, 128 squares by 128 across the CAD's map picture.
import { readFileSync } from 'node:fs';
const G = 128, S = readFileSync(new URL('./coverage.bin', import.meta.url)), SPAN = 5355;
/** x and z are where someone is on the map picture (ER:LC's own position plus the server's map offset). A radio in a car has a bigger
 *  antenna and more power than one on a belt */
export const signalAt = (x, z, car = false) => { if (!Number.isFinite(x) || !Number.isFinite(z)) return 1; const u = Math.min(G - 1.001, Math.max(0, x / SPAN * G - .5)), v = Math.min(G - 1.001, Math.max(0, z / SPAN * G - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * G + i;
  const s = ((S[k] * (1 - a) + S[k + 1] * a) * (1 - b) + (S[k + G] * (1 - a) + S[k + G + 1] * a) * b) / 255; return Math.min(1, s + (car ? .16 : 0)); };
