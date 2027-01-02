// Checks spoken Chinese, tones included, on the device itself. The network in the folder mandarin is an open one that learned from
// 10,000 hours of Mandarin (sherpa-onnx-kws-zipformer-wenetspeech-3.3M, Apache 2.0), and ONNX Runtime Web (MIT) runs it.
// It is a transducer: from the sound so far and the last two sounds it wrote, it tells which initial or final with its tone comes next.
import { syllablesOf, spokenAs, spokenOf, withMark } from './pinyin.js';

const RATE = 16000;
const BEFORE = 0.3 * RATE; // silence that is added
const AFTER = 0.8 * RATE;
const TOO_QUIET = 0.004;

/* The recording as a picture of its sound, the way Kaldi makes it: how loud 80 bands are, every 10 ms */

const SIZE = 512;
const STEP = 160;
const WINDOW = 400;
const BANDS = 80;
const melOf = hertz => 1127 * Math.log(1 + hertz / 700);
const bands = (() => {
  const low = melOf(20);
  const width = (melOf(7600) - low) / (BANDS + 1);
  return Array.from({ length: BANDS }, (_, band) => Float64Array.from({ length: SIZE / 2 }, (_, bin) => {
    const place = (melOf(bin * RATE / SIZE) - low) / width - band;
    return Math.max(0, Math.min(place, 2 - place));
  }));
})();
const shape = Float64Array.from({ length: WINDOW }, (_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (WINDOW - 1))) ** 0.85);

function picture(sound, transform) {
  const count = Math.floor((sound.length + STEP / 2) / STEP);
  const values = new Float32Array(count * BANDS);
  for (let frame = 0; frame < count; frame++) {
    const real = new Float64Array(SIZE);
    const start = frame * STEP + STEP / 2 - WINDOW / 2;
    let mean = 0;
    for (let i = 0; i < WINDOW; i++) { real[i] = sound[start + i] ?? 0; mean += real[i] / WINDOW; }
    for (let i = WINDOW - 1; i >= 0; i--) real[i] = (real[i] - mean - 0.97 * (real[Math.max(0, i - 1)] - mean)) * shape[i];
    const imaginary = new Float64Array(SIZE);
    transform(real, imaginary);
    for (let band = 0; band < BANDS; band++) {
      let energy = 0;
      for (let bin = 0; bin < SIZE / 2; bin++) if (bands[band][bin]) energy += bands[band][bin] * (real[bin] ** 2 + imaginary[bin] ** 2);
      values[frame * BANDS + band] = Math.log(Math.max(energy, 1.1920929e-7));
    }
  }
  return { count, values };
}

/* The network */

const CHUNK = 45; // frames that it hears at once
const ADVANCE = 32;
const WIDTH = 320;
// What the encoder remembers between two chunks.
const MEMORY = { embed_states: [1, 128, 3, 19] };
[[64, 15], [32, 15], [16, 7], [8, 7], [16, 7], [32, 15]].forEach(([past, kernel], i) => {
  const heads = i === 3 ? 8 : 4;
  Object.assign(MEMORY, {
    [`cached_key_${i}`]: [past, 1, 32 * heads], [`cached_nonlin_attn_${i}`]: [1, 1, past, 96],
    [`cached_val1_${i}`]: [past, 1, 12 * heads], [`cached_val2_${i}`]: [past, 1, 12 * heads],
    [`cached_conv1_${i}`]: [1, 128, kernel], [`cached_conv2_${i}`]: [1, 128, kernel],
  });
});

// read(name) gives the bytes of a file in the folder mandarin.
export async function openEar(ort, read) {
  const open = async name => ort.InferenceSession.create(new Uint8Array(await read(name)));
  const [encoder, decoder, joiner, list] = await Promise.all([open('encoder.onnx'), open('decoder.onnx'), open('joiner.onnx'), read('tokens.txt')]);
  const names = new TextDecoder().decode(list).trim().split('\n');
  return { ort, encoder, decoder, joiner, names, numbers: new Map(names.map((name, i) => [name, i])), written: new Map(), prior: new Map() };
}

async function encode({ ort, encoder }, { count, values }, most = Infinity) {
  let memory = { processed_lens: new ort.Tensor('int64', new BigInt64Array(1), [1]) };
  for (const [name, size] of Object.entries(MEMORY)) memory[name] = new ort.Tensor('float32', new Float32Array(size.reduce((a, b) => a * b)), size);
  const found = [];
  for (let start = 0; start + CHUNK <= count && found.length < most; start += ADVANCE) {
    const x = new ort.Tensor('float32', values.slice(start * BANDS, (start + CHUNK) * BANDS), [1, CHUNK, BANDS]);
    const out = await encoder.run({ x, ...memory });
    memory = Object.fromEntries(Object.keys(memory).map(name => [name, out[`new_${name}`]]));
    found.push(out.encoder_out.data);
  }
  const all = new Float32Array(found.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of found) { all.set(part, at); at += part.length; }
  return all;
}

