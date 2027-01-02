// Checks what someone said, on their own device: a small neural network (sounds.bin, made by scripts/train-sounds.py) hears
// which Japanese sounds are in a recording, helped by the encoder of mandarin.js, which has learned from many more people. Those
// sounds are compared with the letter or word that was asked. Nothing is sent anywhere. For Chinese, mandarin.js does it all.

import { isChinese } from './pinyin.js';
import { openEar, openEncoder, notice, judge as judgeMandarin, pickWay as pickMandarin, closestWay } from './mandarin.js';

const RATE = 16000;
const SIZE = 512;  // samples per Fourier transform
const STEP = 160;
const WINDOW = 400;
const BANDS = 40;
const NOTICED = 320; // numbers from the encoder of mandarin.js for every 40 ms
const AROUND = 12;    // steps that are kept before and after the voice
const CLICK = 4;      // steps that a click lasts at most
const PAUSE = 6;      // steps
const SOFTEST = 10 ** (-25 / 20); // of the loudest step: what is softer is silence
const TOO_QUIET = 0.004;

/* The recording as a picture of its sound: how loud each band is, every 10 ms */

const hann = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WINDOW));
const bands = (() => {
  const mel = hertz => 1127 * Math.log(1 + hertz / 700);
  const [low, high] = [mel(80), mel(7600)];
  const points = Array.from({ length: BANDS + 2 }, (_, i) => 700 * (Math.exp((low + (high - low) * i / (BANDS + 1)) / 1127) - 1));
  return Array.from({ length: BANDS }, (_, i) => Float32Array.from({ length: SIZE / 2 + 1 }, (_, bin) => {
    const hertz = bin * RATE / SIZE;
    return Math.max(0, Math.min((hertz - points[i]) / (points[i + 1] - points[i]), (points[i + 2] - hertz) / (points[i + 2] - points[i + 1])));
  }));
})();

// The Fourier transform, in place, of SIZE samples.
export function transform(real, imaginary) {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [real[i], real[j]] = [real[j], real[i]]; }
  }
  for (let length = 2; length <= SIZE; length *= 2) {
    const angle = -2 * Math.PI / length;
    for (let k = 0; k < length / 2; k++) {
      const [cos, sin] = [Math.cos(angle * k), Math.sin(angle * k)];
      for (let i = k; i < SIZE; i += length) {
        const j = i + length / 2;
        const re = real[j] * cos - imaginary[j] * sin;
        const im = real[j] * sin + imaginary[j] * cos;
        real[j] = real[i] - re;
        imaginary[j] = imaginary[i] - im;
        real[i] += re;
        imaginary[i] += im;
      }
    }
  }
}

// Leaves out what isn't the voice: silence, which hides the first consonant from the network, and the click of the mouse that
// started or stopped the recording.
export function speech(sound) {
  const levels = Array.from({ length: Math.floor(sound.length / STEP) }, (_, i) => Math.sqrt(sound.subarray(i * STEP, (i + 1) * STEP).reduce((sum, value) => sum + value * value, 0) / STEP));
  // A voice stays loud for a while, a click doesn't: the softest of each few steps in a row leaves clicks out.
  const lasting = levels.map((_, i) => Math.min(...levels.slice(i, i + CLICK + 1)));
  const softest = Math.max(...lasting) * SOFTEST;
  const parts = []; // [first, last] of what is loud, together when the pause between is as short as in a consonant
  levels.forEach((level, i) => {
    if (level <= softest) return;
    if (parts.length && i - parts.at(-1)[1] <= PAUSE) parts.at(-1)[1] = i;
    else parts.push([i, i]);
  });
  const loudest = lasting.indexOf(Math.max(...lasting));
  const isVoice = ([first, last]) => (first <= loudest && loudest <= last) || lasting.slice(first, last + 1).some(level => level > softest);
  const voice = parts.map(isVoice);
  const [first, last] = [voice.indexOf(true), voice.lastIndexOf(true)];
  if (first < 0) return sound;
  // Not so far around it that a click comes back in.
  const from = Math.max(0, parts[first][0] - AROUND, (parts[first - 1]?.[1] ?? -2) + 2);
  const to = Math.min(parts[last][1] + 1 + AROUND, (parts[last + 1]?.[0] ?? Infinity) - 1);
  return sound.slice(from * STEP, to * STEP);
}

