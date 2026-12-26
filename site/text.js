// Every text on the page, in Indonesian and English. {0}, {1} are filled in by t().
// Elements in index.html with data-text="key" get their text from here, and with data-label="key" their label.

const texts = {
  // Front page
  yourName: ['Namamu', 'Your name'],
  nameLead: ['Tulis namamu di podium untuk bermain.', 'Put your name on a podium to play.'],
  continue: ['Lanjut', 'Continue'],
  nameMissing: ['Isi namamu dulu, supaya pemain lain mengenalimu.', 'Enter a name so others know who you are.'],
  playingAs: ['Bermain sebagai {0}', 'Playing as {0}'],
  changeName: ['Ganti nama', 'Change name'],
  language: ['Bahasa', 'Language'],
  mode: ['Mode', 'Mode'],
  modeQuiz: ['Kuis', 'Quiz'],
  modeLearn: ['Belajar', 'Learn'],
  quizLead: ['Satu pemain membuat room. Pemain lain memasukkan kodenya untuk bergabung.', 'One player creates a room. Everyone else enters its code to join.'],
  learnLead: ['Belajar sendiri lewat pelajaran singkat, kartu, dan daftar kosakata. Pilih topiknya.', 'Learn on your own with short lessons, cards and a word list. Pick a topic.'],
  createRoom1: ['Buat', 'Create'],
  createRoom2: ['room', 'room'],
  createRoom: ['Buat room', 'Create a room'],
  startLearning1: ['Mulai', 'Start'],
  startLearning2: ['belajar', 'learning'],
  startLearning: ['Mulai belajar', 'Start learning'],
  roomCode: ['Kode room', 'Room code'],
  joinRoom: ['Gabung room', 'Join room'],
  joining: ['Menghubungkan…', 'Joining…'],
  codeWrong: ['Kode room terdiri dari {0} huruf dan angka.', 'A room code has {0} letters and numbers.'],
  stillLooking: ['Masih mencari room {0}. Host harus tetap membuka kuis di layarnya.', 'Still looking for room {0}. The host needs to keep the quiz open on their screen.'],

  // Why someone couldn't join, or left the room. The host's page and net.js send these keys.
  noAnswer: ['Room {0} tidak menjawab. Periksa kodenya, dan minta host tetap membuka kuis di layarnya. Jika masih gagal, kalian berdua refresh halaman dan pakai kode baru.', "Room {0} didn't answer. Check the code, and ask the host to keep the quiz open on their screen. If it still fails, both of you refresh the page and use a new code."],
  closed: ['Host menutup room.', 'The host closed the room.'],
  gone: ['Kamu terlalu lama pergi, jadi room lanjut tanpamu. Masukkan kodenya untuk bergabung lagi.', 'You were away too long, so the room went on without you. Enter the code to join again.'],
  lost: ['Koneksi ke host terputus.', 'The connection to the host was lost.'],
  started: ['Permainan di room itu sudah dimulai. Coba lagi setelah ronde selesai.', 'The game in that room has already started. Try again when the round is over.'],
  full: ['Room itu sudah penuh.', 'That room is full.'],
  cantConnect: ['Browser ini tidak bisa terhubung ke pemain lain.', "This browser can't connect to other players."],

  // Lobby
  leave: ['Keluar', 'Leave'],
  yourRoom: ['Room kamu', 'Your room'],
  youreIn: ['Kamu sudah masuk', "You're in"],
  player: ['1 pemain', '1 player'],
  players: ['{0} pemain', '{0} players'],
  connecting: ['Menghubungkan untuk mendapatkan kode room…', 'Connecting to get your room code…'],
  noConnection: ['Room tidak bisa terhubung, jadi belum ada kode room. Periksa koneksi internetmu lalu coba lagi, atau main sendiri.', "The room couldn't connect, so there is no room code yet. Check your internet connection and try again, or start alone."],
  shareCode: ['Teman memasukkan kode ini di halaman depan untuk bergabung. Tetap buka halaman ini selama bermain.', 'Friends enter this code on the front page to join. Keep this page open while you play.'],
  copyCode: ['Salin kode', 'Copy code'],
  copied: ['Tersalin!', 'Copied!'],
  copyByHand: ['Tekan Ctrl+C', 'Press Ctrl+C'],
  tryAgain: ['Coba lagi', 'Try again'],
  hostStarts: ['Host memulai permainan setelah semua pemain siap.', 'The host starts the game once everyone is ready.'],
  gameSettings: ['Pengaturan permainan', 'Game settings'],
  topic: ['Topik', 'Topic'],
  direction: ['Arah', 'Direction'],
  read: ['Hiragana ke romaji', 'Hiragana to romaji'],
  write: ['Romaji ke hiragana', 'Romaji to hiragana'],
  both: ['Dua arah', 'Both ways'],
  phraseSets: ['Frasa', 'Phrases'],
  letterSets: ['Huruf satuan', 'Single letters'],
  allPhrases: ['Semua frasa', 'All phrases'],
  wordSets: ['Kosakata', 'Vocabulary'],
  allWords: ['Semua kosakata', 'All vocabulary'],
  allLetters: ['Semua huruf', 'All letters'],
  amountWords: ['{0} kata', '{0} words'],
  amountPhrases: ['{0} frasa', '{0} phrases'],
  amountLetters: ['{0} huruf', '{0} letters'],
  best: [', terbaik {0}', ', best {0}'],
  questions: ['Jumlah soal', 'Number of questions'],
  time: ['Waktu per soal', 'Time per question'],
  pause: ['Jeda sebelum soal berikutnya', 'Pause before the next question'],
  seconds: ['{0} detik', '{0} seconds'],
  sec: ['{0} detik', '{0} sec'],
  noTimer: ['Tanpa timer', 'No timer'],
  manual: ['Manual', 'Manual'],
  untilHost: ['Sampai host melanjutkan', 'Until the host goes on'],
  host: ['Host', 'Host'],
  ready: ['Siap', 'Ready'],
  notReady: ['Belum siap', 'Not ready'],
  imReady: ['Saya siap', "I'm ready"],
  imNotReady: ['Batal siap', "I'm not ready"],
  startAlone: ['Main sendiri', 'Start alone'],
  startGame: ['Mulai main', 'Start game'],
  waitingReady: ['Menunggu siap: {0}', 'Waiting until ready: {0}'],
  everyoneReady: ['Semua pemain siap.', 'Everyone is ready.'],

  // Game
  score: ['Skor {0}', 'Score {0}'],
  question: ['Soal {0} dari {1}', 'Question {0} of {1}'],
  askReading: ['Bagaimana membacanya?', 'How do you read this?'],
  askHiragana: ['Hiragana mana yang benar?', 'Which hiragana is this?'],
  leaderboard: ['Papan skor', 'Leaderboard'],
  place: ['Peringkat', 'Place'],
  playerColumn: ['Pemain', 'Player'],
  thisQuestion: ['Soal ini', 'This question'],
  scoreColumn: ['Skor', 'Score'],
  thinking: ['Berpikir', 'Thinking'],
  answered: ['Sudah jawab', 'Answered'],
  waitingOne: ['Menunggu 1 pemain lagi.', 'Waiting for 1 more player.'],
  waitingMore: ['Menunggu {0} pemain lagi.', 'Waiting for {0} more players.'],
  showAnswer: ['Tampilkan jawaban', 'Show the answer'],
  you: ['Kamu', 'You'],
  correct: ['Benar', 'Correct'],
  yourPick: ['Pilihanmu', 'Your pick'],
  right: ['Benar!', 'Correct!'],
  timeUp: ['Waktu habis.', "Time's up."],
  wrong: ['Belum tepat.', 'Not this time.'],
  hostGoesOn: ['Menunggu host melanjutkan.', 'Waiting for the host to go on.'],
  nextIn: ['Soal berikutnya dalam ', 'Next question in '],
  scoresIn: ['Skor akhir dalam ', 'Scores in '],
  nextQuestion: ['Soal berikutnya', 'Next question'],
  seeScores: ['Lihat skor', 'See the scores'],
  listen: ['Dengarkan', 'Listen'],
  playing: ['Memutar…', 'Playing…'],
  noSound: ['Suara gagal diputar. Coba lagi', "Couldn't play the sound. Try again"],

  // Results
  youScored: ['Skormu {0}', 'You scored {0}'],
  correctOf: ['{0} dari {1} benar.', '{0} of {1} correct.'],
  perfect: [' Sempurna!', ' A perfect stage!'],
  youWin: ['Kamu menang!', 'You win!'],
  wins: ['{0} menang', '{0} wins'],
  youScoredOf: ['Skormu {0}, dengan {1} dari {2} benar.', 'You scored {0}, with {1} of {2} correct.'],
  tie: [' Skor teratas seri, dan dimenangkan pemain yang lebih cepat.', ' The tie at the top went to the quicker player.'],
  practise: ['Latih lagi yang ini', 'Practise these'],
  playAgain: ['Main lagi', 'Play again'],
  stay: ['Tetap di sini untuk ikut ronde berikutnya.', 'Stay here to join the next round.'],
  leaveRoom: ['Keluar dari room', 'Leave room'],

  // Learning
  back: ['Kembali', 'Back'],
  cardOf: ['{0} dari {1}', '{0} of {1}'],
  hideAnswer: ['Sembunyikan bacaan dan arti, untuk menguji diri', 'Hide the reading and meaning, to test yourself'],
  reveal: ['Lihat jawabannya', 'Show the answer'],
  previous: ['Sebelumnya', 'Previous'],
  next: ['Berikutnya', 'Next'],
  quizThis: ['Main kuis topik ini', 'Play a quiz on this topic'],
  'view-lessons': ['Pelajaran', 'Lessons'],
  'view-cards': ['Kartu', 'Cards'],
  'view-list': ['Kosakata', 'Words'],
  lesson: ['Pelajaran {0}', 'Lesson {0}'],
  lessonsDone: ['{0} dari {1} pelajaran selesai', '{0} of {1} lessons done'],
  lessonScore: ['{0}% benar', '{0}% right'],
  search: ['Cari hiragana, romaji, atau arti', 'Search hiragana, romaji or meaning'],
  found: ['Jumlah: {0}', 'Showing {0}'],
  nothingFound: ['Tidak ada yang cocok.', 'Nothing matches.'],
  taskStudy: ['Pelajari semuanya dulu', 'Study all of these first'],
  taskMeaning: ['Apa artinya?', 'What does this mean?'],
  taskListen: ['Dengarkan, lalu pilih yang kamu dengar', 'Listen, then pick what you hear'],
  taskJapanese: ['Mana bahasa Jepangnya?', 'Which one is this in Japanese?'],
  taskBuild: ['Susun kalimatnya dalam bahasa Jepang', 'Put the sentence together in Japanese'],
  yourAnswer: ['Jawabanmu', 'Your answer'],
  check: ['Periksa', 'Check'],
  startQuiz: ['Mulai kuis singkat', 'Start the short quiz'],
  comesBack: ['Belum tepat. Nanti muncul lagi.', 'Not this time. It comes back later.'],
  progress: ['Kemajuan pelajaran', 'Lesson progress'],
  lessonFinished: ['Pelajaran {0} selesai!', 'Lesson {0} done!'],
  firstTry: ['{0} dari {1} benar pada percobaan pertama.', '{0} of {1} right the first time.'],
  nextLesson: ['Pelajaran berikutnya', 'Next lesson'],
  toTopic: ['Kembali ke topik', 'Back to the topic'],

  voice: ['Suara: VOICEVOX Nemo', 'Voice: VOICEVOX Nemo'],

  loadFailed: ['Huruf gagal dimuat. Periksa koneksimu lalu muat ulang halaman.', 'The letters could not be loaded. Check your connection and reload the page.'],
};

export const languages = { id: 'Indonesia', en: 'English' };
const KEY = 'quiz-language';

function savedLanguage() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

// The player's own choice, or else the browser's: Indonesian if it's among its languages.
export const language = savedLanguage() in languages ? savedLanguage()
  : (navigator.languages ?? []).some(tag => /^id\b/i.test(tag)) ? 'id' : 'en';

export function saveLanguage(choice) {
  try { localStorage.setItem(KEY, choice); return true; } catch { return false; }
}

// A key that isn't in the list is shown as it is, such as a message from a host with an older version.
export function t(key, ...values) {
  const text = texts[key]?.[language === 'id' ? 0 : 1] ?? key;
  return text.replace(/\{(\d)\}/g, (_, i) => values[i]);
}

export function fillPage() {
  document.documentElement.lang = language;
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = t(node.dataset.text);
  for (const node of document.querySelectorAll('[data-label]')) node.ariaLabel = t(node.dataset.label);
}
