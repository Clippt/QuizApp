"""Makes site/audio/zh: every word in site/chinese.json, said by a native speaker of Mandarin where there is a recording.

The recordings are from audio-cmn (https://github.com/hugolpz/audio-cmn, CC BY-SA 4.0): words by Yue Tan, syllables by Chen Wang.
The other words are made with Kokoro 82M v1.1-zh (Apache 2.0). Needs ffmpeg, pip install sherpa-onnx, and kokoro-multi-lang-v1_1 from
the tts-models release of https://github.com/k2-fsa/sherpa-onnx. Run from the main folder: python3 scripts/chinese-audio.py <folder of kokoro-multi-lang-v1_1>
"""
import io
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
import wave
from pathlib import Path

import numpy as np

from loudness import finish

ROOT = Path(__file__).parent.parent
FOLDER = ROOT / 'site/audio/zh'
RECORDINGS = 'https://raw.githubusercontent.com/hugolpz/audio-cmn/master/'
PACE = 0.88  # of the speed it was recorded at
VOICE, SPEED = 27, 0.85  # of Kokoro: of nine voices, site/mandarin.js understood this one best


def recording(word, numbered):
    names = [f'96k/hsk/cmn-{word}.mp3'] + ([f'64k/syllabs/cmn-{numbered}.mp3'] if len(word) == 1 else [])
    for name in names:
        try:
            return urllib.request.urlopen(RECORDINGS + urllib.parse.quote(name), timeout=30).read()
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
    return None


def kokoro(folder):
    import sherpa_onnx as sherpa

    place = Path(folder)
    model = sherpa.OfflineTtsKokoroModelConfig(
        model=str(place / 'model.onnx'), voices=str(place / 'voices.bin'), tokens=str(place / 'tokens.txt'), lexicon=str(place / 'lexicon-zh.txt'),
        data_dir=str(place / 'espeak-ng-data'), dict_dir=str(place / 'dict'))
    voice = sherpa.OfflineTts(sherpa.OfflineTtsConfig(model=sherpa.OfflineTtsModelConfig(num_threads=2, kokoro=model)))

    def say(word):
        made = voice.generate(word, sid=VOICE, speed=SPEED)
        file = io.BytesIO()
        with wave.open(file, 'wb') as out:
            out.setparams((1, 2, made.sample_rate, 0, 'NONE', ''))
            out.writeframes((np.clip(made.samples, -1, 1) * 32767).astype(np.int16).tobytes())
        return file.getvalue()
    return say


def file_name(numbered):
    """The same rule as soundOf in site/page.js."""
    return numbered.replace(' ', '-') + '.mp3'


def main(folder):
    FOLDER.mkdir(exist_ok=True)
    say, done = kokoro(folder), set()
    data = json.loads((ROOT / 'site/chinese.json').read_text('utf8'))
    for word, _, _, _, numbered in (letter for part in data['sets'] for letter in part['letters']):
        if numbered in done:  # 他 and 她 sound the same
            continue
        done.add(numbered)
        sound = recording(word, numbered)
        print(word, numbered, 'recording' if sound else 'Kokoro', flush=True)
        (FOLDER / file_name(numbered)).write_bytes(finish(sound, f'atempo={PACE}') if sound else finish(say(word)))


main(sys.argv[1])
