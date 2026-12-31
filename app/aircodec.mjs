// The radio's sound on its way between people: 16 kHz, 40 ms to a packet, four bits a sample (IMA ADPCM). Every packet says where it
// starts from, so one that gets lost only costs its own 40 ms. The same packet goes up from the talker and down to everyone listening:
//   0 which transmission   1 the talker's signal, 0 to 255   2-3 number of the packet   4-5 first level   6 first step   7... the sound
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
export const RATE = 16000, SAMPLES = 640, HEAD = 7, BYTES = HEAD + SAMPLES / 2, MS = SAMPLES / RATE * 1000;

/** turns 640 samples (an Int16Array) into a packet; keep one for each voice, it carries on from where it was */
export const encoder = () => { let p = 0, i = 0, seq = 0; return (pcm, n = 0, sig = 255) => { const o = Buffer.alloc(BYTES); o[0] = n; o[1] = sig; o.writeUInt16BE(seq++ & 65535, 2); o.writeInt16BE(p, 4); o[6] = i;
  for (let k = 0; k < SAMPLES; k++) { let d = (pcm[k] || 0) - p, c = 0, s = STEP[i], v = s >> 3; if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; v += s; } s >>= 1; if (d >= s) { c |= 2; d -= s; v += s; } s >>= 1; if (d >= s) { c |= 1; v += s; }
    p += c & 8 ? -v : v; p = p > 32767 ? 32767 : p < -32768 ? -32768 : p; i += IDX[c & 7]; i = i < 0 ? 0 : i > 88 ? 88 : i; o[HEAD + (k >> 1)] |= k & 1 ? c << 4 : c; } return o; }; };
/** a packet back into 640 samples */
export const decode = b => { const o = new Int16Array(SAMPLES); let p = b.readInt16BE(4), i = Math.min(88, b[6]);
  for (let k = 0; k < SAMPLES; k++) { const c = (b[HEAD + (k >> 1)] >> (k & 1 ? 4 : 0)) & 15, s = STEP[i]; let v = s >> 3; if (c & 4) v += s; if (c & 2) v += s >> 1; if (c & 1) v += s >> 2; p += c & 8 ? -v : v; p = p > 32767 ? 32767 : p < -32768 ? -32768 : p; i += IDX[c & 7]; i = i < 0 ? 0 : i > 88 ? 88 : i; o[k] = p; } return o; };
