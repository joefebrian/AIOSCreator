=== AIOSCreator · UGC Carousel Recreate + UI pass · ONE PROMPT (C1–C3) ===
Prompt ini menggantikan semua prompt carousel sebelumnya (termasuk NEXT_PROMPT_C1). Kerjakan dari atas ke bawah dalam satu run.
Sebelum mulai, simpan prompt ini sebagai docs/ugc-factory-v3/CAROUSEL_SPEC.md. File itu jadi sumber kebenaran untuk carousel dan UI, dan menang atas PRD v4.1 kalau bertentangan.

-------------------------------------------------
0. ATURAN KERAS
-------------------------------------------------
- VIDEO DIPARKIR. Dilarang render video berbayar (Wan/Seedance/MAGI). Budget video = USD 0.
- Cap biaya run ini: USD 6 (gambar + LLM + VLM), semua lewat assertSpendAllowed. Kalau mau lewat, berhenti dan lapor.
- Jangan redesign /commerce/products, /create/motion, /create/characters, /create/short-drama. Datanya cuma dibaca.
- Kode baru di apps/web/lib/ugc-v3 dan apps/web/app/api/ugc. Model id hanya di ugc-v3.models.json.
- Tab Carousel TIDAK boleh pakai komponen/engine carousel lama. ugc-carousel*.ts dan factory-carousel*.ts jadi read-only untuk draft lama.
- Teks di slide dirender pakai kode (satori + @resvg/resvg-js, atau sharp + SVG). Model gambar wajib menghasilkan gambar TANPA teks.
- Jangan commit atau print key.
- Catat progres di docs/ugc-factory-v3/IMPLEMENTATION_LOG.md.

-------------------------------------------------
1. TUJUAN
-------------------------------------------------
Carousel UGC personal yang nunjukin produk DIPAKAI dalam hidup sehari-hari, sampai jadi bagian rutinitas yang berkelanjutan. Bukan spec sheet, bukan judul listing.

Dua mode:
- Recreate: sample carousel → versi produk lain + creator kita.
- Concept: pilih starter template, tanpa sample.

Sample bisa dari starter bawaan (§4) atau upload user (screenshot/URL). Run ini TIDAK menunggu upload.

-------------------------------------------------
2. C1 — UI SHELL /create/ugc (pilot desain)
-------------------------------------------------
- Header tunggal "UGC Factory". Di header ada:
  - segmented [Video | Carousel];
  - segmented [Recreate | Concept];
  - chip "Biaya sesi $x.xx".
  Hapus header nested lama ("UGC Generator / UGC Carousel").
- Layout desktop 1440: stepper kiri 280px | canvas tengah | inspector kanan 320px.
  - Stepper carousel: Sample → DNA → Brand & Produk → Copy → Gambar → Export.
  - Inspector: Brand, Produk (thumb + nama pendek), Creator (avatar), Market/bahasa, Model gambar (§6), warning.
- Mobile 390: inspector jadi bottom sheet, stepper jadi tab horizontal.
- Preview HP di canvas: frame 9:16 atau 4:5, carousel bisa di-swipe/klik panah, dot indicator, toggle teks on/off.
- Tab Video: pindahkan flow M1 ke layout ini. Hasil video jadi galeri kartu (thumbnail, durasi, biaya, status QC, Download), bukan player bertumpuk. Tidak ada render baru.
- Warning teknis (mis. "shop is not confirmed as the same SKU") jadi badge kuning kecil + tooltip.
- Tombol berbayar wajib menampilkan estimasi USD di dalam tombol, contoh "Generate 7 slide · ~$0.35".
- Empty state = 1 kalimat + 1 tombol. Loading = skeleton.
- Gaya: Tailwind + components/ui.tsx yang ada, tanpa UI library baru.
  - Token: spacing 4/8/12/16/24, radius 12 kartu / 8 input, satu aksen ungu brand, permukaan abu netral, teks 13/14/16/20/24, kontras AA, fokus keyboard keliatan.
- Tulis docs/ugc-factory-v3/UI_GUIDE.md (token + pola komponen). Halaman lain jangan diubah.