export function picture(sound) {
  const count = 1 + Math.max(0, Math.floor((sound.length - WINDOW) / STEP));
  const energy = new Float64Array(count * BANDS);
  let most = 0;
  for (let frame = 0; frame < count; frame++) {
    const real = new Float64Array(SIZE);
    const imaginary = new Float64Array(SIZE);
    for (let i = 0; i < WINDOW; i++) real[i] = (sound[frame * STEP + i] ?? 0) * hann[i];
    transform(real, imaginary);
    for (let band = 0; band < BANDS; band++) {
      let sum = 0;
      for (let bin = 0; bin <= SIZE / 2; bin++) if (bands[band][bin]) sum += bands[band][bin] * (real[bin] ** 2 + imaginary[bin] ** 2);
      energy[frame * BANDS + band] = sum;
      most = Math.max(most, sum);
    }
  }
  const floor = 1e-6 * Math.max(1e-9, most) + 1e-12;
  const logs = energy.map(value => Math.log(value + floor));
  const levels = Array.from({ length: count }, (_, frame) => logs.subarray(frame * BANDS, (frame + 1) * BANDS).reduce((a, b) => a + b, 0) / BANDS);
  const sorted = [...levels].sort((a, b) => a - b);
  const at = 0.95 * (count - 1);
  const loud = sorted[Math.floor(at)] + (at % 1) * ((sorted[Math.floor(at) + 1] ?? sorted[Math.floor(at)]) - sorted[Math.floor(at)]) - 4.5;
  const means = new Float64Array(BANDS);
  let louder = 0;
  for (let frame = 0; frame < count; frame++) {
    if (levels[frame] <= loud) continue;
    louder++;
    for (let band = 0; band < BANDS; band++) means[band] += logs[frame * BANDS + band];
  }
  const all = means.reduce((a, b) => a + b, 0) / louder / BANDS;
  return { count, values: Float32Array.from(logs, (value, i) => (value - means[i % BANDS] / louder / 2 - all / 2) / 3) };
}

/* The network */

let loading;

// sounds.bin: the length of a description in JSON, that description, and every number of the network in one byte.
async function network() {
  loading ??= (async () => {
    const response = await fetch(`sounds.bin${new URL(import.meta.url).search}`);
    if (!response.ok) throw new Error(`sounds.bin returned ${response.status}`);
    const [bytes, encoder] = await Promise.all([response.arrayBuffer(), runtime().then(ort => openEncoder(ort, file))]);
    return { ...readNetwork(bytes), ...encoder };
  })();
  try { return await loading; } catch (error) { loading = undefined; throw error; }
}

export function readNetwork(buffer) {
  const length = new DataView(buffer).getUint32(0, true);
  const { sounds, dilations, tensors } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  const numbers = new Int8Array(buffer, 4 + length);
  let at = 0;
  const net = {};
  for (const { name, size, rows } of tensors) { // each row (a channel) has its own scale
    const values = new Float32Array(size);
    for (let i = 0; i < size; i++) values[i] = numbers[at + i] * rows[i % rows.length];
    net[name] = values;
    at += size;
  }
  return { net, sounds, dilations };
}

// ONNX Runtime and the files in the folder mandarin are big, so they are fetched when someone is about to speak.
const folder = new URL('mandarin/', import.meta.url);
async function runtime() {
  const ort = await import(new URL('ort.wasm.min.mjs', folder));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = folder.href;
  ort.env.logLevel = 'error';
  return ort;
}
async function file(name) {
  const response = await fetch(new URL(name, folder));
  if (!response.ok) throw new Error(`${name} returned ${response.status}`);
  return response.arrayBuffer();
}

let openingEar;

async function mandarinEar() {
  openingEar ??= runtime().then(ort => openEar(ort, file));
  try { return await openingEar; } catch (error) { openingEar = undefined; throw error; }
}

const earFor = letter => (isChinese(letter) ? mandarinEar() : network());
export const warmUpCheck = letter => { earFor(letter).catch(() => {}); };

function normalize(values, width) {
  for (let start = 0; start < values.length; start += width) {
    let mean = 0;
    let spread = 0;
    for (let i = 0; i < width; i++) mean += values[start + i] / width;
    for (let i = 0; i < width; i++) spread += (values[start + i] - mean) ** 2 / width;
    const scale = 1 / Math.sqrt(spread + 1e-5);
    for (let i = 0; i < width; i++) values[start + i] = (values[start + i] - mean) * scale;
  }
}

// Multiplies every row of values (rows × from) with weights (from × to), leaving out what is negative.
function mix(values, from, weights, to, bias) {
  const rows = values.length / from;
  const out = new Float32Array(rows * to);
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < from; i++) {
      const value = values[row * from + i];
      if (value <= 0) continue;
      for (let j = 0; j < to; j++) out[row * to + j] += value * weights[i * to + j];
    }
    if (bias) for (let j = 0; j < to; j++) out[row * to + j] += bias[j];
  }
  return out;
}

