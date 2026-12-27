"""Makes the sound files in site/audio from site/japanese.json, for the answers that don't have one yet.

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
import sys
from pathlib import Path

import pyopenjtalk
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

from loudness import finish

ROOT = Path(__file__).parent.parent
VOICE = 10005  # a woman's voice, "女声1"
SPEED = 0.85  # 1 is normal speech; a little slower is easier to follow. Delete site/audio to apply a change.
LETTER_LENGTHS = 0.11, 0.13  # seconds, before SPEED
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


def letter_query(voice, written):
    """The voice keeps one pitch for each letter, which sounds like a robot when a letter is said alone.
    People let it fall, so the vowel is made of two short halves, the second one lower."""
    katakana = ''.join(chr(ord(c) + 0x60) for c in kana)
    katakana = SAME_SOUND.get(katakana, katakana)
    vowel = {'a': 'ア', 'i': 'イ', 'u': 'ウ', 'e': 'エ', 'o': 'オ', 'N': 'ン'}[voice.create_audio_query_from_kana(f"{katakana}'", VOICE).accent_phrases[0].moras[0].vowel]
    query = voice.create_audio_query_from_kana(f"{katakana}'{vowel}", VOICE)
    first, second = query.accent_phrases[0].moras
    first.vowel_length, second.vowel_length = LETTER_LENGTHS
    return query


def main(runtime, model):
    data = json.loads((ROOT / 'site/japanese.json').read_text('utf8'))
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
        for written, romaji, *meanings in group['letters']:
            target = folder / file_name(romaji)
            if target.exists():
                continue
            if meanings:
                query = voice.create_audio_query(spelling.get(written, written.replace(' ', '')), VOICE)
            else:
                query = letter_query(voice, written)
            if meanings and sounds_of_speech(query) != sounds_of_romaji(romaji):
                print(f'Check how this is read: {written} ({romaji}) sounds like {sounds_of_speech(query)}')
            query.speed_scale = SPEED
            wave = voice.synthesis(query, VOICE)
            target.write_bytes(finish(wave))


main(*sys.argv[1:])
