"""Makes site/sounds.bin, the small network with which site/pronounce.js hears Japanese sounds in a recording.

It learns from letters, made-up words and the app's own phrases, spoken by all nine VOICEVOX Nemo voices, and from letters
and made-up words in the Indonesian of eSpeak NG: Indonesians round their lips for u, which someone who only knows Japanese
hears as o. Voices made from recordings of people who do the same (SVOX Pico, Festival, MBROLA) keep that from being tied to eSpeak's
mechanical sound. Real people say sentences in Indonesian and Japanese (FLEURS, CC BY 4.0), cut into short parts. All are changed at random to sound like other people, rooms and microphones. The recordings of real people from recordings.py are not
used for learning, so they show how well it works for a voice that it doesn't know.

Run from the main folder. Making the sounds needs the same as make-audio.py; learning needs: pip install jax optax scipy
  python3 scripts/train-sounds.py speak <folder> <minutes> <libvoicevox_onnxruntime.so> <n0.vvm>
  python3 scripts/train-sounds.py indonesian <folder> <minutes>   (needs espeak-ng)
  python3 scripts/train-sounds.py people <folder> 0              (needs pico2wave, and festival and mbrola with their voices)
  python3 scripts/train-sounds.py sentences <folder> 0 <id_id> <ja_jp>  (unpacked from storage.googleapis.com/xtreme_translations/FLEURS102; needs scipy, pyopenjtalk; set OMP_NUM_THREADS=1)
  python3 scripts/train-sounds.py examples <folder> <how many> <examples>  (needs onnxruntime; set OMP_NUM_THREADS=1)
  python3 scripts/train-sounds.py learn <examples> <minutes> [more]  (more: go on from the site/sounds.bin that is there)
"""
import json
import random
import re
import struct
import subprocess
import sys
import time
from collections import deque
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).parent.parent
SOUNDS = 'a i u e o N cl k ky g gy s sh z j t ch ts d n ny h hy f b by p py m my r ry y w'.split()
SAME_SOUND = {'ヲ': 'オ', 'ヂ': 'ジ', 'ヅ': 'ズ', 'ヂャ': 'ジャ', 'ヂュ': 'ジュ', 'ヂョ': 'ジョ'}
MADE_AT = 24000

# These have to be the same in site/pronounce.js.
RATE, SIZE, STEP, WINDOW, BANDS = 16000, 512, 160, 400, 40
DILATIONS = [1, 1, 2, 2, 3, 1, 1]
WIDTH = 160


def speak(folder, minutes, runtime, model):
    import pyopenjtalk
    from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

    dictionary = pyopenjtalk.OPEN_JTALK_DICT_DIR
    dictionary = dictionary.decode() if isinstance(dictionary, bytes) else dictionary
    voice = Synthesizer(Onnxruntime.load_once(filename=runtime), OpenJtalk(dictionary))
    with VoiceModelFile.open(model) as opened:
        voice.load_voice_model(opened)
        voices = [style.id for person in opened.metas for style in person.styles]
    data = json.loads((ROOT / 'site/japanese.json').read_text('utf8'))
    lines = (ROOT / 'scripts/spoken.txt').read_text('utf8').splitlines()
    spelling = dict(line.split('=', 1) for line in lines if line)
    katakana = [''.join(chr(ord(c) + 0x60) for c in kana) for part in data['sets'] if part['group'] == 'letters' for kana, *_ in part['letters']]
    letters = sorted({SAME_SOUND.get(letter, letter) for letter in katakana})
    phrases = [kana for part in data['sets'] if part['group'] != 'letters' for kana, *_ in part['letters']]

    waves, spoken = [], []
    end = time.time() + minutes * 60
    while time.time() < end:
        person = random.choice(voices)
        kind = random.random()
        if kind < 0.2:
            phrase = random.choice(phrases)
            query = voice.create_audio_query(spelling.get(phrase, phrase.replace(' ', '')), person)
        else:
            made_up = [random.choice(letters) for _ in range(1 if kind > 0.45 else random.randint(2, 4))]
            if len(made_up) > 1 and made_up[0] == 'ン':
                made_up[0] = 'カ'
            if len(made_up) > 2 and made_up[2][0] in 'カキクケコサシスセソタチツテトパピプペポ' and random.random() < 0.2:
                made_up[1] = 'ッ'
            made_up[random.randrange(len(made_up))] += "'"  # where the pitch falls
            query = voice.create_audio_query_from_kana(''.join(made_up), person)
        query.speed_scale = random.uniform(0.6, 1.15)
        query.pitch_scale = random.uniform(-0.06, 0.06)
        query.intonation_scale = random.uniform(0.5, 1.3)
        wave = voice.synthesis(query, person)
        waves.append(np.frombuffer(wave[44:], np.int16))
        moras = [mora for phrase in query.accent_phrases for mora in phrase.moras]
        spoken.append((person, [sound for mora in moras for sound in (mora.consonant, mora.vowel) if sound]))
    keep(folder, waves, spoken)


