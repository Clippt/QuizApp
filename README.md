# Quiz app

A quiz game that runs in the browser: pick a category, press the buzzer, answer ten questions.
At the end you can copy a challenge link that gives a friend the same questions and your score to beat.

## Change the questions

Edit [`site/questions.json`](site/questions.json), on GitHub if you like. Each question looks like this:

```json
{ "q": "What is the capital of Japan?", "options": ["Tokyo", "Kyoto", "Osaka", "Sapporo"], "answer": "Tokyo", "why": "Shown after answering." }
```

`answer` must match one of the options exactly. The app shuffles questions and options for you.
`title`, `questionsPerRound` and `secondsPerQuestion` are at the top of the same file.
Changing the questions also changes what older challenge links show.

Check the file with `node scripts/check-questions.mjs`.

## Run it on your computer

```
npx serve site
```

The font is Archivo, under the licence in `site/archivo-LICENSE.txt`.
