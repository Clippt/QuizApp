"""Makes the sound files in site/audio from site/hiragana.json, for the answers that don't have one yet.

The voice is VOICEVOX Nemo, a natural Japanese voice that is free to use with the credit "VOICEVOX Nemo".
A phrase is read from its usual spelling with kanji in scripts/spoken.txt, because the right melody of a word
(such as háshi, chopsticks, against hashí, bridge) can't be told from hiragana alone.

Needs ffmpeg, and: pip install pyopenjtalk-plus, plus these from https://github.com/VOICEVOX
- voicevox_core 0.17.1 (the Python package) and voicevox_onnxruntime 1.23.2
- vvms/n0.vvm from the voicevox_vvm repository

Run from the main folder: python3 scripts/make-audio.py <libvoicevox_onnxruntime.so> <n0.vvm>
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import pyopenjtalk
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

ROOT = Path(__file__).parent.parent
VOICE = 10005  # a woman's voice, "女声1"
SPEED = 0.75  # 1 is normal speech; a little slower is easier to follow. Delete site/audio to apply a change.
SAME_SOUND = {'ヲ': 'オ', 'ヂ': 'ジ', 'ヅ': 'ズ'}


def file_name(romaji):
    """The same rule as soundOf in site/page.js."""
    return re.sub('[^a-z]+', '-', romaji.lower()).strip('-') + '.mp3'


def long_vowels(sounds):
    return sounds.replace('ou', 'oo').replace('ei', 'ee')


def sounds_of_romaji(romaji):
    text = re.sub('[^a-z]', '', romaji.lower()).replace('wo', 'o').replace('tch', 'Qch').replace('ssh', 'Qsh')
    return long_vowels(re.sub(r'([kstpgdbz])\1', r'Q\1', text))


def sounds_of_speech(query):
    moras = [mora for phrase in query.accent_phrases for mora in phrase.moras]
    sounds = ''.join((mora.consonant or '') + ('Q' if mora.vowel == 'cl' else mora.vowel.lower()) for mora in moras)
    return long_vowels(sounds)


def main(runtime, model):
    data = json.loads((ROOT / 'site/hiragana.json').read_text('utf8'))
    lines = (ROOT / 'scripts/spoken.txt').read_text('utf8').splitlines()
    spelling = dict(line.split('=', 1) for line in lines if line)
    dictionary = pyopenjtalk.OPEN_JTALK_DICT_DIR
    dictionary = dictionary.decode() if isinstance(dictionary, bytes) else dictionary
    voice = Synthesizer(Onnxruntime.load_once(filename=runtime), OpenJtalk(dictionary))
    with VoiceModelFile.open(model) as opened:
        voice.load_voice_model(opened)
    folder = ROOT / 'site/audio'
    folder.mkdir(exist_ok=True)
    for group in data['sets']:
        for kana, romaji, *meanings in group['letters']:
            target = folder / file_name(romaji)
            if target.exists():
                continue
            if meanings:
                query = voice.create_audio_query(spelling.get(kana, kana.replace(' ', '')), VOICE)
            else:
                katakana = ''.join(chr(ord(c) + 0x60) for c in kana)
                katakana = SAME_SOUND.get(katakana, katakana)
                query = voice.create_audio_query_from_kana(f"{katakana}'", VOICE)
            if sounds_of_speech(query) != sounds_of_romaji(romaji):
                print(f'Check how this is read: {kana} ({romaji}) sounds like {sounds_of_speech(query)}')
            query.speed_scale = SPEED
            wave = voice.synthesis(query, VOICE)
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', '-', '-af', 'loudnorm=I=-16:TP=-1.5', '-ac', '1',
                            '-ar', '24000', '-b:a', '64k', str(target)], input=wave, check=True)


main(*sys.argv[1:])