// The chance of each sound (0 is none) every 20 ms, as logarithms: rows of sounds.length + 1.
export function hear({ net, sounds, dilations }, { count, values }, noticed) {
  const width = net.inb.length;
  const rows = Math.floor(count / 2);
  let state = new Float32Array(rows * width);
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < 5; k++) {
      const frame = row * 2 + k - 2;
      if (frame < 0 || frame >= count) continue;
      for (let band = 0; band < BANDS; band++) {
        const value = values[frame * BANDS + band];
        for (let j = 0; j < width; j++) state[row * width + j] += value * net.in[(k * BANDS + band) * width + j];
      }
    }
    for (let j = 0; j < width; j++) state[row * width + j] = Math.max(0, state[row * width + j] + net.inb[j]);
    for (let i = 0; i < NOTICED; i++) {
      const value = noticed[(row >> 1) * NOTICED + i];
      for (let j = 0; j < width; j++) state[row * width + j] += value * net.no[i * width + j];
    }
  }
  dilations.forEach((dilation, layer) => {
    const around = new Float32Array(rows * width);
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k < 9; k++) {
        const from = row + (k - 4) * dilation;
        if (from < 0 || from >= rows) continue;
        for (let j = 0; j < width; j++) around[row * width + j] += state[from * width + j] * net[`d${layer}`][k * width + j];
      }
    }
    normalize(around, width);
    for (let i = 0; i < around.length; i++) around[i] = around[i] * net[`g${layer}`][i % width] + net[`b${layer}`][i % width];
    const change = mix(around, width, net[`p${layer}`], width);
    for (let i = 0; i < state.length; i++) state[i] += change[i];
  });
  normalize(state, width);
  const total = sounds.length + 1;
  const out = mix(state, width, net.out, total, net.outb);
  for (let start = 0; start < out.length; start += total) {
    const row = out.subarray(start, start + total);
    const most = Math.max(...row);
    const sum = Math.log(row.reduce((all, value) => all + Math.exp(value - most), 0)) + most;
    for (let i = 0; i < total; i++) row[i] -= sum;
  }
  return out;
}

/* Comparing with what was asked */