-------------------------------------------------
3. C2a — BRAND PROFILE
-------------------------------------------------
Simpan di data/db/ugc-v3.json → brands[]. Data dibaca dari Products/Campaigns.

Field:
- kategori, audience, tone (casual|hype|calm|expert|funny), price tier, market default;
- register per market (ID: "aku/kamu" atau "gue/lu"; MY: santai Melayu; SG/US: casual English; TH: casual Thai);
- kata wajib/terlarang;
- klaim yang boleh (link ke facts CONFIRMED);
- pronunciation/spelling nama produk.

"Draft otomatis": LLM bikin draft dari listing + facts, operator edit. Buat 1 profil Medicube dan 1 profil untuk produk ke-2 yang dipakai di demo §9.

-------------------------------------------------
4. C2b — STARTER SAMPLES (dibuat sendiri, fokus product utilisation & personal)
-------------------------------------------------
Buat 5 starter sebagai file: apps/web/lib/ugc-v3/carousel/starters/*.starter.json.

Bentuk file = CarouselDNA (§5) + metadata { id, name, why, bestFor[], legacyTypeIds[] }. Starter = sample bawaan, jadi masuk ke flow yang sama dengan sample upload.

Pola teks di bawah adalah POLA. LLM menulis kalimat baru per produk dan bahasa. Semua teks contoh bahasa Indonesia, register "aku/kamu" default.

(A) daily_routine — "Rutinitas aku yang sekarang ada {produk}-nya"
  7 slide, 9:16.
  1 hook | selfie, muka bangun tidur/sebelum tidur, produk di tangan | "POV: rutinitas {pagi/malam} aku yang akhirnya konsisten" (5–9 kata), style white_box_black_text, top
  2 context | lifestyle_no_product, meja/kasur/wastafel berantakan dikit | situasi sebelum rutinitas, 6–10 kata
  3 routine_step | pov_hands, langkah 1 (bukan produk) | "step 1: {langkah}" 3–7 kata
  4 routine_step | pov_hands, PRODUK dipakai | "step 2: {cara pakai produk sesuai fakta}" 4–9 kata
  5 routine_step | pov_hands / product_in_context | step 3 + kenapa urutannya begitu, 5–10 kata
  6 result | selfie/mirror, ekspresi lega, produk keliatan di background | kenapa rutinitas ini gampang dipertahanin (praktis/cepat/sensory), 6–12 kata. BUKAN klaim hasil
  7 cta | product_in_context di tempat biasa ia disimpan | "simpen buat rutinitas kamu" / ajakan santai, 3–7 kata

(B) problem_to_habit — "Masalah kecil sehari-hari → cara aku ngatasinnya tiap hari"
  6 slide, 9:16.
  1 hook | selfie ekspresi relatable | masalah kecil yang relatable, bentuk pertanyaan, 5–9 kata
  2 problem | lifestyle_no_product, momen masalahnya | detail situasi, 6–10 kata
  3 discovery | pov_hands buka/pegang produk | "terus aku coba bikin ini jadi kebiasaan" 5–9 kata
  4 point | pov_hands cara pakai | cara pakai sesuai fakta, 5–10 kata
  5 point | product_in_context, produk di spot yang selalu kelihatan (meja, tas, wastafel) | trik biar konsisten ("aku taruh di…"), 6–10 kata
  6 cta | selfie santai | ajakan + pertanyaan balik ke penonton, 4–8 kata

(C) how_i_use_it — "3 cara aku pakai {produk}"
  6 slide, 4:5.
  1 hook | flatlay produk + barang personal | "3 cara aku pakai {produk} (no. 3 paling sering)" 6–10 kata
  2 point | pov_hands use case 1 | judul cara 1 + 1 alasan, 5–10 kata
  3 point | pov_hands / lifestyle use case 2 | sama
  4 point | product_in_context use case 3 (on-the-go: tas/mobil/kantor) | sama
  5 proof | macro detail produk yang mendukung (tekstur/ukuran/kemasan) sesuai FAKTA | 1 fakta CONFIRMED, 4–9 kata
  6 cta | selfie | "kamu paling butuh yang nomor berapa?" 4–8 kata

(D) always_in_my_bag — "Barang yang selalu ada di {tas/meja/wastafel} aku"
  6 slide, 9:16.
  1 hook | flatlay isi tas/meja, produk salah satunya | "isi {tas} aku yang nggak pernah aku keluarin" 5–9 kata
  2 point | pov_hands barang personal lain (tanpa merek terbaca) | alasan singkat, 4–8 kata
  3 point | pov_hands PRODUK (hero) | kenapa selalu dibawa (praktis/ukuran/fungsi sesuai fakta), 6–10 kata
  4 point | product_in_context produk dipakai di luar rumah | momen pakai, 5–9 kata
  5 point | barang personal lain | 4–8 kata
  6 cta | selfie/mirror dengan tas | ajakan, 3–7 kata

(E) before_you_buy_honest — "Hal yang perlu kamu tahu sebelum beli {produk}"
  7 slide, 4:5.
  1 hook | selfie serius-santai pegang produk | "sebelum checkout {produk}, baca ini dulu" 5–8 kata
  2 point | macro kemasan/ukuran | fakta ukuran/isi CONFIRMED, 5–9 kata
  3 point | pov_hands cara pakai yang benar | 5–10 kata
  4 objection | pov_hands | 1 batasan jujur dari fakta (mis. "bukan buat {X}"), 5–10 kata. Kalau tidak ada faktanya, slide diganti tips penyimpanan
  5 point | product_in_context rutinitas | siapa yang paling cocok, 5–10 kata
  6 point | lifestyle | tips biar pemakaian konsisten, 5–10 kata
  7 cta | selfie | ajakan, 3–7 kata

Aturan bersama semua starter:
- "Berkelanjutan" ditunjukkan lewat RUTINITAS dan KEBIASAAN (cara pakai, tempat simpan, kenapa gampang diulang). JANGAN lewat durasi pemakaian palsu ("udah 3 bulan") atau klaim hasil. Creator AI tidak boleh punya riwayat pemakaian karangan.
- Slide yang butuh fakta tapi faktanya tidak ada → ganti dengan slide sensory/routine dan tandai.
- Barang personal lain: generik, tanpa merek terbaca.

-------------------------------------------------
5. C2c — CAROUSEL DNA (untuk upload user, dan format starter)
-------------------------------------------------
Intake upload:
- Utama: 2–20 gambar slide (drag & drop, bisa diurutkan ulang).
- Sekunder: URL photo-mode lewat ugc-reference-import.ts yang ada. Gagal → fallback upload. Jangan bikin scraper baru.
- Field rightsBasis. Gambar sample hanya referensi pola. Tidak pernah jadi gambar final atau identity ref.

DNA: 1 call VLM per slide + 1 call ringkasan. JSON strict:
CarouselDNA {
  id, sampleId, slideCount, aspect: "9:16"|"4:5"|"1:1",
  format, narrative, language, register,
  hook: { mechanism, pattern },
  captionPattern,
  slides: [{
    index,
    role: hook|context|problem|discovery|point|proof|objection|routine_step|result|cta,
    imageType: selfie|mirror|pov_hands|flatlay|product_in_context|lifestyle_no_product|screenshot|text_only|meme,
    personVisible, faceVisible, productVisible,
    scene, framing, lighting,
    text: {
      content (OCR, analisis saja), pattern, words, lines,
      position: top|center|bottom|custom, box?,
      style: white_stroke|white_box_black_text|black_box_white_text|notes_app|handwritten|plain_white|other,
      sizeRel, emoji
    } | null
  }]
}

UI DNA: deret thumbnail rasio asli + badge role/imageType + pola teks. Operator bisa koreksi lalu Lock. Untuk starter, thumbnail = kartu wireframe (ikon imageType + pola teks).

-------------------------------------------------
6. MODEL GAMBAR — DIPILIH, BUKAN DEFAULT
-------------------------------------------------
- Inspector punya selector "Model gambar" yang WAJIB dipilih sebelum generate. Tombol generate disabled sampai dipilih. Tidak ada preselect diam-diam.
- Opsi diambil dari engine image yang ready di engines.ts / ugc-v3.models.json. Tiap opsi menampilkan:
  - harga per gambar;
  - face sim terukur (qwen-image-3.0: 0.891; seedream-5-pro: 0.761 dari M0b);
  - catatan ("qwen: outfit kadang berubah → outfit lock aktif").
- Pilihan bisa di level run, dan bisa di-override per slide.
- Badge "Rekomendasi" (bukan default):
  - slide ber-orang → qwen-image-3.0;
  - slide produk-saja → model yang dipilih + composite foto produk asli kalau label rusak.
- Pilihan model tersimpan di lineage per slide.

-------------------------------------------------
7. C3 — COPY, GAMBAR, OVERLAY, EXPORT
-------------------------------------------------
Copy per slide:
- Input: DNA (role, pola, jumlah kata), Brand Profile, facts CONFIRMED, market/bahasa, persona creator.
- Kata ±20% dari pola.
- SATU bahasa per carousel. Validator tolak kalau >10% token bahasa lain, kecuali code-mixing yang diizinkan Brand Profile.
- Claims Ledger:
  - boleh: sensory/reaction/cara pakai first-person;
  - blok: klaim hasil, riwayat pemakaian, harga tanpa offer aktif, perbandingan merek.
- Larang judul listing mentah, spec dump, "This is a…".
- Output: teks + 2 alternatif per slide, imageBrief, factId?.
- Plus: caption post, 5–8 hashtag, disclosure (#ad + label AI sesuai platform).

Gambar per slide:
- Ref = foto creator + foto outfit + foto produk, sesuai faceVisible/personVisible/productVisible.
- Prompt dari imageType + scene + gaya foto HP: "photo taken on a phone, {front|rear} camera, slightly imperfect framing, natural window or lamp light, lived-in Indonesian home". Isi frame disebut eksplisit.
- Wajib: "no text, no letters, no captions, no watermark".
- Outfit lock: prompt menyebut outfit literal + ref foto outfit.
- screenshot/text_only/meme di sample → ganti jadi product_in_context dan tandai. Jangan bikin screenshot review palsu.
- QC per gambar:
  - OCR kosong;
  - face sim ≥ 0.548 kalau wajah terlihat;
  - outfit sama (VLM ya/tidak);
  - produk/label cocok (VLM + similarity).
  - Gagal → retake 1x. Label masih rusak → composite cutout foto produk asli (sharp: perspective + shadow sederhana).
- Approve per slide. Regenerate 1 slide tidak menyentuh slide lain.

Overlay:
- Font TikTok Sans (OFL, @fontsource/tiktok-sans; cek LICENSE). Noto Sans Thai untuk TH. Noto Color Emoji.
- Preset style:
  - white_stroke: stroke 6–8% ukuran huruf;
  - white_box_black_text: kotak putih rounded 12px, padding 0.35em;
  - black_box_white_text;
  - notes_app;
  - plain_white: shadow tipis.
- Posisi/ukuran ikut DNA. Auto-shrink. Maks 3 baris (hook 4 baris).
- Safe zone:
  - 9:16: hindari 14% atas, 20% bawah, 12% kanan;
  - 4:5: hindari 8% bawah.

Export:
- slides/01..NN.png (1080×1920 atau 1080×1350), carousel.zip, post.txt, lineage.json (sampleId/starterId, dnaId, brandId, productId, characterId, model per slide, prompt hash, seed, biaya).
- Tanpa auto-post.

-------------------------------------------------
8. HOOK LIBRARY (minimal di run ini)
-------------------------------------------------
- Entri dari slide 1 setiap DNA (starter + upload) dan dari Sample DNA video yang sudah ada.
- Field: mechanism, pattern, imageType, faceVisible, category, tone, market, skill/starterIds, thumbnail.
- Tombol "Cari hook buat brand ini" → 5 teratas:
  - filter keras: wajah tersedia; mechanism tidak butuh klaim yang tidak dimiliki brand;
  - skor: kemiripan brand 50%, performa 30% (kosong dulu), variasi mechanism 20%.
  - Tiap hasil: alasan 1 kalimat + teks hook yang sudah diadaptasi.
- Swap hook = tulis ulang + render ulang slide 1 saja.

-------------------------------------------------
9. DEMO WAJIB DI AKHIR RUN
-------------------------------------------------
- Carousel 1 (Concept): starter (A) daily_routine × Medicube Zero Pore Pad × Adhisti × ID.
- Carousel 2 (Recreate): pakai carousel 1 sebagai sample → produk LAIN dari Products yang paling cocok jadi rutinitas (pilih sendiri, sebutkan alasannya) × Adhisti × ID. Ini menguji recreate antar-produk.
- Carousel 3 (Concept): starter (C) how_i_use_it × produk ke-2 × ID.
- Varian hook: carousel 1 dengan hook #2 dari Hook Library (cuma slide 1 dirender ulang).
- Model gambar dipilih eksplisit di tiap run. Catat pilihan dan alasannya.

-------------------------------------------------
10. LAPORAN AKHIR (berhenti setelah ini, jangan lanjut ke fitur lain)
-------------------------------------------------
- Screenshot /create/ugc di 1440 dan 390: tab Carousel (preview HP) dan tab Video (galeri). Pakai Playwright Chromium kalau headless Edge gagal.
- Path 3 zip + 1 varian hook.
- Tabel per slide: carousel, slide, role, imageType, model, biaya, faceSim, OCR kosong?, outfit ok?, retake, composite?
- Total biaya vs cap $6.
- Daftar yang butuh keputusan Yusuf.

-------------------------------------------------
Patch 1
-------------------------------------------------
Lanjutan. Aturan keras di atas tetap berlaku: video $0, kode baru di lib/ugc-v3 + app/api/ugc, model id hanya di ugc-v3.models.json, empat halaman di luar scope tidak disentuh. Cap biaya patch ini: USD 2. Catat di IMPLEMENTATION_LOG.md.

1. Radio Model gambar harus bisa diklik di step mana pun. Pilihan disimpan di draft dan tetap ada setelah reload. Syarat lain (misalnya SKU) hanya men-disable tombol Generate, dengan alasan tertulis. Badge "SKU belum dikunci" diklik dan membuka step Brand & Produk.

2. Picker menambah muse-image-1.0 (cloud, sekitar $0.01, multi-ref, key di Settings) dan qwen-image-2.1 (lokal ComfyUI, INT8, 25 step, biaya cloud $0, tampil "lokal · GPU"). Kalau key atau worker mati, opsi tampil tapi disabled. qwen-image-2.1 memakai badge "Lisensi riset · cek sebelum iklan". Export yang memakai model itu memberi peringatan di layar dan di lineage, tidak diblok. Daftar di carousel.imageEngines[]. Uji 1 gambar per model baru: selfie Adhisti pegang Medicube, prompt sama. Catat face sim, outfit, dan label. Picker tanpa preselect. Badge Rekomendasi mengikuti angka nyata: face sim tertinggi untuk slide berwajah, label terbaik untuk slide produk.

3. Toggle "Orang di slide": Dengan wajah, Tangan saja, Tanpa orang. Mapping: selfie/mirror jadi pov_hands (tangan) atau product_in_context (tanpa orang); pov_hands tetap saat tangan, jadi flatlay saat tanpa orang. Ref wajah tidak dikirim. Tangan saja memakai hand ref dari slide tangan pertama yang lolos. QC wajah diganti: VLM tidak boleh melihat wajah (termasuk cermin), cek jari, cek label. Badge "diubah: …". Mode disimpan di lineage.

4. Editor teks di step Gambar dan Export. Klik slide, ubah teks, pilih alternatif, geser di safe zone, ukuran, style, perataan, emoji. Terapkan = re-render overlay saja, biaya $0. Undo/redo. Pelanggaran Claims Ledger jadi peringatan kuning. Export tetap bisa dan dicatat sebagai manual override.

5. Demo: screenshot inspector (4 model, radio bisa dipilih, badge lisensi). Carousel tangan saja: how_i_use_it × Medicube × ID. Carousel tanpa orang: always_in_my_bag × produk ke-2 × ID. Edit 1 slide (kata, geser ke bawah, black_box_white_text) dengan bukti biaya $0. Total vs cap $2. Berhenti setelah laporan.
