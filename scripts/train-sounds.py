"""Makes site/sounds.bin, the small network with which site/pronounce.js hears Japanese sounds in a recording.

It learns from letters, made-up words and the app's own phrases, spoken by all nine VOICEVOX Nemo voices, and from letters
and made-up words in the Indonesian of eSpeak NG: Indonesians round their lips for u, which someone who only knows Japanese
hears as o. Voices made from recordings of people who do the same (SVOX Pico, Festival, MBROLA) keep that from being tied to eSpeak's
mechanical sound. All are changed at random to sound like other people, rooms and microphones. The recordings of real people from recordings.py are not
used for learning, so they show how well it works for a voice that it doesn't know.

Run from the main folder. Making the sounds needs the same as make-audio.py; learning needs: pip install jax optax scipy
  python3 scripts/train-sounds.py speak <folder> <minutes> <libvoicevox_onnxruntime.so> <n0.vvm>
  python3 scripts/train-sounds.py indonesian <folder> <minutes>   (needs espeak-ng)
  python3 scripts/train-sounds.py people <folder> 0              (needs pico2wave, and festival and mbrola with their voices)
  python3 scripts/train-sounds.py learn <folder> <minutes> [more]  (more: go on from the site/sounds.bin that is there)
"""
import json
import random
import struct
import subprocess
import sys
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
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


def keep(folder, waves, spoken):
    name = Path(folder) / f'{int(time.time())}'
    name.parent.mkdir(exist_ok=True, parents=True)
    np.savez(name.with_suffix('.npz'), x=np.concatenate(waves), n=[len(wave) for wave in waves])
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


def load(folder):
    """(person, sounds as numbers, samples) for everything that was made."""
    numbers = {sound: i + 1 for i, sound in enumerate(SOUNDS)}
    found = []
    for file in sorted(Path(folder).glob('*.npz')):
        made = np.load(file)
        samples, start = made['x'], 0
        for length, (person, sounds) in zip(made['n'], json.loads(file.with_suffix('.json').read_text())):
            wave = samples[start:start + length].astype(np.float32) / 32768
            start += length
            sounds = [sound.lower() if sound in 'AIUEO' else sound for sound in sounds if sound != 'pau']  # a capital is a whispered vowel
            if any(sound not in numbers for sound in sounds):
                continue
            smooth = np.convolve(wave, np.ones(2) / 2, 'same')
            wave = np.interp(np.arange(0, len(wave) - 1, MADE_AT / RATE), np.arange(len(wave)), smooth)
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
    kind = chance.random()  # the app leaves the silence out, but a click of the mouse can keep it in
    if kind < 0.7:
        wave = speech(wave)
    elif kind < 0.85:
        wave = np.pad(wave, [int(chance.uniform(0, 0.3) * RATE) for _ in range(2)])
    seen = picture(wave)
    for _ in range(chance.integers(0, 3)):  # so that it doesn't rely on one band
        band = chance.integers(0, BANDS - 4)
        seen[:, band:band + chance.integers(1, 5)] = 0
    return seen


def learn(folder, minutes, more=None):
    import jax
    import jax.numpy as jnp
    import optax

    def first(key):
        keys = iter(jax.random.split(key, 60))
        some = lambda shape, inputs: jax.random.normal(next(keys), shape) * np.sqrt(2 / inputs)
        net = {'in': some((5, BANDS, WIDTH), 5 * BANDS), 'inb': jnp.zeros(WIDTH)}
        for i in range(len(DILATIONS)):
            net |= {f'd{i}': some((9, WIDTH), 9), f'p{i}': some((WIDTH, WIDTH), WIDTH), f'b{i}': jnp.zeros(WIDTH), f'g{i}': jnp.ones(WIDTH)}
        return net | {'out': some((WIDTH, len(SOUNDS) + 1), WIDTH * 4), 'outb': jnp.zeros(len(SOUNDS) + 1)}

    normal = lambda x: (x - x.mean(-1, keepdims=True)) / jnp.sqrt(x.var(-1, keepdims=True) + 1e-5)

    def hear(net, seen, key):
        state = jax.lax.conv_general_dilated(seen, net['in'], (2,), [(2, 2)], dimension_numbers=('NWC', 'WIO', 'NWC'))
        state = jax.nn.relu(state + net['inb'])
        rows = state.shape[1]
        for i, dilation in enumerate(DILATIONS):
            wide = jnp.pad(state, ((0, 0), (4 * dilation, 4 * dilation), (0, 0)))
            around = sum(wide[:, k * dilation:k * dilation + rows] * net[f'd{i}'][k] for k in range(9))
            change = jax.nn.relu(normal(around) * net[f'g{i}'] + net[f'b{i}']) @ net[f'p{i}']
            state += change * jax.random.bernoulli(jax.random.fold_in(key, i), 0.9, change.shape) / 0.9
        return jax.nn.relu(normal(state)) @ net['out'] + net['outb']

    def loss(net, seen, lengths, wanted, amounts, key):
        heard = hear(net, seen, key)
        beyond = lambda count, ends: (jnp.arange(count) >= ends[:, None]).astype(jnp.float32)
        return (optax.ctc_loss(heard, beyond(heard.shape[1], lengths), wanted, beyond(wanted.shape[1], amounts)) / amounts).mean()

    optimizer = optax.chain(optax.clip_by_global_norm(1.0), optax.inject_hyperparams(optax.adamw)(learning_rate=1e-3, weight_decay=1e-3))

    @jax.jit
    def step(net, state, rate, *batch):
        state[1].hyperparams['learning_rate'] = rate
        value, change = jax.value_and_grad(loss)(net, *batch)
        change, state = optimizer.update(change, state, net)
        return optax.apply_updates(net, change), state, value

    made = load(folder)
    foreign = [one for one in made if one[0] == 'indonesian']
    real = [one for one in made if one[0] == 'people']
    made = [one for one in made if one[0] not in ('indonesian', 'people')]
    short = [one for one in made if len(one[2]) < 1.5 * RATE]
    long = [one for one in made if 1.1 * RATE <= len(one[2]) < 3.6 * RATE]

    def batch(seed):
        chance = np.random.default_rng(seed)
        pool, count, frames, most = (long, 16, 520, 48) if chance.random() < 0.4 else (short, 48, 260, 12)
        seen, wanted = np.zeros((count, frames, BANDS), np.float32), np.zeros((count, most), np.int32)
        lengths, amounts = [], []
        while len(lengths) < count:
            some = pool if pool is long else [pool, foreign, real][chance.choice(3, p=[0.5, 0.12, 0.38])]
            _, sounds, wave = some[chance.integers(len(some))]
            one = another(wave, chance)
            if len(one) > frames or len(sounds) > most:
                continue
            seen[len(lengths), :len(one)] = one
            wanted[len(lengths), :len(sounds)] = sounds
            lengths.append(len(one) // 2)
            amounts.append(len(sounds))
        return seen, np.array(lengths), wanted, np.array(amounts)

    net = saved(first(jax.random.PRNGKey(0))) if more else first(jax.random.PRNGKey(0))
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
    {'speak': speak, 'indonesian': indonesian, 'people': lambda folder, _: people(folder), 'learn': learn}[task](folder, float(minutes), *rest)