// What the encoder alone notices in a recording, for pronounce.js, as it knows many real voices: WIDTH numbers for every 40 ms.
export const openEncoder = async (ort, read) => ({ ort, encoder: await ort.InferenceSession.create(new Uint8Array(await read('encoder.onnx'))) });
export async function notice(ear, sound, transform) {
  const [lead, rows] = [8, Math.ceil(sound.length / STEP / 4)]; // rows
  const padded = new Float32Array(lead * 4 * STEP + sound.length + RATE);
  padded.set(sound, lead * 4 * STEP);
  const found = await encode(ear, picture(padded, transform), Math.ceil((rows + lead) / 8));
  return found.subarray(lead * WIDTH, (lead + rows) * WIDTH);
}

function average(rows) {
  const mean = new Float32Array(WIDTH);
  rows.forEach((value, i) => { mean[i % WIDTH] += value * WIDTH / rows.length; });
  return mean;
}

const add = (a, b) => { const most = Math.max(a, b); return most === -Infinity ? most : most + Math.log1p(Math.exp(Math.min(a, b) - most)); };

function normalize(row) {
  const most = row.reduce((a, b) => Math.max(a, b));
  const sum = Math.log(row.reduce((all, value) => all + Math.exp(value - most), 0)) + most;
  for (let i = 0; i < row.length; i++) row[i] -= sum;
}

const NOTHING = 0;
const UNKNOWN = 2;

// Without the quiet before and after the voice.
function trim(sound) {
  const part = RATE / 50;
  const levels = Array.from({ length: Math.ceil(sound.length / part) }, (_, i) => Math.hypot(...sound.subarray(i * part, (i + 1) * part)));
  const enough = 0.05 * Math.max(...levels);
  const around = 0.15 * RATE;
  return sound.subarray(Math.max(0, levels.findIndex(level => level > enough) * part - around), (levels.findLastIndex(level => level > enough) + 1) * part + around);
}

// One recording: how likely something was said (fit), how likely it is when there is only silence (expected), and what was heard.
async function listen(ear, sound, transform) {
  const { ort, decoder, joiner, names, written } = ear;
  const total = names.length;
  const padded = new Float32Array(sound.length + BEFORE + AFTER);
  padded.set(sound, BEFORE);
  const heard = await encode(ear, picture(padded, transform));
  const rows = heard.length / WIDTH;
  ear.silence ??= average(await encode(ear, picture(new Float32Array(BEFORE + AFTER), transform)));

  const next = async (encoded, count, last) => {
    const key = last.join();
    if (!written.has(key)) written.set(key, (await decoder.run({ y: new ort.Tensor('int64', last.map(BigInt), [1, 2]) })).decoder_out.data);
    const before = new Float32Array(count * WIDTH);
    for (let row = 0; row < count; row++) before.set(written.get(key), row * WIDTH);
    const { logit } = await joiner.run({ encoder_out: new ort.Tensor('float32', encoded, [count, WIDTH]), decoder_out: new ort.Tensor('float32', before, [count, WIDTH]) });
    return logit.data.slice();
  };
  const known = new Map();
  const after = async last => {
    const key = last.join();
    if (!known.has(key)) {
      const found = await next(heard, rows, last);
      for (let start = 0; start < found.length; start += total) normalize(found.subarray(start, start + total));
      known.set(key, found);
    }
    return known.get(key);
  };
  const prior = async last => {
    const key = last.join();
    if (!ear.prior.has(key)) {
      const found = await next(ear.silence, 1, last);
      found[NOTHING] = found[UNKNOWN] = -1e9;
      normalize(found);
      ear.prior.set(key, found);
    }
    return ear.prior.get(key);
  };

  const along = new Float64Array(rows + 1); // how likely the best guess is, up to each row
  return {
    along,
    // With open.start or open.end, anything may come before or after it. heard() has to be called before.
    async fit(wanted, open = {}) {
      const all = [-1, NOTHING, ...wanted];
      let ways = open.start ? along.slice() : new Float64Array(rows + 1).fill(-Infinity);
      ways[0] = 0;
      for (let i = 0; ; i++) {
        const chances = await after([all[i], all[i + 1]]);
        for (let row = 1; row <= rows; row++) ways[row] = add(ways[row], ways[row - 1] + chances[(row - 1) * total]);
        if (i === wanted.length) return open.end ? ways.reduce((most, way, row) => Math.max(most, way + along[rows] - along[row]), -Infinity) : ways[rows];
        ways = ways.map((way, row) => (row < rows ? way + chances[row * total + wanted[i]] : -Infinity));
      }
    },
    async expected(wanted) {
      const all = [-1, NOTHING, ...wanted];
      let sum = 0;
      for (let i = 0; i < wanted.length; i++) sum += (await prior([all[i], all[i + 1]]))[wanted[i]];
      return sum;
    },
    async heard() {
      const found = [];
      for (let row = 0; row < rows; row++) {
        const chances = (await after([-1, NOTHING, ...found].slice(-2))).subarray(row * total, (row + 1) * total);
        const best = chances.indexOf(chances.reduce((a, b) => Math.max(a, b)));
        along[row + 1] = along[row] + chances[best];
        if (best === NOTHING || best === UNKNOWN) continue;
        found.push(best);
        along[row + 1] += (await after([NOTHING, ...found].slice(-2)))[row * total];
      }
      return found;
    },
  };
}