def keep(folder, waves, spoken, name=None, rate=MADE_AT):
    name = Path(folder) / (name or f'{int(time.time())}')
    name.parent.mkdir(exist_ok=True, parents=True)
    np.savez(name.with_suffix('.npz'), x=np.concatenate(waves), n=[len(wave) for wave in waves], rate=rate)
    name.with_suffix('.json').write_text(json.dumps(spoken))
    print(len(waves), 'sounds')


# Voices of eSpeak NG. f4, m3 and klatt2 are left out, to test with.
INDONESIANS = 'm1 m2 m4 m5 m6 m7 m8 f1 f2 f3 f5 klatt klatt3 klatt4 Alex Andy Annie Denis Gene Hugo Lee Mario Michael belinda linda steph'.split()
VOWELS = {'a': 'a', 'i': 'i', 'u': 'u', 'e': '\u00e9', 'o': 'o'}
SPELLINGS = {'sh': 'sy', 'ch': 'c'}


def indonesian(folder, minutes):
    """The same letters, read by Indonesian voices."""
    data = json.loads((ROOT / 'site/japanese.json').read_text('utf8'))
    letters = [romaji for part in data['sets'] if part['group'] == 'letters' for _, romaji, *_ in part['letters'] if romaji != 'n']
    waves, spoken = [], []
    end = time.time() + minutes * 60

    def say(_):
        if time.time() > end:
            return None
        made_up = random.choices(letters, k=1 if random.random() < 0.7 else random.randint(2, 3))
        sounds, text = [], ''
        for romaji in made_up:
            consonant, vowel = '' if romaji == 'wo' else romaji[:-1], romaji[-1]
            sounds += [sound for sound in (consonant, vowel) if sound]
            text += SPELLINGS.get(consonant, consonant) + VOWELS[vowel]
        made = subprocess.run(['espeak-ng', '-v', f'id+{random.choice(INDONESIANS)}', '-s', str(random.randint(90, 170)),
                               '-p', str(random.randint(25, 75)), '--stdout', text], capture_output=True).stdout
        wave = np.frombuffer(made[44:], np.int16).astype(np.float32)
        if len(wave) < 2000 or np.abs(wave).max() < 500:
            return None
        return np.interp(np.arange(0, len(wave) - 1, 22050 / MADE_AT), np.arange(len(wave)), wave).astype(np.int16), sounds

    with ThreadPoolExecutor(4) as workers:
        while time.time() < end:
            for one in workers.map(say, range(400)):
                if one:
                    waves.append(one[0])
                    spoken.append(('indonesian', one[1]))
    keep(folder, waves, spoken)


# Voices cut from recordings of real people whose u is as round as in Indonesian: SVOX Pico, and diphone voices of Festival.
# For each: how to write the sounds that its language has.
SAMPA = {'': '', 'k': 'k', 'g': 'g', 's': 's', 't': 't', 'd': 'd', 'n': 'n', 'f': 'f', 'b': 'b', 'p': 'p', 'm': 'm'}
PICO = {
    'es-ES': SAMPA | {'ch': 'tS', 'ny': 'J', 'r': '4', 'y': 'j', 'w': 'w', 'ky': 'kj', 'by': 'bj', 'py': 'pj', 'my': 'mj'},
    'it-IT': SAMPA | {'sh': 'S', 'ch': 'tS', 'ts': 'ts', 'j': 'dZ', 'z': 'dz', 'ny': 'J', 'r': 'r', 'y': 'j', 'w': 'w', 'ky': 'kj', 'by': 'bj', 'py': 'pj', 'my': 'mj'},
    'de-DE': SAMPA | {'sh': 'S', 'ch': 'tS', 'ts': 'ts', 'h': 'h', 'y': 'j'},
    'fr-FR': SAMPA | {'sh': 'S', 'j': 'Z', 'z': 'z', 'ny': 'J', 'y': 'j', 'w': 'w'},
}
PLAIN = {one: one for one in ['', 't', 'd', 'n', 'b', 'p', 'm', 'r', 's']}
ITALIAN = PLAIN | {'f': 'f', 'k': 'c', 'g': 'g', 'sh': 'sci', 'ch': 'ci', 'j': 'gi', 'ny': 'gn', 'ts': 'z'}
FINNISH = PLAIN | {'k': 'k', 'g': 'g', 'h': 'h', 'y': 'j', 'f': 'f'}
SPANISH = PLAIN | {'k': 'k', 'f': 'f', 'ch': 'ch', 'ny': 'ñ'}
FESTIVAL = {'lp_diphone': ITALIAN, 'el_diphone': SPANISH, 'suo_fi_lj_diphone': FINNISH, 'hy_fi_mv_diphone': FINNISH}  # pc_diphone is left out, to test with


# Diphone voices of MBROLA, made for free use that isn't sold. id1 is Indonesian and ma1 Malay, so they count more.
MBROLA = 'id1 id1 id1 id1 id1 id1 ma1 ma1 ma1 es1 es2 es3 es4 mx1 mx2 vz1 it1 it3 it4 ro1 tr1 tr2 cr1 pl1 gr2 la1 br1 br3 lt1 hu1 de6 de7 ee1 in1 tl1'.split()
PHONEMES = SAMPA | {'sh': 'S', 'ch': 'tS', 'j': 'dZ', 'ts': 'ts', 'z': 'z', 'h': 'h', 'ny': 'n^', 'r': 'r', 'y': 'j', 'w': 'w'}


