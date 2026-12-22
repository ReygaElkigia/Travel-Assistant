export type Emergency = { label: string; number: string };

export type Guide = {
  dos: string[];
  donts: string[];
  tipping: string;
  food: string;
  transport: string;
  worship: string;
};

export type Country = {
  code: string;
  name: string;
  lang: string;
  currency: string;
  emergency?: Emergency[];
  guide?: Guide;
};

const G: Record<string, { emergency: Emergency[]; guide: Guide }> = {
  JP: {
    emergency: [
      { label: "Polisi", number: "110" },
      { label: "Ambulans dan pemadam", number: "119" },
    ],
    guide: {
      dos: [
        "Antre rapi di garis peron dan beri jalan untuk penumpang yang turun dulu.",
        "Lepas sepatu di rumah, ryokan, dan restoran dengan lantai tatami.",
        "Simpan sampah sendiri. Tempat sampah umum jarang ada.",
        "Terima kartu, uang, atau barang dengan dua tangan.",
      ],
      donts: [
        "Jangan menelepon di kereta. Ubah ponsel ke mode senyap.",
        "Jangan menancapkan sumpit tegak di nasi, karena itu bagian dari ritual pemakaman.",
        "Jangan memotret orang, termasuk geiko dan maiko, tanpa izin.",
      ],
      tipping: "Tidak ada budaya tip. Uang lebih biasanya dikembalikan.",
      food: "Banyak kaldu ramen, saus, dan camilan memakai babi atau alkohol masak (mirin, sake). Tanyakan bahan, atau cari tempat berlabel halal.",
      transport: "Kartu IC seperti Suica atau Pasmo berlaku di sebagian besar kereta, bus, dan minimarket. Kereta terakhir umumnya sekitar tengah malam.",
      worship: "Di kuil Shinto, bungkuk sekali di gerbang torii, lalu cuci tangan di tempat air sebelum berdoa.",
    },
  },
  KR: {
    emergency: [
      { label: "Polisi", number: "112" },
      { label: "Ambulans dan pemadam", number: "119" },
      { label: "Info turis 24 jam", number: "1330" },
    ],
    guide: {
      dos: [
        "Beri dan terima barang dengan dua tangan, terutama dari orang yang lebih tua.",
        "Tunggu yang paling tua mulai makan lebih dulu.",
        "Kosongkan kursi prioritas di metro untuk lansia dan ibu hamil.",
      ],
      donts: [
        "Jangan menulis nama orang dengan tinta merah, karena dikaitkan dengan kematian.",
        "Jangan masuk rumah atau hanok dengan sepatu.",
        "Jangan berbicara keras di metro dan bus.",
      ],
      tipping: "Tip tidak diharapkan, termasuk di restoran dan taksi.",
      food: "Babi sangat umum, juga di dalam sup dan kimchi jjigae. Kawasan Itaewon di Seoul punya banyak restoran halal dekat masjid.",
      transport: "Kartu T-money berlaku di metro, bus, dan banyak taksi. Google Maps kadang kurang lengkap di sini. Naver Map atau KakaoMap lebih bisa diandalkan.",
      worship: "Di kuil Buddha, masuk lewat pintu samping, lepas sepatu, dan jangan memotret di ruang utama tanpa izin.",
    },
  },
  CN: {
    emergency: [
      { label: "Polisi", number: "110" },
      { label: "Ambulans", number: "120" },
      { label: "Pemadam", number: "119" },
    ],
    guide: {
      dos: [
        "Siapkan Alipay atau WeChat Pay sebelum berangkat. Banyak toko jarang menerima kartu asing.",
        "Bawa paspor untuk naik kereta cepat dan masuk banyak objek wisata.",
        "Bawa tisu sendiri untuk toilet umum.",
      ],
      donts: [
        "Jangan memberi jam dinding atau payung sebagai hadiah, karena bunyinya mirip kata untuk kematian dan perpisahan.",
        "Jangan memotret area militer, polisi, atau pemeriksaan keamanan.",
        "Jangan mengandalkan Google dan WhatsApp, karena diblokir di jaringan setempat.",
      ],
      tipping: "Tip tidak umum di restoran dan taksi.",
      food: "Cari tanda 清真 (qīngzhēn) untuk makanan halal. Kata 肉 saja di menu biasanya berarti daging babi.",
      transport: "Metro kota besar murah dan jelas. Untuk taksi, pesan lewat DiDi dan siapkan alamat dalam aksara Mandarin.",
      worship: "Di kuil, langkahi ambang pintu kayu dan jangan menginjaknya.",
    },
  },
  TH: {
    emergency: [
      { label: "Polisi", number: "191" },
      { label: "Polisi turis", number: "1155" },
      { label: "Ambulans", number: "1669" },
    ],
    guide: {
      dos: [
        "Balas salam wai dengan menangkupkan kedua tangan dan sedikit menunduk.",
        "Tutup bahu dan lutut saat masuk kuil dan istana.",
        "Berdiri diam saat lagu kebangsaan diputar pukul 08.00 dan 18.00 di tempat umum.",
      ],
      donts: [
        "Jangan menghina raja atau keluarga kerajaan. Itu pidana berat.",
        "Jangan menyentuh kepala orang atau mengarahkan telapak kaki ke orang dan patung Buddha.",
        "Perempuan jangan menyentuh biksu atau memberi barang langsung ke tangannya.",
      ],
      tipping: "Tidak wajib. Pembulatan tagihan atau sekitar 20 sampai 50 baht dihargai.",
      food: "Kaldu babi dan saus ikan umum dipakai. Cari logo halal hijau, atau kata อาหารฮาลาล.",
      transport: "Minta sopir taksi menyalakan argo, atau pesan lewat Grab dan Bolt. Sepakati harga tuk-tuk sebelum naik.",
      worship: "Lepas sepatu sebelum masuk ruang utama kuil. Jangan memanjat patung Buddha untuk berfoto.",
    },
  },
  VN: {
    emergency: [
      { label: "Polisi", number: "113" },
      { label: "Ambulans", number: "115" },
      { label: "Pemadam", number: "114" },
    ],
    guide: {
      dos: [
        "Menyeberang dengan langkah pelan dan tetap. Motor akan mengalir di sekitar Anda.",
        "Tawar harga dengan ramah di pasar.",
        "Lepas sepatu saat masuk rumah dan sebagian kuil.",
      ],
      donts: [
        "Jangan menyentuh kepala orang lain.",
        "Jangan memotret gedung militer atau polisi.",
        "Jangan menyerahkan ponsel atau paspor sebagai jaminan sewa motor.",
      ],
      tipping: "Tidak wajib. Tip kecil untuk pemandu dan sopir tur sudah lazim.",
      food: "Phở bò memakai sapi, tetapi kaldu dan daging lain sering dicampur babi (thịt lợn atau thịt heo). Cari kata chay untuk makanan nabati.",
      transport: "Grab dan Xanh SM memberi harga pasti. Hitung nol pada uang kertas, karena pecahannya mirip.",
      worship: "Pakai baju yang menutup bahu dan lutut di pagoda dan Mausoleum Ho Chi Minh.",
    },
  },
  SG: {
    emergency: [
      { label: "Polisi", number: "999" },
      { label: "Ambulans dan pemadam", number: "995" },
    ],
    guide: {
      dos: [
        "Berdiri di sisi kiri eskalator dan beri jalan di kanan.",
        "Kembalikan nampan setelah makan di hawker centre. Ini wajib.",
        "Tisu di meja hawker berarti kursi sudah dipesan.",
      ],
      donts: [
        "Jangan makan atau minum di MRT dan bus.",
        "Jangan membawa rokok elektronik. Memilikinya pun dilarang.",
        "Jangan membuang sampah sembarangan. Dendanya besar.",
      ],
      tipping: "Tidak perlu. Restoran biasanya sudah menambah 10% biaya layanan.",
      food: "Banyak gerai bersertifikat halal MUIS di hawker centre. Cari logonya di depan gerai.",
      transport: "Tempel kartu bank nirsentuh langsung di gerbang MRT dan bus.",
      worship: "Masjid Sultan menyediakan jubah pinjaman untuk pengunjung.",
    },
  },
  MY: {
    emergency: [{ label: "Polisi, ambulans, pemadam", number: "999" }],
    guide: {
      dos: [
        "Pakai tangan kanan untuk makan, memberi, dan menerima barang.",
        "Lepas sepatu saat masuk rumah dan masjid.",
        "Tunjuk arah dengan ibu jari, bukan telunjuk.",
      ],
      donts: [
        "Jangan menganggap semua kata sama artinya. Contohnya, 'percuma' berarti gratis dan 'pusing' berarti berputar.",
        "Jangan membahas ras dan agama dengan nada bercanda.",
        "Jangan membawa durian ke hotel dan kereta.",
      ],
      tipping: "Tidak diharapkan. Restoran besar kadang menambah 10% biaya layanan.",
      food: "Makanan halal mudah ditemukan. Cari logo JAKIM, dan perhatikan tanda non-halal di restoran Tionghoa.",
      transport: "Kartu Touch 'n Go dipakai di LRT, MRT, bus, dan tol. Grab tersedia di semua kota besar.",
      worship: "Masjid besar meminjamkan jubah. Jam kunjungan turis ditutup saat waktu salat.",
    },
  },
  SA: {
    emergency: [
      { label: "Darurat di Makkah, Madinah, Riyadh", number: "911" },
      { label: "Ambulans", number: "997" },
      { label: "Polisi di wilayah lain", number: "999" },
    ],
    guide: {
      dos: [
        "Pakai busana sopan yang longgar. Bahu dan lutut tertutup di tempat umum.",
        "Ucapkan salam lebih dulu dan pakai tangan kanan.",
        "Simpan alamat hotel dalam aksara Arab dan catat nomor gerbang masjid tempat Anda masuk.",
      ],
      donts: [
        "Jangan memotret orang, terutama perempuan, serta gedung pemerintah tanpa izin.",
        "Jangan membawa alkohol atau narkotika. Hukumannya sangat berat.",
        "Jangan memungut barang yang tergeletak di area Masjidil Haram.",
      ],
      tipping: "Tidak wajib. Sekitar 10% di restoran dihargai bila layanan belum termasuk.",
      food: "Semua makanan yang dijual resmi halal. Minum air secara teratur, karena udara sangat kering.",
      transport: "Kereta Haramain menghubungkan Makkah, Jeddah, dan Madinah. Untuk taksi, pakai Uber atau Careem agar harga jelas.",
      worship: "Hanya Muslim yang boleh masuk kota Makkah. Izin umrah dan kunjungan Raudhah diatur lewat aplikasi Nusuk.",
    },
  },
  TR: {
    emergency: [{ label: "Polisi, ambulans, pemadam", number: "112" }],
    guide: {
      dos: [
        "Terima teh yang ditawarkan pemilik toko. Itu keramahan, bukan kewajiban membeli.",
        "Tawar harga di Grand Bazaar, tetapi tidak di toko berlabel harga.",
        "Tutup bahu dan lutut di masjid. Perempuan memakai kerudung.",
      ],
      donts: [
        "Jangan menghina Atatürk, bendera, atau negara. Itu melanggar hukum.",
        "Jangan mengikuti ajakan orang asing ke bar. Tagihannya sering tidak wajar.",
        "Jangan masuk masjid untuk berwisata saat waktu salat.",
      ],
      tipping: "Sekitar 5 sampai 10% di restoran. Bulatkan ongkos taksi.",
      food: "Sebagian besar daging halal, tetapi tempat yang menjual alkohol tetap umum. Air keran sebaiknya tidak diminum.",
      transport: "İstanbulkart berlaku di metro, trem, bus, dan feri. Pastikan argo taksi menyala.",
      worship: "Lepas sepatu dan bawa dalam kantong plastik yang disediakan di pintu masjid.",
    },
  },
  FR: {
    emergency: [
      { label: "Semua darurat", number: "112" },
      { label: "Ambulans", number: "15" },
      { label: "Polisi", number: "17" },
    ],
    guide: {
      dos: [
        "Ucapkan 'Bonjour' setiap kali masuk toko atau sebelum bertanya. Tanpa itu Anda dianggap tidak sopan.",
        "Minta 'une carafe d'eau' untuk air putih gratis di restoran.",
        "Simpan tiket metro sampai keluar stasiun, karena sering ada pemeriksaan.",
      ],
      donts: [
        "Jangan menandatangani petisi dari orang asing di dekat objek wisata. Itu modus copet.",
        "Jangan memanggil pelayan dengan 'garçon'. Pakai 'excusez-moi'.",
        "Jangan memakai pakaian yang menutup wajah di ruang publik, karena dilarang undang-undang.",
      ],
      tipping: "Layanan sudah termasuk (service compris). Tambah satu atau dua euro bila puas.",
      food: "Babi muncul sebagai jambon, lardons, dan porc. Cari kata halal, banyak di Barbès dan Belleville, Paris.",
      transport: "Di Paris, isi kartu Navigo Easy untuk metro dan bus. Jaga tas di jalur metro yang ramai turis.",
      worship: "Gereja terbuka untuk umum. Bicara pelan dan hindari berkeliling saat misa.",
    },
  },
};