/* Comparing with what was asked */

// Every syllable without its tone.
const SYLLABLES = new Set('a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cei cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fe fei fen feng fiao fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun jv ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lun luo lv lve ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nun nuo nv nve o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te tei teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yai yan yang yao ye yi yin ying yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo'.split(' '));
// Sounds that learners mix up. Each of them is compared with what was asked.
const ALIKE = [['b', 'p'], ['d', 't'], ['g', 'k', 'h'], ['z', 'c', 's', 'zh', 'ch', 'sh', 'j', 'q', 'x'], ['l', 'n', 'r'], ['f', 'h'], ['m', 'n'],
  ['an', 'ang', 'en', 'eng'], ['in', 'ing'], ['ian', 'iang', 'in'], ['uan', 'uang', 'un'], ['ai', 'ei', 'a', 'e'], ['ao', 'ou', 'o', 'u'], ['u', 'v', 'i', 'ou'], ['ui', 'ue', 'un'],
  ['ia', 'ie', 'ian'], ['iao', 'iu'], ['e', 'i', 'a'], ['uo', 'ou', 'u'], ['ong', 'eng', 'ang']];
const split = syllable => { const [, initial = '', final] = syllable.match(/^([zcs]h|[bpmfdtnlgkhjqxrzcsyw])?(.+)$/); return [initial, final]; };

function soundsLike(syllable) {
  const [initial, final] = split(syllable.slice(0, -1));
  const others = part => new Set(ALIKE.filter(group => group.includes(part)).flat().filter(other => other !== part));
  return [...[...others(initial)].map(other => other + final), ...[...others(final)].map(other => initial + other)]
    .filter(other => SYLLABLES.has(other)).map(other => other + syllable.at(-1));
}

// What may be said at some point of a conversation is a list of ways: { text, to }, where to says what it leads to. In a text, … is
// anything at all. missing: for each way, how much less likely it is than what was heard, for each sound. A way that is clearly closer
// (by clearly) than those that lead elsewhere is taken even if it was said badly, because people who are learning do that.
const OPEN = 1; // a way with … fits more easily, so one without it goes first
export function closestWay(ways, missing, { close, atMost, clearly }) {
  const all = missing.map((value, i) => value + (ways[i].text.includes('…') ? OPEN : 0));
  const least = Math.min(...all);
  const index = all.indexOf(least);
  const elsewhere = Math.min(...all.filter((_, i) => ways[i].to !== ways[index].to));
  return least <= close || (least <= atMost && elsewhere - least >= clearly) ? { index, missing: all } : { missing: all };
}