def italian(consonant, vowel):
    if vowel in 'ie' and consonant in ('k', 'g'):
        return {'k': 'ch', 'g': 'gh'}[consonant] + vowel
    return ITALIAN[consonant].removesuffix('i' if vowel in 'ie' else ' ') + vowel


def people(folder):
    """The same letters and short made-up words, by voices made from recordings of people."""
    made = Path(folder) / 'people'
    made.mkdir(exist_ok=True, parents=True)
    jobs = []
    for language, spell in PICO.items():
        for consonant, vowel in [(c, v) for c in spell for v in 'aiueo'] * 4:
            sounds = [consonant, vowel]
            text = spell[consonant] + vowel
            if random.random() < 0.3:
                more, end = random.choice(list(spell)), random.choice('aiueo')
                sounds += [more, end]
                text += spell[more] + end
            text = f'<pitch level="{random.randint(75, 135)}"><speed level="{random.randint(70, 125)}"><phoneme alphabet="xsampa" ph="{text}"/></speed></pitch>'
            jobs.append((language, [sound for sound in sounds if sound], text, made / f'{len(jobs)}.wav'))
    with ThreadPoolExecutor(4) as workers:
        list(workers.map(lambda job: subprocess.run(['pico2wave', '-l', job[0], '-w', job[3], job[2]], capture_output=True), jobs))
    for name, spell in FESTIVAL.items():
        lines = [f'(voice_{name})']
        for consonant, vowel in [(c, v) for c in spell for v in 'aiueo'] * 4:
            text = italian(consonant, vowel) if spell is ITALIAN else spell[consonant] + vowel
            jobs.append((name, [sound for sound in (consonant, vowel) if sound], text, made / f'{len(jobs)}.wav'))
            lines.append(f"(Parameter.set 'Duration_Stretch {random.uniform(0.9, 1.6):.2f})")
            lines.append(f'(unwind-protect (utt.save.wave (utt.synth (Utterance Text "{text}")) "{jobs[-1][3]}"))')
        script = made / f'{name}.scm'
        script.write_text('\n'.join(lines), 'latin-1')
        subprocess.run(['festival', '-b', script], capture_output=True)
    for name in MBROLA:
        for consonant, vowel in [(c, v) for c in PHONEMES for v in 'aiueo'] * 3:
            jobs.append((name, [sound for sound in (consonant, vowel) if sound], f'[[{PHONEMES[consonant]}{vowel}]]', made / f'{len(jobs)}.wav'))

    def mbrola(job):
        done = subprocess.run(['espeak-ng', '-v', f'mb/mb-{job[0]}', '-s', str(random.randint(80, 150)), '-p', str(random.randint(30, 70)),
                               '-w', job[3], job[2]], capture_output=True, text=True, errors='replace')
        if done.stderr.strip():  # this voice doesn't have that pair of sounds
            job[3].unlink(missing_ok=True)

    with ThreadPoolExecutor(4) as workers:
        list(workers.map(mbrola, [job for job in jobs if job[0] in MBROLA]))
    waves, spoken, missing = [], [], {}
    for person, sounds, text, file in jobs:
        sound = subprocess.run(['ffmpeg', '-v', 'error', '-i', file, '-ac', '1', '-ar', str(MADE_AT), '-f', 's16le', '-'], capture_output=True).stdout
        wave = np.frombuffer(sound, np.int16)
        if len(wave) < MADE_AT / 20 or np.abs(wave).max() < 300:
            missing[person] = missing.get(person, 0) + 1
            continue
        waves.append(wave)
        spoken.append(('people', sounds))
    keep(folder, waves, spoken)
    print('not made:', missing)


INDONESIAN = {'ng': 'N', 'ny': 'ny', 'sy': 'sh', 'kh': 'h', 'c': 'ch', 'v': 'f', 'q': 'k', 'x': 'k s', 'l': 'r'}


def sounds_of_word(word):
    """An Indonesian word, which is written almost as it is said, in the sounds of Japanese."""
    found = [part for letter in re.findall('ng|ny|sy|kh|[a-z]', word) for part in INDONESIAN.get(letter, letter).split()]
    return [sound for i, sound in enumerate(found) if i == 0 or sound != found[i - 1]]


def texts(folder, part='train'):
    """Every sentence in FLEURS (https://huggingface.co/datasets/google/fleurs, CC BY 4.0) that can be read: (file, words)."""
    for line in (Path(folder) / f'{part}.tsv').read_text('utf8').splitlines():
        _, file, raw, plain, *_ = line.split('\t')
        if re.search('[0-9]', raw):
            continue
        if 'ja' not in Path(folder).name:
            words = [sounds_of_word(word) for word in plain.split()]
        else:
            import pyopenjtalk
            words = [part.split() for part in pyopenjtalk.g2p(raw).split('pau')]
        yield Path(folder) / 'audio' / part / file, [word for word in words if word]


