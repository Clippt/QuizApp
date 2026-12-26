"""Finishes a sound for site/audio: no silence around it, so that it starts as soon as someone presses Listen, and as loud as the others. Used by make-audio.py and recordings.py."""
import re
import subprocess

LOUDNESS = -18  # dB, on average
TRIM = 'silenceremove=start_periods=1:start_threshold=-56dB:start_silence=0.02'


def ffmpeg(sound, filters, *options):
    return subprocess.run(['ffmpeg', '-hide_banner', '-i', '-', '-af', filters, *options], input=sound, capture_output=True, check=True)


def finish(sound, *filters):
    """filters come after the trimming. Returns an mp3."""
    voice = ffmpeg(sound, ','.join([TRIM, 'areverse', TRIM, 'areverse', *filters]), '-ac', '1', '-f', 'wav', '-').stdout
    level = float(re.search(r'mean_volume: (-[0-9.]+)', ffmpeg(voice, 'volumedetect', '-f', 'null', '-').stderr.decode())[1])
    # One gain for the whole sound: evening it out within a word makes consonants weak and noise loud.
    gain = f'volume={LOUDNESS - level:.2f}dB,alimiter=limit=0.89:level=false,afade=t=in:d=0.01,adelay=10,apad=pad_dur=0.2'
    return ffmpeg(voice, gain, '-ac', '1', '-ar', '32000', '-b:a', '96k', '-f', 'mp3', '-').stdout