// Which of these ways was said: { index }, { isQuiet: true }, or {} for none of them.
// A wrong tone alone is fine here, as the other words make clear what is meant.
const LOOK_AGAIN = 6; // at this many, for the syllables that can be said in more than one way
export async function pickWay(ear, sound, ways, transform) {
  if (isTooQuiet(sound)) return { isQuiet: true };
  const recording = await listen(ear, trim(sound), transform);
  const found = await recording.heard();
  const whole = Math.max(await recording.fit(found), recording.along.at(-1));
  // A light syllable may have any tone, and the r of 点儿 may be left out.
  const soundsOf = syllable => (syllable === 'r5' ? [[], ['r'], ['er'], ['ér']] : syllable.endsWith('5') ? ['5', '1', '2', '3', '4'].map(tone => namesOf(syllable.slice(0, -1) + tone)) : [namesOf(syllable)])
    .map(names => names.map(name => ear.numbers.get(name))).filter(numbers => !numbers.includes(undefined));
  const tried = [];
  for (const { text } of ways) {
    const open = { start: text.startsWith('…'), end: text.endsWith('…') };
    const syllables = spokenAs(text.match(/[a-z]+[1-5]/g), '').map(soundsOf);
    const said = syllables.map(([first]) => first);
    tried.push({ open, syllables, said, fit: await recording.fit(said.flat(), open) });
  }
  const missing = ({ fit, syllables }) => (whole - fit) / syllables.length;
  for (const way of [...tried].sort((a, b) => missing(a) - missing(b)).slice(0, LOOK_AGAIN)) {
    for (const [i, others] of way.syllables.entries()) {
      for (const other of others.slice(1)) {
        const now = await recording.fit(way.said.flatMap((one, at) => (at === i ? other : one)), way.open);
        if (now > way.fit) { way.fit = now; way.said[i] = other; }
      }
    }
  }
  return closestWay(ways, tried.map(missing), { close: 5.5, atMost: 7, clearly: 1 });
}

const isTooQuiet = sound => sound.length < RATE / 10 || !sound.some(value => Math.abs(value) >= TOO_QUIET);
const namesOf = syllable => { const [initial, final] = split(syllable); return [...(initial ? [initial] : []), withMark(final)]; };
const numbersOf = (ear, said) => said.flatMap(namesOf).map(name => ear.numbers.get(name));

const tonesLike = syllable => (syllable.endsWith('5') ? [] : ['1', '2', '3', '4'].filter(tone => tone !== syllable.at(-1)).map(tone => syllable.slice(0, -1) + tone));

// How much better something else may fit. Of recordings by two native speakers, 95% count as right, and of the same syllables
// with a wrong tone 13%.
const TONE_MARGIN = 1;
const SOUND_MARGIN = 3;
const WORD_MARGIN = 8;

// What was said, compared with the word that was asked: { isRight, heardAs }, where heardAs is another word it sounded like, or [undefined, pinyin],
// or { isQuiet: true }. others are the words it could be confused with. transform is a Fourier transform in place.
export async function judge(ear, sound, letter, others, transform) {
  if (isTooQuiet(sound)) return { isQuiet: true };
  const recording = await listen(ear, trim(sound), transform);
  const written = syllablesOf(letter);
  // The network knows which words are common and hears those sooner. For one syllable that would cover up the tone, so it is taken out.
  const share = written.length === 1 ? 1 : 0.4;

  // A syllable without a tone may be said with any, as speakers differ in that.
  const waysToSay = said => {
    const at = said.findIndex(syllable => syllable.endsWith('5'));
    if (at < 0) return [said];
    return ['1', '2', '3', '4', ''].flatMap(tone => waysToSay(said.map((one, i) => (i === at ? one.slice(0, -1) + (tone || '0') : one))));
  };
  const measure = async said => {
    let best = { fit: -Infinity, fair: -Infinity };
    for (const way of new Map([said, spokenAs(said, letter[0])].flatMap(waysToSay).map(one => [one.join(), one])).values()) {
      const wanted = numbersOf(ear, way);
      if (wanted.includes(undefined)) continue;
      const fit = await recording.fit(wanted);
      if (fit > best.fit) best = { fit, fair: fit - share * await recording.expected(wanted) };
    }
    return best;
  };

  const own = await measure(written);
  const closest = async likes => {
    let best = { fair: -Infinity };
    for (const [i, syllable] of written.entries()) {
      for (const like of likes(syllable)) {
        const said = written.map((one, at) => (at === i ? like : one));
        if (spokenAs(said, letter[0]).join() === spokenOf(letter).join()) continue;
        const found = await measure(said);
        if (found.fair > best.fair) best = { ...found, said };
      }
    }
    return best;
  };
  const tone = await closest(tonesLike);
  const other = await closest(soundsLike);
  const heard = await recording.heard();
  const word = await recording.fit(heard);
  if (own.fair >= tone.fair - TONE_MARGIN && own.fair >= other.fair - SOUND_MARGIN && own.fit >= word - WORD_MARGIN) return { isRight: true };
  if (own.fit < word - WORD_MARGIN) {
    const known = others.find(one => one !== letter && [syllablesOf(one), spokenOf(one)].some(said => numbersOf(ear, said).join() === heard.join()));
    return { isRight: false, heardAs: known ?? (heard.length ? [undefined, heard.map(number => ear.names[number]).join('')] : undefined) };
  }
  return { isRight: false, heardAs: [undefined, (tone.fair - TONE_MARGIN > other.fair - SOUND_MARGIN ? tone : other).said.map(withMark).join(' ')] };
}