// kode, nama, bahasa utama, mata uang
const BASE: [string, string, string, string][] = [
  ["JP", "Jepang", "ja", "JPY"], ["KR", "Korea Selatan", "ko", "KRW"], ["CN", "Tiongkok", "zh", "CNY"],
  ["TW", "Taiwan", "zh-TW", "TWD"], ["HK", "Hong Kong", "zh-TW", "HKD"], ["MO", "Makau", "zh-TW", "MOP"],
  ["TH", "Thailand", "th", "THB"], ["VN", "Vietnam", "vi", "VND"], ["SG", "Singapura", "en", "SGD"],
  ["MY", "Malaysia", "ms", "MYR"], ["ID", "Indonesia", "id", "IDR"], ["PH", "Filipina", "tl", "PHP"],
  ["KH", "Kamboja", "km", "KHR"], ["LA", "Laos", "lo", "LAK"], ["MM", "Myanmar", "my", "MMK"],
  ["BN", "Brunei", "ms", "BND"], ["IN", "India", "hi", "INR"], ["NP", "Nepal", "ne", "NPR"],
  ["LK", "Sri Lanka", "si", "LKR"], ["MV", "Maladewa", "en", "MVR"], ["SA", "Arab Saudi", "ar", "SAR"],
  ["AE", "Uni Emirat Arab", "ar", "AED"], ["QA", "Qatar", "ar", "QAR"], ["OM", "Oman", "ar", "OMR"],
  ["JO", "Yordania", "ar", "JOD"], ["EG", "Mesir", "ar", "EGP"], ["MA", "Maroko", "ar", "MAD"],
  ["TN", "Tunisia", "ar", "TND"], ["TR", "Turki", "tr", "TRY"], ["UZ", "Uzbekistan", "uz", "UZS"],
  ["KZ", "Kazakhstan", "ru", "KZT"], ["GE", "Georgia", "ka", "GEL"], ["RU", "Rusia", "ru", "RUB"],
  ["FR", "Prancis", "fr", "EUR"], ["DE", "Jerman", "de", "EUR"], ["AT", "Austria", "de", "EUR"],
  ["CH", "Swiss", "de", "CHF"], ["IT", "Italia", "it", "EUR"], ["ES", "Spanyol", "es", "EUR"],
  ["PT", "Portugal", "pt", "EUR"], ["NL", "Belanda", "nl", "EUR"], ["BE", "Belgia", "nl", "EUR"],
  ["GB", "Inggris Raya", "en", "GBP"], ["IE", "Irlandia", "en", "EUR"], ["GR", "Yunani", "el", "EUR"],
  ["CZ", "Ceko", "cs", "CZK"], ["HU", "Hungaria", "hu", "HUF"], ["PL", "Polandia", "pl", "PLN"],
  ["HR", "Kroasia", "hr", "EUR"], ["DK", "Denmark", "da", "DKK"], ["SE", "Swedia", "sv", "SEK"],
  ["NO", "Norwegia", "no", "NOK"], ["FI", "Finlandia", "fi", "EUR"], ["IS", "Islandia", "is", "ISK"],
  ["US", "Amerika Serikat", "en", "USD"], ["CA", "Kanada", "en", "CAD"], ["MX", "Meksiko", "es", "MXN"],
  ["BR", "Brasil", "pt", "BRL"], ["AR", "Argentina", "es", "ARS"], ["PE", "Peru", "es", "PEN"],
  ["AU", "Australia", "en", "AUD"], ["NZ", "Selandia Baru", "en", "NZD"], ["ZA", "Afrika Selatan", "en", "ZAR"],
  ["KE", "Kenya", "sw", "KES"], ["TZ", "Tanzania", "sw", "TZS"],
];

