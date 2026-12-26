"""Lists the recordings by native Japanese speakers from Kanji alive (https://kanjialive.com, CC BY 4.0) for the words in site/hiragana.json,
and with a second argument, downloads them into site/audio in place of the computer voice.

Needs ffmpeg and ka_data.csv from https://github.com/kanjialive/kanji-data-media (language-data).
Run from the main folder: python3 scripts/recordings.py <ka_data.csv> [download]
"""
import csv
import json
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent.parent
AUDIO = 'https://media.kanjialive.com/examples_audio/audio-mp3/'


def recordings(table):
    """(spelling, reading) → file names. A kanji's files are its name, then _06_a, _06_b… in the order of its examples."""
    found = {}
    with open(table, encoding='utf8') as rows:
        for row in csv.DictReader(rows):
            for letter, (example, _) in zip('abcdefghijkl', json.loads(row['examples'])):
                match = re.fullmatch(r'(.+?)（(.+?)）', example.strip())
                if match:
                    found.setdefault(match.groups(), []).append(f'{row["kname"]}_06_{letter}.mp3')
    return found


def main(table, download=None):
    found = recordings(table)
    lines = (ROOT / 'scripts/spoken.txt').read_text('utf8').splitlines()
    spelling = dict(line.split('=', 1) for line in lines if line)
    data = json.loads((ROOT / 'site/hiragana.json').read_text('utf8'))
    words = [word for group in data['sets'] if group['group'] == 'words' for word in group['letters']]
    for kana, romaji, *_ in words:
        names = found.get((spelling.get(kana), kana), [])
        print(kana, *(names[:1] or ['has no recording']))
        if not names or not download:
            continue
        request = urllib.request.Request(AUDIO + urllib.parse.quote(names[0]), headers={'User-Agent': 'quiz-audio'})
        sound = urllib.request.urlopen(request, timeout=30).read()
        # Without the silence around it, and as loud as the other sounds.
        trim = 'silenceremove=start_periods=1:start_threshold=-45dB'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', '-', '-af',
                        f'{trim},areverse,{trim},areverse,adelay=80,apad=pad_dur=0.12,loudnorm=I=-16:TP=-1.5',
                        '-ac', '1', '-ar', '24000', '-b:a', '64k', str(ROOT / f'site/audio/{romaji}.mp3')], input=sound, check=True)


main(*sys.argv[1:])
