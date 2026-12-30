# Tuntun

Pemandu perjalanan di browser untuk orang Indonesia yang bepergian ke negara dengan bahasa dan budaya berbeda.

| Halaman | Fungsi |
| --- | --- |
| Beranda | Jam, cuaca, sapaan, kurs ke rupiah, dan nomor darurat di tujuan |
| Kamera | Foto papan, menu, atau label. Terjemahan muncul di atas tulisannya |
| Sekitar | Peta 3D dengan air minum, toilet, mushola, dan sembilan jenis tempat lain di dekat pengguna, lalu panduan jalan kaki ke sana. Tokohnya digerakkan sensor langkah dan kompas HP, dan dikoreksi GPS. Data sensor tidak dikirim ke mana pun. Mode street view menampilkan jalan dari setinggi mata: foto asli dari relawan kalau ada, gambar 3D kalau belum ada, dan tombol ke Google Street View di titik yang sama |
| Rute | Cari tempat dan fasilitas sekitar, rute jalan kaki, sepeda, mobil, panduan suara per belokan, dan kartu alamat untuk sopir |
| Bicara | Terjemahan dua arah dengan suara, dan 12 frasa siap pakai |
| Budaya | Etika, tip, makanan halal, transportasi, dan tempat ibadah |
| Tanya | Chat dengan pemandu AI |

## Menjalankan

```bash
npm install
npm run dev
```

Kamera, mikrofon, dan lokasi hanya aktif di `localhost` atau alamat https. Server `npm run dev` ditujukan untuk komputer ini saja, jadi untuk mencoba di ponsel, pasang situsnya di hosting yang memberi alamat https.

## Mengaktifkan AI

Tanpa akses Claude, foto dibaca di perangkat dan diterjemahkan oleh MyMemory yang gratis, dan halaman Tanya tidak aktif. Dengan akses Claude, pembacaan foto, terjemahan, panduan negara lain, dan chat memakai model `claude-opus-5-6`.

Pembaca di perangkat memakai PaddleOCR (`lib/reader.worker.ts`). Modelnya diunduh dari Hugging Face saat foto pertama, 13 sampai 31 MB tergantung aksara, lalu disimpan di browser. Bahasa Vietnam, Khmer, Lao, Burma, Sinhala, dan Georgia dibaca Tesseract, yang juga jadi cadangan kalau PaddleOCR gagal jalan. Versi `ppu-paddle-ocr` dikunci karena ambang deteksinya diubah dari dalam; uji ulang dengan foto papan sungguhan sebelum menaikkannya.

- Di komputer sendiri: `ant auth login   # atau isi ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`, lalu isi `TUNTUN_AI=on` di `.env.local`.
- Di server: isi `ANTHROPIC_API_KEY` di pengaturan rahasia layanan hosting.

Pemakaian AI berbayar. Pasang batas belanja di Claude Console sebelum situs dibuka untuk umum, karena pembatas laju di aplikasi hanya menghitung per proses server.

## Layanan luar

Semuanya gratis dan tanpa kunci, dengan batas pemakaian wajar. Untuk lalu lintas besar, pakai layanan berbayar atau server sendiri.

| Layanan | Untuk | Data yang dikirim |
| --- | --- | --- |
| OpenFreeMap | Peta | Area peta yang dilihat |
| Overture Maps | Denah, tinggi, bentuk atap, dan warna gedung di halaman Sekitar | Petak peta di sekitar pengguna |
| GSI (Jepang), IGN (Prancis), NLSC (Taiwan) | Foto udara resmi | Petak peta di sekitar pengguna |
| Project PLATEAU (Jepang) | Gedung 3D dengan foto dinding asli | Petak gedung di sekitar pengguna. Kode kotanya dicari di GSI dengan posisi yang dibulatkan ke sekitar 10 m |
| Photon (komoot) | Pencarian tempat | Kata pencarian dan posisi |
| Nominatim (OpenStreetMap) | Cadangan pencarian tempat saat Photon mati | Kata pencarian dan posisi |
| Overpass (OpenStreetMap) | Rincian tempat di halaman Sekitar. Kalau server penuh, dipakai tempat dari data peta OpenFreeMap | Koordinat pusat pencarian |
| Panoramax, KartaView | Foto jalan di mode street view | Petak peta di sekitar pengguna, bukan koordinat persisnya |
| FOSSGIS OSRM | Rute | Titik awal dan tujuan |
| Open-Meteo | Cuaca dan zona waktu | Koordinat tujuan |
| ExchangeRate-API | Kurs | Kode mata uang |
| Hugging Face, jsDelivr | Unduhan model dan mesin pembaca foto, sekali per perangkat | Tidak ada isi foto |
| MyMemory | Terjemahan mode gratis, 5.000 karakter per hari per alamat IP | Teks yang diterjemahkan |
| Pengenal suara browser | Mikrofon di halaman Bicara | Suara, ke pembuat browser (misalnya Google atau Apple) |
| Claude API | Fitur AI | Foto, teks, dan nama kota |

Photon adalah server demo tanpa jaminan ketersediaan. Nominatim punya [aturan pemakaian](https://operations.osmfoundation.org/policies/nominatim/) yang wajib diikuti: paling banyak 1 permintaan per detik untuk seluruh pengguna situs, tanpa saran sambil mengetik, hasil disimpan sementara, dan sumber OpenStreetMap dicantumkan. Kalau pengguna situs sudah banyak, ganti keduanya dengan layanan berbayar atau server sendiri.

## Gedung 3D

Gedung di halaman Sekitar disusun di `lib/city`: `city.worker.ts` membaca data, `mesh.ts` membentuk dinding dan atap, dan `layer.ts` menggambarnya. Denahnya asli. Tinggi, bentuk atap, dan warna memakai data asli kalau tercatat. Kalau tidak, tinggi dan warnanya perkiraan yang umum di negara itu, dan letak jendelanya selalu rekaan. Pengecualiannya gedung berfoto di Jepang.

Daftar kota Jepang ada di `public/plateau.json`. Perbarui setahun sekali dengan `npm run plateau`.

## Menambah negara

Panduan budaya dan nomor darurat ada di `lib/countries.ts`, frasa di `lib/phrases.ts`. Periksa nomor darurat ke sumber resmi sebelum menambahkannya.
