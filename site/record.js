// Records someone's voice to play it back to them. The recording stays in this page's memory and is gone with the next one.
const LONGEST = 8000;

let stream;
let recorder;
let timer;
let url;

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);

// Also turns the microphone off, because phones play sound quietly while it's on.
export function stopRecording() {
  clearTimeout(timer);
  if (recorder?.state === 'recording') recorder.stop();
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = undefined;
}

// Calls onDone(url, blob) with the recording when it stops. Throws when the microphone can't be used.
export async function startRecording(onDone) {
  stopRecording();
  const mine = await navigator.mediaDevices.getUserMedia({ audio: true });
  stream = mine;
  const parts = [];
  const current = new MediaRecorder(mine);
  recorder = current;
  current.ondataavailable = event => parts.push(event.data);
  current.onstop = () => {
    for (const track of mine.getTracks()) track.stop();
    if (url) URL.revokeObjectURL(url);
    const blob = new Blob(parts, { type: current.mimeType });
    url = URL.createObjectURL(blob);
    onDone(url, blob);
  };
  current.start();
  timer = setTimeout(stopRecording, LONGEST);
}
