// Records someone's voice to play it back to them. The recording stays in this page's memory and is gone with the next one.
const LONGEST = 8000;

// For a conversation, which notices by itself when someone starts and stops talking.
const LOOK_EVERY = 50;
const LOUDER = 3;        // than the room, to count as a voice
const LEAST = 0.01;
const VOICE = 150;       // this long, or it was only a click
const PAUSE = 1300;      // quiet for this long after a voice: that was all
const PATIENCE = 10000;  // for someone to begin

let stream;
let recorder;
let timer;
let watcher;
let url;
let context;

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);

// Also turns the microphone off, because phones play sound quietly while it's on.
export function stopRecording() {
  clearTimeout(timer);
  clearInterval(watcher);
  if (recorder?.state === 'recording') recorder.stop();
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
}

// The same, and nobody hears about the recording.
export function dropRecording() {
  if (recorder) recorder.onstop = null;
  stopRecording();
}

// Calls onDone(url, blob) with the recording when it stops. Throws when the microphone can't be used.
// With onLevel, it stops by itself after someone has talked, and calls onLevel(0 to 1) for how loud it is;
// if nobody talks, onDone gets nothing.
export async function startRecording(onDone, { onLevel, longest = LONGEST } = {}) {
  stopRecording();
  const mine = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream = mine;
  const parts = [];
  const current = new MediaRecorder(mine);
  recorder = current;
  let isSilent = false;
  current.ondataavailable = event => parts.push(event.data);
  current.onstop = () => {
    for (const track of mine.getTracks()) track.stop();
    if (isSilent) { onDone(); return; }
    if (url) URL.revokeObjectURL(url);
    const blob = new Blob(parts, { type: current.mimeType });
    url = URL.createObjectURL(blob);
    onDone(url, blob);
  };
  current.start();
  if (onLevel) watch(mine, onLevel, longest, () => { isSilent = true; });
  else timer = setTimeout(stopRecording, longest);
}

function watch(mine, onLevel, longest, onSilent) {
  context ??= new AudioContext();
  if (context.state !== 'running') context.resume();
  const meter = context.createAnalyser();
  meter.fftSize = 2048;
  context.createMediaStreamSource(mine).connect(meter);
  const wave = new Float32Array(meter.fftSize);
  let room = Infinity; // how loud it is without a voice
  let voice = 0;       // milliseconds
  let quiet = 0;
  let began;
  const start = Date.now();
  watcher = setInterval(() => {
    meter.getFloatTimeDomainData(wave);
    const level = Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length);
    if (level > 0) room = Math.min(room * 1.01, level);
    const isVoice = level > Math.max(LEAST, room * LOUDER);
    onLevel(Math.min(1, level * 8));
    if (isVoice) { voice += LOOK_EVERY; quiet = 0; } else { quiet += LOOK_EVERY; if (voice < VOICE) voice = 0; }
    if (voice >= VOICE) began ??= Date.now();
    if (!began && Date.now() - start > PATIENCE) { onSilent(); stopRecording(); }
    if (began && (quiet >= PAUSE || Date.now() - began > longest)) stopRecording();
  }, LOOK_EVERY);
}
