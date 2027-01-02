// The page that tells what changed in the app. The newest update comes first: add one here with every change that players notice.
import { $, el, store, show } from './page.js';
import { t, language } from './text.js';

// version, day, and what changed: [Indonesian, English]. The three numbers of a version (Cliff's rule):
// the first goes up for a big change, such as a new menu, the second for a small feature, the third for fixed mistakes.
const UPDATES = [
  ['8.1.0', '2027-01-02', [
    ['Di Bicara, pilihan jawaban tidak lagi ditampilkan. Jawab dengan kalimatmu sendiri: lawan bicaramu sekarang memahami jauh lebih banyak jawaban. Jika bingung, tekan Butuh Bantuan untuk melihat contoh.', 'In Talk, the answers are no longer shown. Answer in your own words: the other person now understands many more answers. If you are stuck, press Need Help to see some examples.'],
    ['Arti dari ucapan lawan bicara sekarang tersembunyi. Nyalakan Tampilkan Arti untuk melihatnya.', 'The meaning of what the other person says is now hidden. Turn on Show Meaning to see it.'],
    ['Jika tidak mengerti, minta diulang, misalnya "mou ichido onegai shimasu" atau "qǐng zài shuō yí biàn".', 'If you don\'t understand, ask them to say it again, such as "mou ichido onegai shimasu" or "qǐng zài shuō yí biàn".'],
  ]],
  ['8.0.0', '2027-01-02', [
    ['Menu baru: Bicara. Mengobrol dengan seseorang dalam bahasa Jepang atau Mandarin: mereka berbicara, kamu menjawab dengan suaramu, dan jawabanmu menentukan kelanjutannya.', 'New menu: Talk. Have a conversation with someone in Japanese or Chinese: they talk, you answer with your voice, and what you say decides how it goes on.'],
    ['Ada 6 situasi untuk setiap bahasa: teman baru, di restoran, belanja, bertanya jalan, di hotel, dan menelepon teman.', 'There are 6 situations in each language: a new friend, at the restaurant, shopping, asking the way, at the hotel, and a phone call.'],
    ['Mikrofon menyala sendiri saat giliranmu, dan berhenti sendiri setelah kamu selesai berbicara. Matikan Bantuan untuk mencoba tanpa melihat teks jawabannya.', "The microphone turns on by itself when it's your turn, and stops when you have finished talking. Turn Hints off to try without seeing how the answers are said."],
  ]],
  ['7.2.2', '2027-01-02', [
    ['Di halaman Belajar, daftar topik sekarang bisa digulir sendiri, sehingga tombol Mulai Belajar tetap dekat dan tidak perlu menggulir kembali ke atas.', 'On the Learn page, the list of topics now scrolls by itself, so the Start Learning button stays close and you no longer have to scroll back up.'],
  ]],
  ['7.2.1', '2026-12-31', [
    ['Pengecekan ucapan Jepang sekarang lebih teliti dan lebih banyak belajar dari penutur asli Indonesia, supaya "nu" dan "u" lebih jarang salah terdengar sebagai "ro" atau "o". Pertama kali dipakai, pengecekan ini mengunduh sekitar 8 MB.', 'The Japanese speaking check is more accurate and has learned more from real Indonesian speakers, so that "nu" and "u" are mistaken for "ro" or "o" less often. The first time you use it, it downloads about 8 MB.'],
  ]],
  ['7.2.0', '2026-12-31', [
    ['Saat membuat kuis, pengaturan permainan (jumlah soal, waktu per soal, dan jeda) sekarang ada di atas.', 'When you set up a quiz, the game settings (number of questions, time per question and pause) now come first.'],
    ['Kategori kuis dirapikan dalam kelompok yang bisa dibuka dan ditutup, dengan jumlah dan nama kategori yang dipilih.', 'Quiz categories are tidied into groups that open and close, and show how many and which ones are chosen.'],
    ['Suara Mandarin dibuat ulang dengan kecepatan aslinya, supaya tidak terdengar seperti robot, misalnya 爸.', 'The Chinese sounds are made again at their natural speed, so they no longer sound like a robot, such as 爸.'],
  ]],
  ['7.1.4', '2026-12-29', [
    ['Tes bicara bahasa Jepang sekarang juga belajar dari rekaman 4 jam suara orang Indonesia dan Jepang asli, jadi lebih mengenali suaramu.', 'The Japanese speaking test has now also learned from 4 hours of real Indonesian and Japanese speakers, so it should understand your voice better.'],
    ['Bunyi klik mouse dan suara ruangan lebih jarang mengganggu tes bicara.', 'Mouse clicks and noise in the room disturb the speaking test less.'],
  ]],
  ['7.1.3', '2026-12-29', [
    ['Tes bicara bahasa Jepang dilatih ulang, jadi lebih jarang menyalahkan huruf yang sudah kamu ucapkan dengan benar.', 'The Japanese speaking test was trained again, so it less often marks a letter wrong when you said it right.'],
  ]],
  ['7.1.2', '2026-12-29', [
    ['Tes bicara bahasa Jepang lebih tepat: jeda sebelum kamu berbicara tidak lagi membuat huruf pertama salah terdengar, misalnya “no” menjadi “do” atau “ni” menjadi “hi”.', 'The Japanese speaking test hears better: the pause before you speak no longer makes it mishear the first sound, such as “no” as “do” or “ni” as “hi”.'],
  ]],
  ['7.1.1', '2026-12-29', [
    ['Garis nada tidak lagi tampil di samping kata dan pilihan jawaban Mandarin. Garisnya hanya ada di penjelasan empat nada.', 'The tone line no longer shows beside Chinese words and answer choices. It is only in the explanation of the four tones.'],
  ]],
  ['7.1.0', '2026-12-28', [
    ['Bahasa Mandarin sekarang dimulai dengan bagian Nada, sebelum Kosakata: empat nada, dua nada berurutan, dan nada yang berubah.', 'Chinese now starts with a Tones section, before Vocabulary: the four tones, two tones together, and tones that change.'],
    ['Setiap nada punya penjelasan dan garis yang menunjukkan naik turunnya suara. Latihannya: dengar dan pilih nadanya, ketik yang kamu dengar, dan ucapkan sendiri.', 'Each tone has an explanation and a line that shows how the voice moves. You practice by picking the tone you hear, typing what you hear, and saying it yourself.'],
    ['Kosakata Mandarin disusun ulang menjadi 30 topik yang lebih jelas, seperti Keluarga, Pekerjaan, Buah, Cuaca, Transportasi, dan Warna, dengan 281 kata.', 'The Chinese vocabulary is sorted again into 30 clearer topics, such as Family, Jobs, Fruit, Weather, Transport and Colors, with 281 words.'],
    ['Semua suara Mandarin sekarang dari penutur asli. Suara komputer sudah tidak dipakai.', 'All Chinese sounds are now from native speakers. The computer voice is gone.'],
    ['Halaman topik tidak lagi punya ruang kosong yang panjang di bawahnya.', 'Topic pages no longer have a long empty space at the bottom.'],
  ]],
  ['7.0.0', '2026-12-27', [
    ['Belajar Bahasa Mandarin: 180 kata dalam 9 topik, mulai dari nada, salam, dan angka. Pilih bahasanya di halaman Belajar.', 'Learn Chinese (Mandarin): 180 words in 9 topics, starting with tones, greetings and numbers. Choose the language on the Learn page.'],
    ['Setiap kata punya karakter, pinyin dengan nada, arti, dan suara, juga latihan dan ujian membaca, menulis, dan berbicara.', 'Every word has its characters, pinyin with tones, meaning and sound, with practice and exams for reading, writing and speaking.'],
    ['Tes bicara Mandarin memeriksa bunyi dan nadanya.', 'The Chinese speaking test checks the sounds and the tones.'],
    ['Topik Mandarin juga bisa dicentang sebagai kategori kuis.', 'The Chinese topics can be ticked as quiz categories too.'],
  ]],
  ['6.1.0', '2026-12-27', [
    ['Setelah soal pengetahuan umum dijawab, muncul penjelasan singkat. Soal yang salah dan penjelasannya juga ada di akhir kuis.', 'After each general knowledge question there is a short explanation. The ones you got wrong are listed with it at the end too.'],
  ]],
  ['6.0.1', '2026-12-27', [
    ['Daftar kategori kuis hanya menampilkan nama kategorinya. Jumlah soal diatur di Jumlah Soal, lalu diambil acak dari kategori yang kamu pilih.', 'The quiz categories show only their names. Number of Questions sets how many are asked, picked at random from the categories you choose.'],
  ]],
  ['6.0.0', '2026-12-27', [
    ['Kuis sekarang tentang pengetahuan umum: geografi, sejarah, negara, sains, hewan, mobil, senjata, olahraga, makanan, dan teknologi, masing-masing 50 soal.', 'The quiz is now about general knowledge: geography, history, nations, science, animals, cars, weapons, sports, food and technology, with 50 questions each.'],
    ['Pilih kategori kuis dengan checklist. Beberapa kategori bisa dicampur, juga dengan bahasa Jepang.', 'Choose the quiz categories from a checklist. You can mix several, with Japanese too.'],
    ['Belajar Katakana: semua huruf dan 80 kata.', 'Learn Katakana: all the letters and 80 words.'],
    ['Belajar Kanji: 110 kanji dan kata untuk pemula, dengan suara, latihan, dan ujian.', 'Learn Kanji: 110 kanji and words for beginners, with sound, practice and exams.'],
  ]],
  ['5.5.1', '2026-12-27', [
    ['Tombol Sebelumnya dan Berikutnya dihapus dari menu Kata. Pilih langsung dari daftarnya.', 'Previous and Next are gone from the Word page. Pick straight from the list.'],
  ]],
  ['5.5.0', '2026-12-27', [
    ['Di menu Kata, kartu ada di kiri dan daftar yang bisa digulir dan dicari ada di kanan.', 'On the Word page, the card is on the left, with a list to scroll and search on the right.'],
  ]],
  ['5.4.0', '2026-12-27', [
    ['Kartu dan Kosakata digabung dalam satu halaman. Pilih satu di daftar untuk membuka kartunya.', 'Cards and Words are now one page. Pick one in the list to open its card.'],
    ['Kartu selalu menampilkan cara baca dan arti.', 'Cards always show the reading and meaning.'],
  ]],
  ['5.3.0', '2026-12-27', [
    ['Di tes berbicara kuis singkat, kamu bisa mendengarkan rekamanmu dan merekam ulang sebelum menekan Periksa Jawaban.', "In the short quiz's speaking test, you can listen to your recording and make it again before you press Check My Answer."],
    ['Pelajaran baru selesai setelah semua soal berbicaranya benar. Yang salah muncul lagi di akhir.', 'A lesson is finished only once its speaking questions are all right. Wrong ones come back at the end.'],
  ]],
  ['5.2.0', '2026-12-27', [
    ['Kuis singkat di setiap pelajaran sekarang juga berisi tes berbicara.', 'The short quiz in every lesson now has a speaking test too.'],
    ['Keluar Akun pindah ke Pengaturan.', 'Sign Out moved to Settings.'],
  ]],
  ['5.1.2', '2026-12-27', [
    ['Pemeriksa ucapan lebih mengenal pengucapan orang Indonesia, terutama huruf u dan o seperti ku dan ko.', 'The speaking check knows Indonesian pronunciation better, mainly u and o as in ku and ko.'],
  ]],
  ['5.1.1', '2026-12-27', [
    ['Menu atas di HP dirapikan menjadi satu baris.', 'The menu at the top fits neatly in one row on phones.'],
  ]],
  ['5.1.0', '2026-12-26', [
    ['Nomor versi memakai tiga angka dan tampil di halaman depan.', 'Versions have three numbers and show on the home page.'],
  ]],
  ['5.0.0', '2026-12-26', [
    ['Menu Info Pembaruan.', "The What's New menu."],
    ['Semua pengaturan baru berlaku setelah kamu memilih Simpan, dan bisa dibatalkan.', 'Settings change only when you choose Save, and can be cancelled.'],
    ['Mengganti username sekarang memerlukan password.', 'Changing your username now needs your password.'],
    ['Halaman depan menampilkan nickname, dan nickname diganti lewat Pengaturan.', 'The home page shows your nickname, which you change in Settings.'],
    ['Suara lebih cepat terdengar setelah tombol Dengarkan ditekan.', 'Sounds start sooner after you press Listen.'],
  ]],
  ['4.2.0', '2026-12-26', [
    ['Pengatur volume suara.', 'A sound volume setting.'],
    ['Suara setiap huruf dibuat ulang dengan nada yang lebih alami.', 'Every letter has a new, more natural sound.'],
    ['Pilihan jawaban diambil dari huruf yang setara.', 'Answer choices are letters of the same kind.'],
    ['Pilihan Kuis dan Belajar pindah ke kanan atas.', 'Quiz and Learn moved to the top right.'],
  ]],
  ['4.1.0', '2026-12-26', [
    ['Aplikasi memeriksa ucapanmu saat latihan berbicara.', 'The app checks what you say in speaking practice.'],
  ]],
  ['4.0.0', '2026-12-26', [
    ['Ujian membaca, menulis, dan berbicara untuk setiap topik.', 'Reading, writing and speaking exams for each topic.'],
    ['Username dan nickname bisa diganti.', 'You can change your username and nickname.'],
    ['Progres lebih cepat muncul di perangkat lain.', 'Progress shows up faster on your other devices.'],
  ]],
  ['3.1.0', '2026-12-26', [
    ['Latihan mengetik dan berbicara.', 'Typing and speaking practice.'],
    ['Huruf dibagi menjadi hiragana dasar, dakuten, handakuten, dan huruf gabungan.', 'Letters are split into basic hiragana, dakuten, handakuten and combined letters.'],
    ['Target harian dan halaman Pengaturan.', 'A daily goal and a Settings page.'],
  ]],
  ['3.0.0', '2026-12-26', [
    ['Akun dengan username dan password, supaya progres belajar tersimpan.', 'Accounts with a username and password, so that your progress is kept.'],
    ['Progres belajar dan tes harian.', 'Learning progress and a daily assessment.'],
    ['Rekaman penutur asli bahasa Jepang untuk banyak kata.', 'Recordings of native Japanese speakers for many words.'],
  ]],
  ['2.0.0', '2026-12-26', [
    ['Mode belajar dengan kartu, daftar kata, dan pelajaran.', 'A learning mode with cards, word lists and lessons.'],
    ['Bahasa Indonesia dan Inggris.', 'Indonesian and English.'],
  ]],
  ['1.4.0', '2026-12-26', [
    ['Tombol Dengarkan yang membacakan jawaban.', 'A Listen button that reads the answer aloud.'],
  ]],
  ['1.3.0', '2026-12-26', [
    ['Pemain menandai siap sebelum permainan dimulai.', 'Players mark themselves ready before a game starts.'],
    ['Jeda antar soal, waktu per soal, dan tabel peringkat.', 'Pauses between questions, time per question and a leaderboard.'],
  ]],
  ['1.2.1', '2026-12-26', [
    ['Pemain dari jaringan internet yang berbeda sekarang bisa bergabung.', 'Players on different networks can now join each other.'],
  ]],
  ['1.2.0', '2026-12-26', [
    ['Masuk room cukup dengan kode 5 huruf dan angka.', 'Join a room with just a code of 5 letters and digits.'],
  ]],
  ['1.1.0', '2026-12-26', [
    ['Soal kalimat beserta artinya, dan pilihan jumlah soal.', 'Phrases with their meanings, and a choice of how many questions.'],
  ]],
  ['1.0.0', '2026-12-26', [
    ['Kuis hiragana pertama untuk banyak pemain.', 'The first hiragana quiz for several players.'],
  ]],
];

const [[LATEST]] = UPDATES;

const kindOf = version => { const [, small, fix] = version.split('.').map(Number); return fix ? 'fixes' : small ? 'smallFeature' : 'bigFeature'; };

function drawNew() { $('newsDot').hidden = store.get('news') === LATEST; }

function openNews() {
  store.set('news', LATEST);
  drawNew();
  show('news');
  $('newsTitle').focus({ preventScroll: true });
}

export function setUpNews(onBack) {
  const day = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' });
  $('newsList').append(...UPDATES.map(([version, date, changes]) => {
    const update = el('li', undefined, 'panel');
    const list = el('ul');
    list.append(...changes.map(change => el('li', change[language === 'id' ? 0 : 1])));
    update.append(el('h3', t('version', version)), el('p', `${day.format(new Date(date))} · ${t(kindOf(version))}`), list);
    return update;
  }));
  $('versionNow').textContent = LATEST;
  $('openNews').addEventListener('click', openNews);
  $('newsBack').addEventListener('click', onBack);
  drawNew();
}