def hear_plainly(net, seen, noticed):
    """The network of site/pronounce.js, in numpy."""
    normal = lambda x: (x - x.mean(-1, keepdims=True)) / np.sqrt(x.var(-1, keepdims=True) + 1e-5)
    rows = len(seen) // 2
    wide = np.pad(seen, ((2, 4), (0, 0)))
    state = np.maximum(0, sum(wide[k:k + rows * 2:2] @ net['in'][k] for k in range(5)) + net['inb']) + noticed.repeat(2, 0)[:rows] @ net['no']
    for i, dilation in enumerate(DILATIONS):
        wide = np.pad(state, ((4 * dilation, 4 * dilation), (0, 0)))
        around = sum(wide[k * dilation:k * dilation + rows] * net[f'd{i}'][k] for k in range(9))
        state = state + np.maximum(0, normal(around) * net[f'g{i}'] + net[f'b{i}']) @ net[f'p{i}']
    out = np.maximum(0, normal(state)) @ net['out'] + net['outb']
    return out - np.log(np.exp(out - out.max(1, keepdims=True)).sum(1, keepdims=True)) - out.max(1, keepdims=True)


def align(heard, wanted):
    """The row (20 ms) in which each sound begins and ends, and how well it fits."""
    path = np.array([0] + [one for sound in wanted for one in (sound, 0)])
    fits = heard[:, path]
    best = np.full(len(path), -np.inf)
    best[:2] = fits[0, :2]
    steps = np.zeros(fits.shape, np.int8)
    skip = np.zeros(len(path), bool)
    skip[3::2] = path[3::2] != path[1:-2:2]
    for row in range(1, len(fits)):
        ways = np.stack([best, np.r_[-np.inf, best[:-1]], np.where(skip, np.r_[-np.inf, -np.inf, best[:-2]], -np.inf)])
        steps[row] = ways.argmax(0)
        best = ways.max(0) + fits[row]
    at = len(path) - 1 if best[-1] > best[-2] else len(path) - 2
    places = [[None, None, 0] for _ in wanted]
    for row in range(len(fits) - 1, -1, -1):
        if at % 2:
            place = places[at // 2]
            place[0] = row
            place[1] = row if place[1] is None else place[1]
            place[2] = min(place[2], fits[row, at])
        at -= int(steps[row, at])
    return places


def slower(part):
    """As slow as someone says a single syllable, fading out at its end."""
    part = part.copy()
    part[-480:] *= np.linspace(1, 0, len(part[-480:]))
    made = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', f'atempo={random.uniform(0.5, 0.85):.2f}',
                           '-f', 'f32le', '-'], input=part.tobytes(), capture_output=True).stdout
    return np.frombuffer(made, np.float32)


def syllables_in(flat, places, wave):
    """Some syllables from the middle of a sentence. Those with u and o are rarer and harder, so they go first."""
    found = []
    for i in range(1, len(flat) - 2):
        consonant, vowel, after = flat[i:i + 3]
        if consonant in 'aiueoN' or consonant == 'cl' or vowel not in 'aiueo' or after in 'aiueo':
            continue
        if min(places[i][2], places[i + 1][2]) < -5:  # u may have been heard as o
            continue
        start = max(places[i - 1][1] + 1, places[i][0] - 5)
        stop = places[i + 2][0] - 1
        if 5 <= stop - start <= 30:
            found.append((vowel not in 'uo', random.random(), flat[i:i + 2], start, stop))
    return [(sounds, slower(wave[start * 320:stop * 320])) for *_, sounds, start, stop in sorted(found)[:7]]