const COUNTRIES = new Map<string, Country>(
  BASE.map(([code, name, lang, currency]) => [code, { code, name, lang, currency, ...G[code] }]),
);

export function getCountry(code?: string): Country | undefined {
  return code ? COUNTRIES.get(code.toUpperCase()) : undefined;
}

/** nama Indonesia, kode BCP 47 untuk suara, kode Tesseract untuk membaca tulisan di foto */
export const LANGS: Record<string, { name: string; speech: string; ocr?: string }> = {
  id: { name: "Indonesia", speech: "id-ID", ocr: "ind" },
  en: { name: "Inggris", speech: "en-US", ocr: "eng" },
  ja: { name: "Jepang", speech: "ja-JP", ocr: "jpn" },
  ko: { name: "Korea", speech: "ko-KR", ocr: "kor" },
  zh: { name: "Mandarin", speech: "zh-CN", ocr: "chi_sim" },
  "zh-TW": { name: "Mandarin tradisional", speech: "zh-TW", ocr: "chi_tra" },
  th: { name: "Thai", speech: "th-TH", ocr: "tha" },
  vi: { name: "Vietnam", speech: "vi-VN", ocr: "vie" },
  ms: { name: "Melayu", speech: "ms-MY", ocr: "msa" },
  ar: { name: "Arab", speech: "ar-SA", ocr: "ara" },
  tr: { name: "Turki", speech: "tr-TR", ocr: "tur" },
  fr: { name: "Prancis", speech: "fr-FR", ocr: "fra" },
  de: { name: "Jerman", speech: "de-DE", ocr: "deu" },
  it: { name: "Italia", speech: "it-IT", ocr: "ita" },
  es: { name: "Spanyol", speech: "es-ES", ocr: "spa" },
  pt: { name: "Portugis", speech: "pt-PT", ocr: "por" },
  nl: { name: "Belanda", speech: "nl-NL", ocr: "nld" },
  ru: { name: "Rusia", speech: "ru-RU", ocr: "rus" },
  hi: { name: "Hindi", speech: "hi-IN", ocr: "hin" },
  el: { name: "Yunani", speech: "el-GR", ocr: "ell" },
  cs: { name: "Ceko", speech: "cs-CZ", ocr: "ces" },
  hu: { name: "Hungaria", speech: "hu-HU", ocr: "hun" },
  pl: { name: "Polandia", speech: "pl-PL", ocr: "pol" },
  hr: { name: "Kroasia", speech: "hr-HR", ocr: "hrv" },
  da: { name: "Denmark", speech: "da-DK", ocr: "dan" },
  sv: { name: "Swedia", speech: "sv-SE", ocr: "swe" },
  no: { name: "Norwegia", speech: "nb-NO", ocr: "nor" },
  fi: { name: "Finlandia", speech: "fi-FI", ocr: "fin" },
  is: { name: "Islandia", speech: "is-IS", ocr: "isl" },
  tl: { name: "Tagalog", speech: "fil-PH", ocr: "tgl" },
  km: { name: "Khmer", speech: "km-KH", ocr: "khm" },
  lo: { name: "Lao", speech: "lo-LA", ocr: "lao" },
  my: { name: "Burma", speech: "my-MM", ocr: "mya" },
  ne: { name: "Nepal", speech: "ne-NP", ocr: "nep" },
  si: { name: "Sinhala", speech: "si-LK", ocr: "sin" },
  uz: { name: "Uzbek", speech: "uz-UZ", ocr: "uzb" },
  ka: { name: "Georgia", speech: "ka-GE", ocr: "kat" },
  sw: { name: "Swahili", speech: "sw-KE", ocr: "swa" },
};

export const langName = (code: string) => LANGS[code]?.name ?? code;
export const isRtl = (code: string) => code === "ar";