// Romaji, as in japanese.json, to the sounds that the network knows.
export function soundsOf(romaji) {
  const found = [];
  for (const word of romaji.toLowerCase().replace(/tch/g, 'cch').replace(/wo/g, 'o').split(/[^a-z']+/)) {
    for (let left = word; left;) {
      const letter = left.match(/^(ky|gy|ny|hy|my|ry|by|py|sh|ch|ts|[kgszjtdnhfbpmryw]?)([aiueo])/);
      if (/^([kstpcgdb])\1/.test(left)) { found.push('cl'); left = left.slice(1); }
      else if (letter) { found.push(...letter.slice(1).filter(Boolean)); left = left.slice(letter[0].length); }
      else { if (left[0] === 'n') found.push('N'); left = left.slice(1); }
    }
  }
  for (let i = 1; i < found.length; i++) {
    if (found[i - 1] === 'o' && found[i] === 'u') found[i] = 'o';
    if (found[i - 1] === 'e' && found[i] === 'i') found[i] = 'e';
  }
  return found;
}

const add = (a, b) => { const most = Math.max(a, b); return most === -Infinity ? most : most + Math.log1p(Math.exp(Math.min(a, b) - most)); };

// How likely it is that exactly these sounds were said, in this order (connectionist temporal classification).
// With start or end, anything may come before or after them; those are how likely the best guess is, up to each row.
export function likelihood(heard, total, wanted, { start, end } = {}) {
  const path = [0, ...wanted.flatMap(sound => [sound, 0])];
  let before = path.map((sound, i) => (i < 2 ? heard[sound] : -Infinity));
  let best = -Infinity; // when it has ended already
  for (let at = total, row = 1; at < heard.length; at += total, row++) {
    if (end) best = Math.max(best, add(before.at(-1), before.at(-2)) + end.at(-1) - end[row]);
    if (start) before[0] = Math.max(before[0], start[row]);
    before = path.map((sound, i) => {
      let sum = add(before[i], before[i - 1] ?? -Infinity);
      if (sound && i > 2 && path[i - 2] !== sound) sum = add(sum, before[i - 2]);
      return sum + heard[at + sound];
    });
  }
  return Math.max(best, add(before.at(-1), before.at(-2)));
}

// How much less likely a single letter may be than the one it sounds most like. Consonants are short and hard to hear, so
// between letters with the same vowel it takes more to say that it was wrong.
const LETTER_MARGIN = 2;
const SAME_VOWEL_MARGIN = 4;
const ONLY_VOWEL_MARGIN = 6; // when only the vowel was heard, as noise in a room can hide the consonant
const WORST = -4.5;         // for a word or phrase: the least it may fit, per sound

function isTooQuiet(sound) {
  let peak = 0;
  for (const value of sound) peak = Math.max(peak, Math.abs(value));
  return peak < TOO_QUIET || sound.length < RATE / 10;
}

// Which of these ways to say something was it: { index }, { isQuiet: true }, or {} for none of them. See closestWay in mandarin.js.
export async function pickWay(ear, sound, ways) {
  if (isTooQuiet(sound)) return { isQuiet: true };
  const total = ear.sounds.length + 1;
  const voice = speech(sound);
  const heard = hear(ear, picture(voice), await notice(ear, voice, transform));
  const along = [0]; // how likely the best guess is, up to each row
  for (let start = 0; start < heard.length; start += total) along.push(along.at(-1) + Math.max(...heard.subarray(start, start + total)));
  const missing = ways.map(({ text }) => {
    const wanted = soundsOf(text.replace('…', '')).map(name => ear.sounds.indexOf(name) + 1);
    return (along.at(-1) - likelihood(heard, total, wanted, { start: text.startsWith('…') && along, end: text.endsWith('…') && along })) / wanted.length;
  });
  return closestWay(ways, missing, { close: 3.5, atMost: 6, clearly: 2 });
}

// What was said, compared with the letter that was asked: { isRight, heardAs }, where heardAs is another letter it sounded
// like, or { isQuiet: true }. others are the letters, words or phrases it could be confused with.
export async function judge(ear, sound, letter, others) {
  if (isTooQuiet(sound)) return { isQuiet: true };
  const total = ear.sounds.length + 1;
  const voice = speech(sound);
  const heard = hear(ear, picture(voice), await notice(ear, voice, transform));
  const wantedOf = ([, romaji]) => soundsOf(romaji).map(name => ear.sounds.indexOf(name) + 1);
  const fits = one => likelihood(heard, total, wantedOf(one));
  const own = fits(letter);
  let best = own;
  let closest = letter;
  for (const other of others) {
    const fit = fits(other);
    if (fit > best) { best = fit; closest = other; }
  }
  const isSame = closest === letter || soundsOf(closest[1]).join() === soundsOf(letter[1]).join();
  const isAlmost = letter[1].at(-1) === 'u' && closest[1].at(-1) === 'o'; // the u of Indonesians is easily heard as o
  const margin = isAlmost ? SAME_VOWEL_MARGIN : closest[1].at(-1) !== letter[1].at(-1) ? LETTER_MARGIN : /^[aiueo]$/.test(soundsOf(closest[1]).join('')) ? ONLY_VOWEL_MARGIN : SAME_VOWEL_MARGIN;
  if (letter.length < 3) return { isRight: isSame || own >= best - margin, heardAs: isSame ? undefined : closest };
  let free = 0;
  for (let start = 0; start < heard.length; start += total) free += Math.max(...heard.subarray(start, start + total));
  return { isRight: isSame ? (own - free) / wantedOf(letter).length > 2 * WORST : (own - free) / wantedOf(letter).length > WORST, heardAs: isSame ? undefined : closest };
}

// The samples of a recording from the microphone.
async function samplesOf(blob) {
  const bytes = await blob.arrayBuffer();
  const decoded = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes);
  const sound = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    decoded.getChannelData(channel).forEach((value, i) => { sound[i] += value / decoded.numberOfChannels; });
  }
  return sound;
}

// The same for a recording from the microphone.
export async function checkRecording(blob, letter, others) {
  const [ear, sound] = await Promise.all([earFor(letter), samplesOf(blob)]);
  return isChinese(letter) ? judgeMandarin(ear, sound, letter, others, transform) : judge(ear, sound, letter, others);
}

// Chinese is asked in pinyin with numbers, and Japanese in romaji.
export async function checkWays(blob, ways, isMandarin) {
  const [ear, sound] = await Promise.all([isMandarin ? mandarinEar() : network(), samplesOf(blob)]);
  return isMandarin ? pickMandarin(ear, sound, ways, transform) : pickWay(ear, sound, ways);
}
