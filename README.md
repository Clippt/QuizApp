# Quiz Time

A multiplayer browser quiz about general knowledge, Japanese and Chinese, with lessons for hiragana, katakana, kanji and Mandarin. Put your name on a podium, and hit the buzzer to create a room
with a five-character code. Friends enter that code on the front page to join. Everyone gets the same 15, 20, 50 or 100 questions.
A correct answer is worth 100 points, plus up to 50 for speed when the timer is on.
You can also play alone. An account is optional.

The host ticks the categories: geography, history, nations, science, animals, cars, weapons, sports, food, technology, and the Japanese topics.
Several are mixed in equal parts. Every player sees the questions in their own language, Indonesian or English.

## How multiplayer works

The host's browser runs the game. Messages between players go through two free public MQTT relays
([EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) and [HiveMQ](https://www.hivemq.com/mqtt/public-mqtt-broker/)),
so players can be on any network, and there is no server or key to set up. One working relay is enough.
The relays are public and come without guarantees, so names and answers aren't private.
The host has to keep the page open during the game.

- `site/game.js`: the rules and scoring, run by the host
- `site/net.js`: connecting players
- `site/app.js`: the front page and the quiz
- `site/learn.js` and `site/lessons.js`: learning alone, with short lessons, cards and a word list
- `site/progress.js`: XP, day streak, finished lessons and how well each item is known, kept in the browser
- `site/accounts.js`, `site/directory.js` and `site/admin.js`: accounts, where they are kept, and signing in and the admin's page
- `site/pinyin.js`: the same for Chinese: pinyin, its tones, and the sounds in it
- `site/kana.js`: turns typed romaji into hiragana or katakana, and checks typed answers
- `site/record.js`: records a voice to play it back. Nothing is sent anywhere
- `site/pronounce.js` and `site/sounds.bin`: check on the device what someone said, with a small neural network
  on top of the encoder of the Chinese check below. The small network learned from VOICEVOX Nemo, eSpeak NG, SVOX Pico, Festival and MBROLA voices, and from real people
  in Indonesian, Malay and Japanese ([FLEURS](https://huggingface.co/datasets/google/fleurs), Google, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). The MBROLA voices may only be used in
  things that aren't sold, so train it again without them before selling the app
- `site/mandarin.js` and the folder `site/mandarin`: the same for Chinese, tones included, also on the device. The network is
  [sherpa-onnx-kws-zipformer-wenetspeech-3.3M](https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models) (Apache 2.0), which learned from
  10,000 hours of Mandarin (WenetSpeech), and [ONNX Runtime Web](https://onnxruntime.ai) (MIT) runs it. They are about 9 MB to download, once
- `site/settings.js`: choosing the daily goal, and the settings page
- `site/page.js`: what the screens share
- `site/text.js`: every text on the page, in Indonesian and English
- `site/audio`: the right answers read aloud. 73 of the vocabulary words are recordings of native Japanese speakers from
  [Kanji alive](https://kanjialive.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), trimmed and with their loudness
  evened out by `scripts/recordings.py`. The others are made with [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/) (credit: VOICEVOX Nemo)
- `site/talk.js`, `site/talks.json` and `site/people.js`: the conversations, what everyone can say in them, and the drawings of
  the people. `site/record.js` notices when someone stops talking, and `checkWays` in `site/pronounce.js` tells
  which of the ways to answer it was (`also` in `talks.json`, where … is anything at all)
- `site/audio/talk`: the voices of the conversations, made by `scripts/talk-audio.py` with VOICEVOX Nemo (Japanese) and
  [Kokoro 82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) (Chinese, Apache 2.0). After changing a sentence in
  `talks.json`, delete its sound and run the script again
- `site/audio/zh`: the Chinese words, all recordings of the native speakers Yue Tan and Chen Wang from
  [Audio-CMN](https://github.com/hugolpz/audio-cmn) (Chen Wang, Yue Tan, Nicolas Vion, Hugo Pierre Lopez,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), trimmed and evened out by `scripts/chinese-audio.py`.
  The few words that have no recording are put together from recordings of their parts. These changed recordings have the same licence

## Accounts

Playing and learning work without an account. With one, learning progress shows on every device and on the admin's page.
Anyone can create an account. The admin can also create them, reset a password or progress, or delete an account.

- `site/accounts.json` is the list. New accounts and the admin's signed changes first go to the two relays, so they work at once.
  Every 10 minutes or so `.github/workflows/accounts.yml` saves them in the file. GitHub stops scheduled workflows after 60 days without
  activity in the repository; turn it on again under Actions.
- Everyone can change their own username in the settings. That is signed with the account's own key, and saved the same way.
- `accounts.json` is public like the rest of this repository. It has the usernames, and random keys locked with each password (PBKDF2 and AES-GCM), never the
  passwords. Someone could still try to guess a weak password from it, so use passwords of their own, not ones used elsewhere.
- Progress travels encrypted through the same relays, which keep the last copy. They give no guarantee, but each
  learner's browser and the admin's browser have their own copy too.
- `node scripts/make-admin.mjs <username> <password file>` makes the admin account. The password file must stay out of this repository.
  A new admin can't open the accounts that were there before, so it starts with an empty list.

## Change the questions

The general knowledge is in [`site/trivia.json`](site/trivia.json). Each question is a list: the question, the right answer, three wrong ones, and a short explanation that shows after answering.
Every text is `["Indonesian", "English"]`, or a single text when both are the same.

The settings and the Japanese are in [`site/japanese.json`](site/japanese.json): the title, the choices for the number of questions, seconds per question (0 is no timer), and the pause between questions (0 lets the host go on by hand),
the phrases with their meanings, the letter sets, and which letters look alike. Look-alike letters are used as wrong options.
After adding letters or phrases, add the spelling with kanji to
`scripts/spoken.txt` and make their sounds with `scripts/make-audio.py`, which explains what it needs.
The Chinese words are in [`site/chinese.json`](site/chinese.json): characters, pinyin, the meanings, and the pinyin with numbers for the tones (5 is none, `v` is ü).
Their sounds come from `scripts/chinese-audio.py`.
Check the files with `node scripts/check-letters.mjs`. A mistake there stops the site from being updated.

## Run it on your computer

```
npx serve site
```

Every push to `main` publishes the `site` folder to GitHub Pages.

Licences: Archivo font in `site/archivo-LICENSE.txt`, MQTT.js in `site/mqtt-LICENSE.txt`, the Chinese speaking check in `site/mandarin/LICENSE.txt`.
