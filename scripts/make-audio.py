"""Makes the sound files in site/audio from site/hiragana.json, for the answers that don't have one yet.

Needs ffmpeg, and: pip install pyopenjtalk-plus soundfile
Run from the main folder: python3 scripts/make-audio.py
"""
import json
import re
import subprocess
import tempfile
from pathlib import Path

import pyopenjtalk
import soundfile

SITE = Path(__file__).parent.parent / 'site'
SPEED = 0.65  # 1 is normal speech; slower is easier to follow for beginners. Delete site/audio to apply a change.
SPOKEN_AS = {'はいって': '入って'}  # would otherwise be read as は + いって, "waitte"


def file_name(romaji):
    """The same rule as soundOf in site/app.js."""
    return re.sub('[^a-z]+', '-', romaji.lower()).strip('-') + '.mp3'


def spoken(kana, is_phrase):
    """は as a separate word is read "wa". A single letter goes in katakana, which can't be mistaken for that word."""
    if is_phrase:
        return ''.join('わ' if word == 'は' else SPOKEN_AS.get(word, word) for word in kana.split(' '))
    return ''.join(chr(ord(c) + 0x60) for c in kana)


def sounds_of_romaji(romaji):
    text = re.sub('[^a-z]', '', romaji.lower()).replace('wo', 'o')
    text = text.replace('tch', 'Qch')
    text = re.sub(r'([kstpgdbz])\1', r'Q\1', text).replace('ssh', 'Qsh')
    return text.replace('ou', 'oo').replace('ei', 'ee')


def sounds_of_speech(text):
    sounds = pyopenjtalk.g2p(text).replace('pau', '').replace('cl', 'Q').split()
    joined = ''.join(s if s == 'Q' else s.lower() for s in sounds)
    return joined.replace('ou', 'oo').replace('ei', 'ee')


def main():
    data = json.loads((SITE / 'hiragana.json').read_text('utf8'))
    folder = SITE / 'audio'
    folder.mkdir(exist_ok=True)
    for group in data['sets']:
        for kana, romaji, *meanings in group['letters']:
            text = spoken(kana, bool(meanings))
            if sounds_of_speech(text) != sounds_of_romaji(romaji):
                print(f'Check how this is read: {kana} ({romaji}) sounds like {sounds_of_speech(text)}')
            target = folder / file_name(romaji)
            if target.exists():
                continue
            wave, rate = pyopenjtalk.tts(text, speed=SPEED)
            with tempfile.NamedTemporaryFile(suffix='.wav') as wav:
                soundfile.write(wav.name, wave / 32768, rate)
                subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', wav.name, '-af', 'loudnorm=I=-16:TP=-1.5', '-ac', '1',
                                '-ar', '24000', '-b:a', '48k', str(target)], check=True)


main()