def pieces(job):
    """Cuts the recording of a sentence where the speaker pauses: whole parts, and the first syllable after a pause, said slower."""
    from scipy.io import wavfile

    file, words = job
    numbers = {sound: i + 1 for i, sound in enumerate(SOUNDS)}
    words = [[sound.lower() if sound in 'AIUEO' else sound for sound in word] for word in words]
    if any(sound not in numbers for word in words for sound in word):
        return []
    wave = wavfile.read(file)[1].astype(np.float32)
    wave /= np.abs(wave).max() + 1e-9
    net = pieces.net = getattr(pieces, 'net', None) or known()
    flat = [sound for word in words for sound in word]
    heard = hear_plainly(net, picture(wave), notice(wave))
    if len(heard) < 2 * len(flat):
        return []
    places = align(heard, [numbers[sound] for sound in flat])
    if any(place[0] is None for place in places):
        return []
    levels = np.sqrt((wave[:len(wave) // 320 * 320].reshape(-1, 320) ** 2).mean(1))
    still = levels < np.percentile(levels, 90) * 10 ** (-22 / 20)
    cuts, at = [(0, 0)], 0  # (sound, row)
    for word in words[:-1]:
        at += len(word)
        rows = np.arange(places[at - 1][1] + 1, places[at][0] + 1)
        rows = rows[(rows < len(still))]
        if still[rows].sum() >= 3:
            quiet = rows[still[rows]]
            cuts.append((at, int(quiet[len(quiet) // 2])))
    cuts.append((len(flat), len(levels)))
    made = []
    for (first, start), (last, end) in zip(cuts, cuts[1:]):
        fits = [max(place[2], -12) for place in places[first:last]]
        if np.mean(fits) < -6 or last - first < 2:
            continue
        if end - start <= 230:
            made.append((flat[first:last], wave[start * 320:end * 320]))
        if first == cuts[0][0]:
            made += syllables_in(flat, places, wave)
        size = 1 if flat[first] in 'aiueo' else 2
        if flat[first + size - 1] in 'aiueo' and min(fits[:size]) > -3 and last > first + size and flat[first + size] not in 'aiueoN':
            stop = places[first + size][0] - 1  # just before the next consonant
            if stop - places[first + size - 1][0] >= 2:
                made.append((flat[first:first + size], slower(wave[start * 320:stop * 320 + 160])))
    return [(sounds, (np.clip(one, -1, 1) * 32767).astype(np.int16)) for sounds, one in made if len(one) > RATE / 10]


def known():
    data = (ROOT / 'site/sounds.bin').read_bytes()
    shapes = {name: (-1, WIDTH) for name in 'dp'} | {'i': (5, BANDS, WIDTH), 'o': (WIDTH, len(SOUNDS) + 1)}
    length = struct.unpack('<I', data[:4])[0]
    numbers, at, net = np.frombuffer(data[4 + length:], np.int8), 0, {}
    for one in json.loads(data[4:4 + length])['tensors']:
        rows = numbers[at:at + one['size']].reshape(-1, len(one['rows'])).astype(np.float32) * np.array(one['rows'], np.float32)
        at += one['size']
        name = one['name']
        net[name] = rows.reshape(shapes['i']) if name == 'in' else rows[0] if name.endswith('b') or name[0] in 'bg' else rows
    return net


def sentences(folder, minutes, *sources):
    """Real people: sentences from FLEURS in Indonesian and Japanese, cut into parts."""
    for source in sources:
        jobs = list(texts(source))
        with ProcessPoolExecutor(4) as workers:
            found = [one for some in workers.map(pieces, jobs, chunksize=20) for one in some]
        random.shuffle(found)
        keep(folder, [wave for _, wave in found], [('sentences', sounds) for sounds, _ in found], Path(source).name, RATE)
        print(source, 'syllables', sum(len(sounds) < 3 for sounds, _ in found), 'minutes', sum(len(wave) for _, wave in found) / RATE / 60)


def load(folder):
    """(person, sounds as numbers, samples) for everything that was made."""
    numbers = {sound: i + 1 for i, sound in enumerate(SOUNDS)}
    found = []
    for file in sorted(Path(folder).glob('*.npz')):
        made = np.load(file)
        samples, start = made['x'], 0
        rate = int(made['rate']) if 'rate' in made else MADE_AT
        for length, (person, sounds) in zip(made['n'], json.loads(file.with_suffix('.json').read_text())):
            wave = samples[start:start + length].astype(np.float32) / 32768
            start += length
            sounds = [sound.lower() if sound in 'AIUEO' else sound for sound in sounds if sound != 'pau']  # a capital is a whispered vowel
            if any(sound not in numbers for sound in sounds):
                continue
            if rate != RATE:
                smooth = np.convolve(wave, np.ones(2) / 2, 'same')
                wave = np.interp(np.arange(0, len(wave) - 1, rate / RATE), np.arange(len(wave)), smooth).astype(np.float32)
            loud = np.flatnonzero(np.abs(wave) > np.abs(wave).max() * 0.01)
            found.append((person, [numbers[sound] for sound in sounds], wave[max(0, loud[0] - 400):loud[-1] + 800]))
    return found


def mel_bands():
    hertz = 700 * (np.exp(np.linspace(1127 * np.log(1 + 80 / 700), 1127 * np.log(1 + 7600 / 700), BANDS + 2) / 1127) - 1)
    bins = np.fft.rfftfreq(SIZE, 1 / RATE)
    up = (bins - hertz[:-2, None]) / (hertz[1:-1] - hertz[:-2])[:, None]
    down = (hertz[2:, None] - bins) / (hertz[2:] - hertz[1:-1])[:, None]
    return np.maximum(0, np.minimum(up, down)).astype(np.float32).T


MEL = mel_bands()
HANN = np.hanning(WINDOW + 1)[:-1].astype(np.float32)


def picture(wave):
    """How loud each band is, every 10 ms. The same as picture() in site/pronounce.js."""
    wave = np.pad(wave, (0, max(0, WINDOW - len(wave))))
    frames = np.arange(1 + (len(wave) - WINDOW) // STEP)[:, None] * STEP + np.arange(WINDOW)
    energy = np.abs(np.fft.rfft((wave[frames] * HANN).astype(np.float32), SIZE)) ** 2 @ MEL
    logs = np.log(energy + 1e-6 * max(1e-9, energy.max()) + 1e-12)
    levels = logs.mean(1)
    means = logs[levels > np.percentile(levels, 95) - 4.5].mean(0)
    return ((logs - means / 2 - means.mean() / 2) / 3).astype(np.float32)


def speech(wave):
    """Leaves out the silence before and after. The same as speech() in site/pronounce.js."""
    levels = np.sqrt((wave[:len(wave) // STEP * STEP].reshape(-1, STEP) ** 2).mean(1))
    loud = np.flatnonzero(levels > levels.max() * 10 ** (-25 / 20))
    return wave[max(0, loud[0] - 12) * STEP:(loud[-1] + 13) * STEP]


# The encoder of the Chinese network in site/mandarin learned from many real people, so what it notices helps with Japanese as well.
NOTICED = 320  # numbers for every 40 ms


def fine_picture():
    """The bands for the encoder: the same as picture() in site/mandarin.js."""
    mel = lambda hertz: 1127 * np.log(1 + hertz / 700)
    width = (mel(7600) - mel(20)) / 81
    place = (mel(np.arange(SIZE // 2) * RATE / SIZE) - mel(20))[:, None] / width - np.arange(80)
    return np.maximum(0, np.minimum(place, 2 - place))


FINE = fine_picture()
FINE_SHAPE = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(WINDOW) / (WINDOW - 1))) ** 0.85


def notice(wave):
    """What the encoder notices: a row for every 40 ms. The same as notice() in site/mandarin.js."""
    ear = notice.ear = getattr(notice, 'ear', None) or open_encoder()
    session, empty = ear
    rows = -(-len(wave) // (4 * STEP))
    padded = np.concatenate([np.zeros(8 * 4 * STEP), wave, np.zeros(RATE)])
    count = (len(padded) + STEP // 2) // STEP
    padded = np.pad(padded, (WINDOW // 2 - STEP // 2, WINDOW))
    frames = padded[np.arange(count)[:, None] * STEP + np.arange(WINDOW)]
    frames = frames - frames.mean(1, keepdims=True)
    frames = (frames - 0.97 * np.concatenate([frames[:, :1], frames[:, :-1]], 1)) * FINE_SHAPE
    seen = np.log(np.maximum(np.abs(np.fft.rfft(frames, SIZE))[:, :SIZE // 2] ** 2 @ FINE, 1.1920929e-7)).astype(np.float32)
    memory, found = empty, []
    names = list(empty)
    for start in range(0, count - 45 + 1, 32):
        out = session.run(['encoder_out'] + [f'new_{name}' for name in names], {'x': seen[None, start:start + 45], **memory})
        found.append(out[0].reshape(-1, NOTICED))
        memory = dict(zip(names, out[1:]))
        if len(found) * 8 >= rows + 8:
            break
    return np.concatenate(found)[8:8 + rows]


def open_encoder():
    import onnxruntime

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    session = onnxruntime.InferenceSession(str(ROOT / 'site/mandarin/encoder.onnx'), options)
    shapes = {one.name: [size if isinstance(size, int) else 1 for size in one.shape] for one in session.get_inputs()}
    kinds = {one.name: np.int64 if 'int64' in one.type else np.float32 for one in session.get_inputs()}
    return session, {name: np.zeros(shape, kinds[name]) for name, shape in shapes.items() if name != 'x'}


def clicked(wave, chance):
    """With the click of a mouse, or a few, somewhere around the voice."""
    for _ in range(chance.integers(1, 4)):
        length = int(chance.uniform(0.003, 0.02) * RATE)
        at = chance.integers(0, max(1, len(wave) - length))
        ring = np.sin(2 * np.pi * chance.uniform(500, 5000) * np.arange(length) / RATE) + chance.standard_normal(length)
        wave[at:at + length] += (np.abs(wave).max() * chance.uniform(0.05, 0.8) * ring * np.exp(-4 * np.arange(length) / length))[:len(wave) - at]
    return wave


def another(wave, chance):
    """The same sound from another person, room and microphone."""
    from scipy.fft import irfft, next_fast_len, rfft
    from scipy.signal import oaconvolve

    noise = lambda length: chance.standard_normal(length, dtype=np.float32)
    wave = np.interp(np.arange(0, len(wave) - 1, chance.uniform(0.87, 1.16)), np.arange(len(wave)), wave).astype(np.float32)
    if chance.random() < 0.6:
        length = int(chance.uniform(0.05, 0.35) * RATE)
        echo = noise(length) * np.exp(-6.9 * np.arange(length, dtype=np.float32) / length)
        echo *= chance.uniform(0.02, 0.25) / np.sqrt((echo ** 2).sum())
        echo[0] = 1
        wave = oaconvolve(wave, echo)
    wave = np.pad(wave, [int(chance.uniform(0, 0.8 if len(wave) < RATE else 0.4) * RATE) for _ in range(2)])
    size = next_fast_len(len(wave), True)
    parts = rfft(np.pad(wave, (0, size - len(wave))))
    place = np.linspace(0, 1, len(parts))
    lowest = max(chance.uniform(0, 250) / (RATE / 2), 1e-3)
    decibels = np.interp(place, np.linspace(0, 1, 8), chance.normal(0, 4, 8)) - 30 * np.clip((lowest - place) / lowest, 0, 1)
    wave = irfft(parts * 10 ** (decibels / 20), size)
    hiss = irfft(rfft(noise(size)) * np.maximum(np.arange(len(parts)), 20.0) ** -chance.uniform(0, 0.8), size)
    wave = wave + hiss * np.sqrt((wave ** 2).mean() / (hiss ** 2).mean()) * 10 ** (-chance.uniform(8, 45) / 20)
    if chance.random() < 0.1:
        wave = clicked(wave, chance)
    kind = chance.random()  # the app leaves the silence out, but a click of the mouse can keep it in
    if kind < 0.7:
        wave = speech(wave)
    elif kind < 0.85:
        wave = np.pad(wave, [int(chance.uniform(0, 0.3) * RATE) for _ in range(2)])
    return wave.astype(np.float32)


POOLS = {'short': 0.24, 'indonesian': 0.06, 'people': 0.16, 'syllables': 0.34, 'long': 0.08, 'parts': 0.12}


def example(job):
    wave, seed = job
    wave = another(wave, np.random.default_rng(seed))
    return picture(wave).astype(np.float16), notice(wave).astype(np.float16)


def examples(folder, count, out):
    """Changes sounds at random and keeps what is seen and noticed in them, as noticing takes too long while learning."""
    chance = np.random.default_rng(int(time.time()))
    made = load(folder)
    of = lambda *names: [one for one in made if one[0] in names]
    voices = [one for one in made if one[0] not in ('indonesian', 'people', 'sentences')]
    pools = {
        'short': [one for one in voices if len(one[2]) < 1.5 * RATE], 'long': [one for one in voices if 1.1 * RATE <= len(one[2]) < 3.6 * RATE],
        'indonesian': of('indonesian'), 'people': of('people'),
        'syllables': [one for one in of('sentences') if len(one[2]) < 1.5 * RATE and len(one[1]) <= 8],
        'parts': [one for one in of('sentences') if 1.1 * RATE <= len(one[2]) < 3.6 * RATE],
    }
    print({name: len(pool) for name, pool in pools.items()}, flush=True)
    picked = []
    for name, share in POOLS.items():
        picked += [pools[name][i] for i in chance.integers(0, len(pools[name]), int(count * share))]
    chance.shuffle(picked := np.array(picked, object))
    with ProcessPoolExecutor(4) as workers:
        found = list(workers.map(example, [(wave, int(seed)) for (_, _, wave), seed in zip(picked, chance.integers(0, 2 ** 60, len(picked)))], chunksize=50))
    Path(out).mkdir(exist_ok=True, parents=True)
    np.savez(Path(out) / f'{int(time.time())}.npz', seen=np.concatenate([seen for seen, _ in found]), noticed=np.concatenate([noticed for _, noticed in found]),
             n=[(len(seen), len(noticed), len(sounds)) for (seen, noticed), (_, sounds, _) in zip(found, picked)], sounds=np.concatenate([sounds for _, sounds, _ in picked]))
    print(len(found), 'examples', flush=True)


def learn(folder, minutes, more=None):
    """folder is where examples() put them."""
    import jax
    import jax.numpy as jnp
    import optax

    def first(key):
        keys = iter(jax.random.split(key, 60))
        some = lambda shape, inputs: jax.random.normal(next(keys), shape) * np.sqrt(2 / inputs)
        net = {'in': some((5, BANDS, WIDTH), 5 * BANDS), 'inb': jnp.zeros(WIDTH), 'no': some((NOTICED, WIDTH), NOTICED) * 0.3}
        for i in range(len(DILATIONS)):
            net |= {f'd{i}': some((9, WIDTH), 9), f'p{i}': some((WIDTH, WIDTH), WIDTH), f'b{i}': jnp.zeros(WIDTH), f'g{i}': jnp.ones(WIDTH)}
        return net | {'out': some((WIDTH, len(SOUNDS) + 1), WIDTH * 4), 'outb': jnp.zeros(len(SOUNDS) + 1)}

    normal = lambda x: (x - x.mean(-1, keepdims=True)) / jnp.sqrt(x.var(-1, keepdims=True) + 1e-5)

    def hear(net, seen, noticed, key):
        state = jax.lax.conv_general_dilated(seen, net['in'], (2,), [(2, 2)], dimension_numbers=('NWC', 'WIO', 'NWC'))
        rows = state.shape[1]
        state = jax.nn.relu(state + net['inb']) + jnp.repeat(noticed, 2, 1)[:, :rows] @ net['no']
        for i, dilation in enumerate(DILATIONS):
            wide = jnp.pad(state, ((0, 0), (4 * dilation, 4 * dilation), (0, 0)))
            around = sum(wide[:, k * dilation:k * dilation + rows] * net[f'd{i}'][k] for k in range(9))
            change = jax.nn.relu(normal(around) * net[f'g{i}'] + net[f'b{i}']) @ net[f'p{i}']
            state += change * jax.random.bernoulli(jax.random.fold_in(key, i), 0.9, change.shape) / 0.9
        return jax.nn.relu(normal(state)) @ net['out'] + net['outb']

    def loss(net, seen, noticed, lengths, wanted, amounts, key):
        heard = hear(net, seen, noticed, key)
        beyond = lambda count, ends: (jnp.arange(count) >= ends[:, None]).astype(jnp.float32)
        return (optax.ctc_loss(heard, beyond(heard.shape[1], lengths), wanted, beyond(wanted.shape[1], amounts)) / amounts).mean()

    optimizer = optax.chain(optax.clip_by_global_norm(1.0), optax.inject_hyperparams(optax.adamw)(learning_rate=1e-3, weight_decay=1e-3))

    @jax.jit
    def step(net, state, rate, *batch):
        state[1].hyperparams['learning_rate'] = rate
        value, change = jax.value_and_grad(loss)(net, *batch)
        change, state = optimizer.update(change, state, net)
        return optax.apply_updates(net, change), state, value

    files = [np.load(file) for file in sorted(Path(folder).glob('*.npz'))]
    seen_all, noticed_all, sounds_all = (np.concatenate([file[name] for file in files]) for name in ('seen', 'noticed', 'sounds'))
    sizes = np.concatenate([file['n'] for file in files])
    ends = np.cumsum(sizes, 0)
    starts = ends - sizes
    pools = []
    for low, high, most, count in ((0, 120, 12, 64), (120, 220, 16, 48), (220, 520, 48, 16)):
        fits = np.flatnonzero((sizes[:, 0] > low) & (sizes[:, 0] <= high) & (sizes[:, 2] <= most) & (sizes[:, 0] // 2 > 2 * sizes[:, 2]))
        pools.append((fits, high, most, count))
    shares = np.array([len(fits) / count for fits, _, _, count in pools])
    print('examples', [len(fits) for fits, *_ in pools], flush=True)

    def batch(seed):
        chance = np.random.default_rng(seed)
        fits, frames, most, count = pools[chance.choice(3, p=shares / shares.sum())]
        seen, noticed = np.zeros((count, frames, BANDS), np.float32), np.zeros((count, frames // 4 + 1, NOTICED), np.float32)
        wanted, chosen = np.zeros((count, most), np.int32), chance.choice(fits, count)
        for row, i in enumerate(chosen):
            (a, b, c), (d, e, f) = starts[i], ends[i]
            seen[row, :d - a], noticed[row, :min(e - b, frames // 4 + 1)], wanted[row, :f - c] = seen_all[a:d], noticed_all[b:e][:frames // 4 + 1], sounds_all[c:f]
            for _ in range(chance.integers(0, 3)):  # so that it doesn't rely on one band
                band = chance.integers(0, BANDS - 4)
                seen[row, :, band:band + chance.integers(1, 5)] = 0
        return seen, noticed, sizes[chosen, 0] // 2, wanted, sizes[chosen, 2]

    net = first(jax.random.PRNGKey(0)) | saved(first(jax.random.PRNGKey(0))) if more else first(jax.random.PRNGKey(0))
    state = optimizer.init(net)
    start, count, recent = time.time(), 0, deque(maxlen=100)
    with ThreadPoolExecutor(3) as workers:
        coming = deque(workers.submit(batch, seed) for seed in range(8))
        while (part := (time.time() - start) / 60 / minutes) < 1:
            rate = (1.5e-3 if more else 3e-3) * min(1, part * 20) * (0.5 + 0.5 * np.cos(np.pi * part)) + 2e-5
            net, state, value = step(net, state, jnp.float32(rate), *coming.popleft().result(), jax.random.PRNGKey(count))
            coming.append(workers.submit(batch, count + 8))
            recent.append(float(value))
            count += 1
            if count % 200 == 0:
                print(f'{count} steps, {part:.0%}, loss {np.mean(recent):.3f}', flush=True)
        for one in coming:
            one.cancel()
    save({name: np.asarray(values) for name, values in net.items()})


def saved(net):
    """What save() wrote, in the shapes of net."""
    data = (ROOT / 'site/sounds.bin').read_bytes()
    length = struct.unpack('<I', data[:4])[0]
    numbers, at = np.frombuffer(data[4 + length:], np.int8), 0
    for one in json.loads(data[4:4 + length])['tensors']:
        rows = numbers[at:at + one['size']].reshape(-1, len(one['rows'])).astype(np.float32) * np.array(one['rows'], np.float32)
        net[one['name']] = rows.reshape(net[one['name']].shape)
        at += one['size']
    return {name: np.asarray(values) for name, values in net.items()}


def save(net):
    """One byte for each number, and a scale for each channel."""
    tensors, numbers = [], b''
    for name, values in net.items():
        rows = values.reshape(-1, values.shape[-1])
        scale = np.maximum(np.abs(rows).max(0), 1e-8) / 127
        numbers += np.round(rows / scale).astype(np.int8).tobytes()
        tensors.append({'name': name, 'size': int(values.size), 'rows': [float(f'{one:.5g}') for one in scale]})
    about = json.dumps({'sounds': SOUNDS, 'dilations': DILATIONS, 'tensors': tensors}, separators=(',', ':')).encode()
    (ROOT / 'site/sounds.bin').write_bytes(struct.pack('<I', len(about)) + about + numbers)


if __name__ == '__main__':
    task, folder, minutes, *rest = sys.argv[1:]
    {'speak': speak, 'indonesian': indonesian, 'people': lambda folder, _: people(folder), 'sentences': sentences, 'examples': examples, 'learn': learn}[task](folder, float(minutes), *rest)
