// Every text on the page, in Indonesian and English. {0}, {1} are filled in by t().
// Elements in index.html with data-text="key" get their text from here, and with data-label="key" their label.

const texts = {
  // Front page
  yourName: ['Namamu', 'Your Name'],
  nameLead: ['Tulis namamu di podium untuk bermain.', 'Put your name on a podium to play.'],
  continue: ['Lanjut', 'Continue'],
  nameMissing: ['Isi namamu dulu, supaya pemain lain mengenalimu.', 'Enter a name so others know who you are.'],
  playingAs: ['Bermain sebagai {0}', 'Playing as {0}'],
  changeName: ['Ganti Nama', 'Change Name'],
  language: ['Bahasa', 'Language'],
  mode: ['Mode', 'Mode'],
  modeQuiz: ['Kuis', 'Quiz'],
  modeLearn: ['Belajar', 'Learn'],
  quizLead: ['Satu pemain membuat room. Pemain lain memasukkan kodenya untuk bergabung.', 'One player creates a room. Everyone else enters its code to join.'],
  learnLead: ['Belajar sendiri lewat pelajaran singkat, kartu, dan daftar kosakata. Pilih topiknya.', 'Learn on your own with short lessons, cards and a word list. Pick a topic.'],
  createRoom1: ['Buat', 'Create'],
  createRoom2: ['Room', 'Room'],
  createRoom: ['Buat Room', 'Create a Room'],
  startLearning1: ['Mulai', 'Start'],
  startLearning2: ['Belajar', 'Learning'],
  startLearning: ['Mulai Belajar', 'Start Learning'],
  roomCode: ['Kode Room', 'Room Code'],
  joinRoom: ['Gabung Room', 'Join Room'],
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
  yourRoom: ['Room Kamu', 'Your Room'],
  youreIn: ['Kamu Sudah Masuk', "You're In"],
  player: ['1 Pemain', '1 Player'],
  players: ['{0} Pemain', '{0} Players'],
  connecting: ['Menghubungkan untuk mendapatkan kode room…', 'Connecting to get your room code…'],
  noConnection: ['Room tidak bisa terhubung, jadi belum ada kode room. Periksa koneksi internetmu lalu coba lagi, atau main sendiri.', "The room couldn't connect, so there is no room code yet. Check your internet connection and try again, or start alone."],
  shareCode: ['Teman memasukkan kode ini di halaman depan untuk bergabung. Tetap buka halaman ini selama bermain.', 'Friends enter this code on the front page to join. Keep this page open while you play.'],
  copyCode: ['Salin Kode', 'Copy Code'],
  copied: ['Tersalin!', 'Copied!'],
  copyByHand: ['Tekan Ctrl+C', 'Press Ctrl+C'],
  tryAgain: ['Coba Lagi', 'Try Again'],
  hostStarts: ['Host memulai permainan setelah semua pemain siap.', 'The host starts the game once everyone is ready.'],
  gameSettings: ['Pengaturan Permainan', 'Game Settings'],
  topic: ['Topik', 'Topic'],
  direction: ['Arah', 'Direction'],
  read: ['Hiragana ke Romaji', 'Hiragana to Romaji'],
  write: ['Romaji ke Hiragana', 'Romaji to Hiragana'],
  both: ['Dua Arah', 'Both Ways'],
  phraseSets: ['Frasa', 'Phrases'],
  letterSets: ['Huruf Satuan', 'Single Letters'],
  allPhrases: ['Semua Frasa', 'All Phrases'],
  wordSets: ['Kosakata', 'Vocabulary'],
  allWords: ['Semua Kosakata', 'All Vocabulary'],
  allLetters: ['Semua Huruf', 'All Letters'],
  amountWords: ['{0} Kata', '{0} Words'],
  amountPhrases: ['{0} Frasa', '{0} Phrases'],
  amountLetters: ['{0} Huruf', '{0} Letters'],
  best: [', terbaik {0}', ', best {0}'],
  questions: ['Jumlah Soal', 'Number of Questions'],
  time: ['Waktu per Soal', 'Time per Question'],
  pause: ['Jeda Sebelum Soal Berikutnya', 'Pause Before the Next Question'],
  seconds: ['{0} Detik', '{0} Seconds'],
  sec: ['{0} Detik', '{0} Sec'],
  noTimer: ['Tanpa Timer', 'No Timer'],
  manual: ['Manual', 'Manual'],
  untilHost: ['Sampai Host Melanjutkan', 'Until the Host Goes On'],
  host: ['Host', 'Host'],
  ready: ['Siap', 'Ready'],
  notReady: ['Belum Siap', 'Not Ready'],
  imReady: ['Saya Siap', "I'm Ready"],
  imNotReady: ['Batal Siap', "I'm Not Ready"],
  startAlone: ['Main Sendiri', 'Start Alone'],
  startGame: ['Mulai Main', 'Start Game'],
  waitingReady: ['Menunggu Siap: {0}', 'Waiting Until Ready: {0}'],
  everyoneReady: ['Semua pemain siap.', 'Everyone is ready.'],

  // Game
  score: ['Skor {0}', 'Score {0}'],
  question: ['Soal {0} dari {1}', 'Question {0} of {1}'],
  askReading: ['Bagaimana Membacanya?', 'How Do You Read This?'],
  askHiragana: ['Hiragana Mana yang Benar?', 'Which Hiragana Is This?'],
  leaderboard: ['Papan Skor', 'Leaderboard'],
  place: ['Peringkat', 'Place'],
  playerColumn: ['Pemain', 'Player'],
  thisQuestion: ['Soal Ini', 'This Question'],
  scoreColumn: ['Skor', 'Score'],
  thinking: ['Berpikir', 'Thinking'],
  answered: ['Sudah Jawab', 'Answered'],
  waitingOne: ['Menunggu 1 pemain lagi.', 'Waiting for 1 more player.'],
  waitingMore: ['Menunggu {0} pemain lagi.', 'Waiting for {0} more players.'],
  showAnswer: ['Tampilkan Jawaban', 'Show the Answer'],
  you: ['Kamu', 'You'],
  correct: ['Benar', 'Correct'],
  yourPick: ['Pilihanmu', 'Your Pick'],
  right: ['Benar!', 'Correct!'],
  timeUp: ['Waktu habis.', "Time's up."],
  wrong: ['Belum tepat.', 'Not this time.'],
  hostGoesOn: ['Menunggu host melanjutkan.', 'Waiting for the host to go on.'],
  nextIn: ['Soal Berikutnya dalam ', 'Next Question in '],
  scoresIn: ['Skor Akhir dalam ', 'Scores in '],
  nextQuestion: ['Soal Berikutnya', 'Next Question'],
  seeScores: ['Lihat Skor', 'See the Scores'],
  listen: ['Dengarkan', 'Listen'],
  playing: ['Memutar…', 'Playing…'],
  noSound: ['Suara gagal diputar. Coba lagi', "Couldn't play the sound. Try again"],

  // Results
  youScored: ['Skormu {0}', 'You Scored {0}'],
  correctOf: ['{0} dari {1} benar.', '{0} of {1} correct.'],
  perfect: [' Sempurna!', ' A Perfect Stage!'],
  youWin: ['Kamu Menang!', 'You Win!'],
  wins: ['{0} menang', '{0} wins'],
  youScoredOf: ['Skormu {0}, dengan {1} dari {2} benar.', 'You scored {0}, with {1} of {2} correct.'],
  tie: [' Skor teratas seri, dan dimenangkan pemain yang lebih cepat.', ' The tie at the top went to the quicker player.'],
  practise: ['Latih Lagi yang Ini', 'Practise These'],
  playAgain: ['Main Lagi', 'Play Again'],
  stay: ['Tetap di sini untuk ikut ronde berikutnya.', 'Stay here to join the next round.'],
  leaveRoom: ['Keluar dari Room', 'Leave Room'],

  // Learning
  back: ['Kembali', 'Back'],
  cardOf: ['{0} dari {1}', '{0} of {1}'],
  hideAnswer: ['Sembunyikan bacaan dan arti, untuk menguji diri', 'Hide the reading and meaning, to test yourself'],
  reveal: ['Lihat Jawabannya', 'Show the Answer'],
  previous: ['Sebelumnya', 'Previous'],
  next: ['Berikutnya', 'Next'],
  quizThis: ['Main Kuis Topik Ini', 'Play a Quiz on This Topic'],
  'view-lessons': ['Pelajaran', 'Lessons'],
  'view-cards': ['Kartu', 'Cards'],
  'view-list': ['Kosakata', 'Words'],
  lesson: ['Pelajaran {0}', 'Lesson {0}'],
  lessonsDone: ['{0} dari {1} Pelajaran Selesai', '{0} of {1} Lessons Done'],
  lessonScore: ['{0}% Benar', '{0}% Right'],
  search: ['Cari hiragana, romaji, atau arti', 'Search hiragana, romaji or meaning'],
  found: ['Jumlah: {0}', 'Showing {0}'],
  nothingFound: ['Tidak ada yang cocok.', 'Nothing matches.'],
  taskStudy: ['Pelajari Semuanya Dulu', 'Study All of These First'],
  taskMeaning: ['Apa Artinya?', 'What Does This Mean?'],
  taskListen: ['Dengarkan, Lalu Pilih yang Kamu Dengar', 'Listen, Then Pick What You Hear'],
  taskJapanese: ['Mana Bahasa Jepangnya?', 'Which One Is This in Japanese?'],
  taskBuild: ['Susun Kalimatnya dalam Bahasa Jepang', 'Put the Sentence Together in Japanese'],
  yourAnswer: ['Jawabanmu', 'Your Answer'],
  check: ['Periksa', 'Check'],
  startQuiz: ['Mulai Kuis Singkat', 'Start the Short Quiz'],
  comesBack: ['Belum tepat. Nanti muncul lagi.', 'Not this time. It comes back later.'],
  progress: ['Kemajuan Pelajaran', 'Lesson Progress'],
  lessonFinished: ['Pelajaran {0} Selesai!', 'Lesson {0} Done!'],
  firstTry: ['{0} dari {1} benar pada percobaan pertama.', '{0} of {1} right the first time.'],
  nextLesson: ['Pelajaran Berikutnya', 'Next Lesson'],
  toTopic: ['Kembali ke Topik', 'Back to the Topic'],

  // Progress and the daily assessment
  progressTitle: ['Progres Belajar', 'Learning Progress'],
  seeProgress: ['Lihat Progres', 'See Progress'],
  streak: ['Hari Beruntun', 'Day Streak'],
  xpToday: ['XP Hari Ini', 'XP Today'],
  xpTotal: ['Total XP', 'Total XP'],
  itemsLearned: ['Sudah Dipelajari', 'Items Learned'],
  dailyGoal: ['Target Harian', 'Daily Goal'],
  goalLeft: ['{0} XP lagi untuk target hari ini.', "{0} XP to go for today's goal."],
  goalReached: ['Target hari ini tercapai!', "You've reached today's goal!"],
  thisWeek: ['7 Hari Terakhir', 'Last 7 Days'],
  topicProgress: ['Progres per Topik', 'Progress by Topic'],
  topicLead: ['Hijau berarti sudah selesai. Pilih nomor untuk membuka pelajarannya.', 'Green means done. Pick a number to open that lesson.'],
  finished: ['Selesai', 'Done'],
  underway: ['Sedang Berjalan', 'In Progress'],
  notStarted: ['Belum Dimulai', 'Not Started'],
  notDone: ['Belum selesai', 'Not done yet'],
  toRepeat: ['Perlu Diulang', 'Worth Repeating'],
  assessment: ['Asesmen Harian', 'Daily Assessment'],
  assessmentLead: ['10 soal dari yang sudah kamu pelajari, mulai dari yang paling perlu diulang.', "10 questions on what you've learned, starting with what needs it most."],
  assessmentLocked: ['Selesaikan satu pelajaran dulu. Soalnya diambil dari yang sudah kamu pelajari.', "Finish one lesson first. The questions come from what you've learned."],
  assessmentToday: ['Hasil hari ini: {0} dari {1} benar. Ulangi untuk memperbaikinya.', "Today's result: {0} of {1} correct. Take it again to improve it."],
  startAssessment: ['Mulai Asesmen', 'Start the Assessment'],
  repeatAssessment: ['Ulangi Asesmen', 'Take It Again'],
  assessmentDone: ['Asesmen Selesai!', 'Assessment Done!'],
  earned: ['+{0} XP', '+{0} XP'],

  voice: ['Suara: penutur asli Jepang dari', 'Voices: native Japanese speakers from'],
  voiceRest: ['(CC BY 4.0, dipotong) dan VOICEVOX Nemo', '(CC BY 4.0, trimmed) and VOICEVOX Nemo'],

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
