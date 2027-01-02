"""Makes the sound files in site/audio/talk for the conversations in site/talks.json that don't have one yet: what the
other person says, and every answer, so that the learner can hear it first.

Japanese: VOICEVOX Nemo, read from the usual spelling with kanji (the last text of each line). Chinese: Kokoro 82M v1.1-zh
(Apache 2.0), which learned from professional Chinese speakers. Both speak slower by themselves, so nothing is stretched.

Needs ffmpeg, what make-audio.py needs, sherpa-onnx, and kokoro-multi-lang-v1_1 from
https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models

Run from the main folder: python3 scripts/talk-audio.py <libvoicevox_onnxruntime.so> <n0.vvm> <folder of kokoro>
"""
import io
import json
import sys
import wave
from pathlib import Path

import numpy as np

from loudness import finish

ROOT = Path(__file__).parent.parent
SPEED = 0.9
LEARNER = {'japanese': 10003, 'chinese': 'zf_001'}  # for the answers


def sounds():
    """(file name, language, voice, line) of everything that is said. The same names as in site/talk.js."""
    for language, talks in json.loads((ROOT / 'site/talks.json').read_text('utf8')).items():
        for talk in talks:
            yield f"{talk['id']}-again", language, talk['voice'], talk['again']
            for key, line in talk['lines'].items():
                if 'say' in line:
                    yield f"{talk['id']}-{key}", language, talk['voice'], line['say']
                for i, answer in enumerate(line['answers']):
                    if len(answer['say']) > 4:  # not when it has the learner's name
                        yield f"{talk['id']}-{key}-{i}", language, LEARNER[language], answer['say']


def japanese(runtime, model):
    import pyopenjtalk
    from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
    dictionary = pyopenjtalk.OPEN_JTALK_DICT_DIR
    voice = Synthesizer(Onnxruntime.load_once(filename=runtime), OpenJtalk(dictionary.decode() if isinstance(dictionary, bytes) else dictionary))
    with VoiceModelFile.open(model) as opened:
        voice.load_voice_model(opened)

    def speak(line, speaker):
        query = voice.create_audio_query(line[4], int(speaker))
        query.speed_scale = SPEED
        return voice.synthesis(query, int(speaker))
    return speak


def chinese(folder):
    import sherpa_onnx
    folder = Path(folder)
    kokoro = sherpa_onnx.OfflineTtsKokoroModelConfig(
        model=str(folder / 'model.onnx'), voices=str(folder / 'voices.bin'), tokens=str(folder / 'tokens.txt'), data_dir=str(folder / 'espeak-ng-data'),
        lexicon=f"{folder / 'lexicon-us-en.txt'},{folder / 'lexicon-zh.txt'}")
    voice = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=kokoro, num_threads=2)))

    def speak(line, speaker):
        made = voice.generate(line[0], sid=number_of(speaker), speed=SPEED)
        file = io.BytesIO()
        with wave.open(file, 'wb') as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(made.sample_rate)
            out.writeframes((np.clip(made.samples, -1, 1) * 32767).astype('<i2').tobytes())
        return file.getvalue()
    return speak


# The speakers in voices.bin, in order. Their names come from the model.
WOMEN = [1, 2, 3, 4, 5, 6, 7, 8, 17, 18, 19, 21, 22, 23, 24, 26, 27, 28, 32, 36, 38, 39, 40, 42, 43, 44, 46, 47, 48, 49, 51, 59, 60, 67, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 83, 84, 85, 86, 87, 88, 90, 92, 93, 94, 99]
MEN = [9, 10, 11, 12, 13, 14, 15, 16, 20, 25, 29, 30, 31, 33, 34, 35, 37, 41, 45, 50, 52, 53, 54, 55, 56, 57, 58, 61, 62, 63, 64, 65, 66, 68, 69, 80, 81, 82, 89, 91, 95, 96, 97, 98, 100]
NAMES = ['af_maple', 'af_sol', 'bf_vale'] + [f'zf_{n:03}' for n in WOMEN] + [f'zm_{n:03}' for n in MEN]
number_of = NAMES.index


def main(runtime, model, folder):
    target = ROOT / 'site/audio/talk'
    target.mkdir(parents=True, exist_ok=True)
    speakers = {'japanese': japanese(runtime, model), 'chinese': chinese(folder)}
    wanted = list(sounds())
    for name, language, speaker, line in wanted:
        file = target / f'{name}.mp3'
        if not file.exists():
            file.write_bytes(finish(speakers[language](line, speaker)))
    for file in target.glob('*.mp3'):
        if file.stem not in {name for name, *_ in wanted}:
            file.unlink()


if __name__ == '__main__':
    main(*sys.argv[1:])
