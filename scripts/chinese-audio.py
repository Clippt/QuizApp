"""Makes site/audio/zh: every word in site/chinese.json, said by a native speaker of Mandarin.

The recordings are from audio-cmn (https://github.com/hugolpz/audio-cmn, CC BY-SA 4.0): words by Yue Tan, syllables by Chen Wang.
Needs ffmpeg and pip install numpy. Run from the main folder: python3 scripts/chinese-audio.py [all]
Without "all" it only makes the sounds that are missing.
"""
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from functools import cache
from pathlib import Path

import numpy as np

from loudness import finish

ROOT = Path(__file__).parent.parent
FOLDER = ROOT / 'site/audio/zh'
RECORDINGS = 'https://raw.githubusercontent.com/hugolpz/audio-cmn/master/64k/'
PACE = 0.88  # of the speed it was recorded at
RATE = 32000
# Words without a recording, put together from others. :1 and :2 are the first and second syllable of a word, and / leaves out
# the end of a third tone, which only rises again when nothing follows. Letters are syllables on their own.
# Of several ways, these are the ones that site/mandarin.js understood best.
JOINED = {
    '你好': '泥 好', '您好': '您 好', '早上': 'zao3/ shang4', '早上好': 'zao3/ shang4 hao3', '晚上好': '晚上 好', '晚安': '晚饭:1 安',
    '不客气': '不但:1 客气', '很好': 'hen2 hao3', '生日快乐': '生日 快乐', '第一': '第 一', '面条': 'mian4 tiao2', '牛肉': '牛 肉',
    '中国': '中间:1 外国:2', '北京': 'bei3 jing1',
}
# These were clearer at the speed they were recorded at, and these clearer as a syllable of the other speaker.
FULL_PACE = {'耳朵', '面包', '银行', '西瓜', '葡萄', '菜单', '公共汽车', '城市', '请', '短'}
SYLLABLES = set('百冷下做六点坐长远脸九家')
JOINED_PACE = 1.15  # single syllables are said slowly


@cache
def recording(name):
    folder = 'syllabs' if name.isascii() else 'hsk'
    try:
        return urllib.request.urlopen(f'{RECORDINGS}{folder}/cmn-{urllib.parse.quote(name)}.mp3', timeout=30).read()
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        return None


def samples(sound, filters):
    out = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-af', filters, '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'], input=sound, capture_output=True, check=True)
    voice = np.frombuffer(out.stdout, np.float32).copy()
    step = RATE // 100
    levels = np.array([np.sqrt((voice[i:i + step] ** 2).mean()) for i in range(0, len(voice) - step, step)])
    loud = np.flatnonzero(levels > levels.max() * 0.01)
    return voice[max(0, loud[0] - 1) * step:(loud[-1] + 2) * step]


def piece(part):
    """One syllable or word of a joined one, equally loud, without a click at its ends."""
    name, _, which = part.rstrip('/').partition(':')
    voice = samples(recording(name), f'atempo={1 if which else JOINED_PACE}')
    if which:  # cuts where the voice is weakest
        step = RATE // 100
        levels = np.array([np.abs(np.fft.rfft(voice[i:i + 2 * step]))[2:40].sum() for i in range(0, len(voice) - 2 * step, step)])
        first, last = int(len(levels) * 0.25), int(len(levels) * 0.75)
        at = (first + int(levels[first:last].argmin())) * step
        voice = voice[:at] if which == '1' else voice[at:]
    if part.endswith('/'):
        voice = voice[:int(len(voice) * 0.62)]
    start, end = int(0.004 * RATE), int((0.05 if part.endswith('/') else 0.025) * RATE)
    voice[:start] *= np.linspace(0, 1, start)
    voice[-end:] *= np.linspace(1, 0, end)
    return voice * 0.12 / np.sqrt(np.sort(voice ** 2)[-len(voice) // 2:].mean())


def make(word, numbered):
    if word in JOINED:
        joined = np.concatenate([piece(part) for part in JOINED[word].split()])
        wave = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-f', 'wav', '-'], input=joined.tobytes(), capture_output=True, check=True)
        return finish(wave.stdout)
    if word in SYLLABLES:
        return finish(recording(numbered))
    sound = recording(word) or recording(numbered)
    if not sound:
        sys.exit(f'{word} has no recording: add it to JOINED')
    return finish(sound, f'atempo={1 if word in FULL_PACE else PACE}')


def file_name(numbered):
    """The same rule as soundOf in site/page.js."""
    return numbered.replace(' ', '-') + '.mp3'


def main(everything=None):
    FOLDER.mkdir(exist_ok=True)
    done = set()
    data = json.loads((ROOT / 'site/chinese.json').read_text('utf8'))
    for word, _, _, _, numbered in (letter for part in data['sets'] for letter in part['letters']):
        file = FOLDER / file_name(numbered)
        if file.name not in done and (everything or not file.exists()):  # 他 and 她 sound the same
            print(word, numbered, JOINED.get(word, ''), flush=True)
            file.write_bytes(make(word, numbered))
        done.add(file.name)
    for file in FOLDER.glob('*.mp3'):
        if file.name not in done:
            file.unlink()


main(*sys.argv[1:])
