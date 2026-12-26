# Hiragana quiz

A multiplayer browser game for learning to read hiragana. Put your name on a podium, and hit the buzzer to create a room
with a five-character code. Everyone who enters the same code on the front page plays together. Everyone gets the same 15, 20, 50 or 100 questions, hiragana to romaji, romaji to hiragana, or both.
A correct answer is worth 100 points, plus up to 50 for speed when the timer is on.
You can also play alone. There are no accounts.

The questions are everyday Japanese phrases, or single letters. After each phrase the game shows its meaning in Indonesian and English.

## How multiplayer works

The host's browser runs the game and the other players connect to it directly (WebRTC, using [PeerJS](https://peerjs.com)).
PeerJS's free public server introduces players to each other, so there is no server or key to set up.
The host has to keep the page open during the game. Some strict office or school networks may block these connections.

- `site/game.js`: the rules and scoring, run by the host
- `site/net.js`: connecting players
- `site/app.js`: the screens

## Change the letters

Everything is in [`site/hiragana.json`](site/hiragana.json): the title, the choices for the number of questions, seconds per question,
the phrases with their meanings, the letter sets, and which letters look alike. Look-alike letters are used as wrong options.
Check the file with `node scripts/check-letters.mjs`. A mistake there stops the site from being updated.

## Run it on your computer

```
npx serve site
```

Every push to `main` publishes the `site` folder to GitHub Pages.

Licences: Archivo font in `site/archivo-LICENSE.txt`, PeerJS in `site/peerjs-LICENSE.txt`.
