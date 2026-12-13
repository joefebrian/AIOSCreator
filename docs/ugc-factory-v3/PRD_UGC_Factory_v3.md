# PRD — AIOSCreator UGC Factory v3 (UGC Video + UGC Carousel)

Versi 3.0 · 11 Des 2026 · Owner: Yusuf (P2P Labs) · Builder: Grok Build
Status: siap di-handoff. Menggantikan engine di `/create/ugc-factory` dan `/create/ugc-generator/carousel`.

Out of scope (jangan di-redesign, cuma di-consume as-is): `/commerce/products`, `/create/motion`, `/create/characters`, `/create/short-drama`.

---

## 0. TL;DR

**Rekomendasi: rebuild total kedua menu jadi satu pipeline "Reference → DNA → Remake".** Jangan tambal wizard yang sekarang. Masalahnya bukan di model, tapi di 4 lapisan yang bolong:

1. **Reference "dilihat" buta.** Video 30 detik dianalisis cuma dari 6 frame (1 frame tiap ~5 detik), nggak ada yang pas di cut. Hook 0–3 detik cuma dapet 1 frame. Jadi gimana mau replicate?
2. **Prompt-nya isinya larangan, bukan arahan visual.** ~60% kalimat prompt itu "Do not…". Nggak ada satu kalimat pun yang ngejelasin kayak apa sih UGC itu (kamera HP, handheld, depan kamera, ruangan berantakan, room tone).
3. **Script dilarang terdengar kayak manusia.** Rule "Dialog starts with I" dan larangan pengalaman personal bikin VO jadi suara announcer. UGC itu justru first-person.
4. **Identitas & produk nggak di-lock per shot.** Di jalur Wan, tiap beat di-render **tanpa gambar creator dan tanpa gambar produk**. Hasilnya tiap shot orangnya beda, produknya halu.

Ditambah: **nggak ada post-production UGC** (jump cut, caption per kata, punch-in, room tone). Plus **Magi belum ke-wire sama sekali** di repo.

v3 mecahin ini dengan:

- **Reference DNA**: dekonstruksi per shot. Frame diambil di tiap cut, hook 0–3 detik dianalisis padat, transkrip per kata, dan peta jeda/filler.
- **Asset Lock**: Character (dari `/create/characters`), Product (dari `/commerce/products`), dan Voice master dikunci sebelum render.
- **Shot Router**: tiap shot dikirim ke model yang paling cocok (Wan 3.0 / Seedance 2.5 / MAGI-2), selalu dengan ref identitas + produk + audio.
- **UGC Edit Pass**: semua "rasa UGC" yang sebenarnya hidup di editing, di-otomasi.
- **QC Loop**: skor konsistensi wajah, fidelity produk, lip-sync, dan kemiripan pacing vs reference. Shot jelek di-retake otomatis dalam budget.

---

## 1. Diagnosa repo (bukti di kode)

Commit yang direview: `07d6586` (12 Des 2026).

### 1.1 Engine terfragmentasi
Ada minimal 5 jalur yang overlap:

| Jalur | File |
|---|---|
| Wizard (halaman aktif `/create/ugc-factory`) | `components/create/FactoryWizard.tsx` (1.291 baris), `lib/factory-wizard*.ts` |
| Board v2 | `lib/ugc-factory-v2.ts` (2.394 baris), `app/api/ugc-factory/v2` |
| Legacy board | `app/create/ugc-factory/legacy-board.tsx`, `lib/ugc-factory-board.ts` |
| Reference workspace di Commerce | `components/commerce/FactoryReferenceWorkspace.tsx`, `UgcReferences.tsx` |
| 2 engine carousel | `lib/ugc-carousel.ts` (menu UGC Carousel) + `lib/factory-carousel.ts` (di product detail) |

Ada 33 recipe + 5 "pilot", tiga mode (duplicate/adapt/new), dan dua penulis script. Builder dan user sama-sama nggak punya satu mental model.

### 1.2 Analisis reference terlalu tipis
- `lib/media-frame.ts → extractPromptStills` + `research-flow.ts → extractFrameCount`: video ≤30 detik = **6 frame, jaraknya rata**, bukan di titik cut.
- `ffmpeg select='gt(scene,0.20)'` sebenarnya sudah nemu cut, tapi **frame nggak diambil di cut itu**.
- `transcribeStoredAudio`: `whisper-1` dengan `timestamp_granularities=segment`. **Nggak ada timestamp per kata**, jadi nggak bisa ngukur WPM, jeda, filler, atau jump cut.
- `VISION_SYSTEM`: output-nya `framing/actions/onScreen/pacing` dalam teks bebas. Nggak ada shot type, gerak kamera, device (selfie/rear), eye-line, gaya teks on-screen, transisi, atau efek edit.
- `buildBlueprint`: kalau vision gagal, fallback ke `"Follow the reference motion in this window."` Model video nggak bisa ngapa-ngapain sama kalimat itu.
- Ringkasan reference (`readDuplicateReference`) pakai **LLM teks** (DeepSeek Flash) dari teks evidence. Model ini nggak pernah liat videonya.

### 1.3 Prompt video anti-UGC
- `seedancePrompt`, `duplicateEditPrompt`, `editPrompt`, `compileNativeScene` didominasi negasi: "Do not copy…", "Do not redraw…", "No burned-in captions…". Model video sering justru ke-prime sama objek yang disebut di kalimat negatif.
- `creatorStillPrompt`: *"Waist-up, facing the camera, plain indoor wall, soft daylight. Hands out of frame."* Itu foto KTP / stock avatar. **Semua video lalu di-anchor ke foto yang paling nggak UGC.**
- Nggak ada deskripsi device/lensa/handheld/exposure. Hasil default model = sinematik, bersih, terlalu rapi.

### 1.4 Script dikebiri
- `dialogIssues`: reject kalau VO diawali "I", reject testimonial, dan nggak boleh "personal usage".
- Niatnya bener (jangan ngarang klaim). Tapi implementasinya membunuh register UGC. Solusi v3: **Claims Ledger** (bagian 7.3) yang misahin *experience framing* dari *product claim*.

### 1.5 Konsistensi rusak
- `factory-wan-run.ts → runFactoryWan`: loop per beat, manggil `dashscopeWan3Video({ prompt, durationSec, sound: true })`. **Tanpa `stillPath`, tanpa product image, tanpa reference_audio.** `creatorLook` cuma kalimat teks. Jadi tiap shot = orang baru + produk karangan + suara baru.
- `dashscope-wan.ts`: adapter maksimal 1 still + 4 extra, dan nggak support `reference_audio` sama sekali. Padahal Wan 3.0 nerima sampai 10 ref image + 5 ref audio.
- Seedance di wizard: satu call untuk seluruh iklan (sampai 30 detik) dengan script bertimestamp. Dialog panjang dalam satu generasi → drift dan lip-sync rusak. Di `factory-native-audio.ts` native audio Seedance bahkan masih ditandai `"unverified"`.

### 1.6 Nggak ada post-production UGC
- `ugc-factory-assemble.ts`: output 720×1280, `pad=...:color=white`, dua band `drawtext` (overlay atas + subtitle bawah) per kalimat. Itu gaya subtitle TV, bukan caption TikTok per kata.
- Nggak ada jump cut berbasis jeda, punch-in, room tone, musik ducking, atau "phone camera" finishing.

### 1.7 Magi
- Nol referensi `magi` di repo. Kalau lu udah pakai MAGI, itu di luar app ini.

### 1.8 Carousel = spec sheet, bukan UGC
- `buildCarouselDraft`: cover = judul produk (dipotong 8 kata), slide 2–4 = 3 listing fact dipotong 8 kata, close = "Lihat di toko".
- Image prompt `SLIDE_BEAT`: "No person and no face" di hampir semua slide. Still cuma boleh render untuk angle `problem-aware`.
- `factory-carousel.ts`: harus tepat 5 slide dengan layout desain (`split-left`, `top-copy`…). Hasilnya kerasa kayak banner e-commerce.
- Nggak ada persona, hook, storyline, gaya teks native, atau replikasi dari carousel reference.

---

## 2. Goals, non-goals, metrik

### Goals
1. **Replicate**: dari 1 reference UGC (URL/upload), hasilkan remake dengan produk + character lu. Struktur, pacing (±15%), framing, dan gaya edit harus kebaca sama.
2. **Authentic**: output lolos "scroll test". Panel internal 5 orang nggak bisa bedain AI vs real di ≥60% sample (lihat 12.3).
3. **Konsisten**: wajah, outfit, suara, dan produk sama di semua shot.
4. **Factory**: 1 reference → N varian (hook, creator, market/bahasa) dengan biaya & waktu yang terukur.
5. **Satu engine, dua output**: video & carousel pakai DNA, asset lock, dan claims ledger yang sama.

### Non-goals (v3)
- Auto-posting dan ads automation (tetap export package, sesuai GROK.md).
- Train model sendiri.
- Redesign Products / Motion / Characters / Short Drama.

### Metrik sukses (diukur di M6)
| Metrik | Target |
|---|---|
| Face identity consistency antar shot (cosine ArcFace) | ≥ 0.55 untuk semua shot (threshold dikalibrasi di M0) |
| Product fidelity (DINOv2 similarity ke product refs) | ≥ 0.70 di shot yang produknya keliatan |
| Lip-sync offset | ≤ 80 ms rata-rata |
| Pacing vs reference: durasi per shot & WPM | ±15% |
| Hook (aksi visual + teks/VO) muncul di | ≤ 1.5 detik |
| Retake rate | ≤ 35% shot |
| Biaya per video final 30 detik (tanpa retake berlebih) | ≤ USD 6 |
| Waktu reference → draft pertama | ≤ 20 menit |

---

## 3. "UGC Realism Spec" — definisi operasional UGC

Ini yang jadi kontrak buat prompt compiler, post pass, dan QC. Semua item harus bisa dicek.

### 3.1 Kamera & device
- **Device language**: "shot on a smartphone front camera" (selfie) atau "rear camera, handheld". Jangan "cinematic", "film", "bokeh", "35mm".
- **Handheld**: micro-shake, sesekali reframe, arm-length selfie (kamera sedikit di atas mata), atau HP disandarin (static, agak miring).
- **Lensa**: wide-ish (setara 24–26 mm), sedikit distorsi di tepi, DOF dalam (background tetap kebaca).
- **Exposure**: auto-exposure yang kadang nyesuain, white balance campuran (lampu kuning + jendela), highlight sedikit clipping di jendela.

### 3.2 Setting
- Lokasi nyata dan agak berantakan: kamar, meja rias, dapur, mobil (parkir), kamar mandi, meja kerja. Ada barang random di background.
- Lokalisasi market: stopkontak, kemasan lokal, dan interior yang sesuai ID/MY/SG/TH/US (tanpa merek pihak ketiga yang kebaca).

### 3.3 Performance
- Bicara ke lensa kayak video call ke temen. Kontak mata ke lensa, lirik ke produk, balik ke lensa.
- Micro-expression: senyum setengah, alis naik, ketawa kecil, napas sebelum kalimat.
- Tangan aktif: pegang produk dekat lensa (produk sedikit out-of-focus lalu fokus), putar, tunjuk detail.

### 3.4 Bahasa (VO)
- Kalimat pendek, fragment boleh. Filler natural secukupnya ("jadi gini", "jujur ya", "eh", "literally"). Code-mixing sesuai market (ID: Indo-English santai; MY: Manglish ringan).
- Register dipilih eksplisit: `gue/lu`, `aku/kamu`, atau `saya` (formal, untuk produk tertentu).
- Speaking rate mengikuti reference (biasanya 150–190 WPM untuk EN, ukur dari DNA).

### 3.5 Editing
- Jump cut di jeda >250 ms (A-roll).
- Punch-in 110–120% di kata penekanan.
- Caption per kata/frasa (1–3 kata per kartu), di safe zone (lihat 9.3).
- Text hook di 0–2 detik, gaya platform-native.
- Room tone selalu ada (jangan pernah digital silence). Musik pelan (−18 s/d −24 LUFS di bawah VO), sidechain duck.
- Finishing ringan: grain halus, sharpening ala HP, kompresi H.264 ringan, 30 fps, 1080×1920. **Tanpa padding putih.**

### 3.6 Anti-tanda AI (dicek QC)
Kulit plastik / terlalu mulus, tangan/jari rusak, teks/label produk meleleh, background terlalu simetris & rapi, cahaya studio 3-titik, gerak kamera dolly yang terlalu mulus, mata nggak berkedip, mulut nggak sinkron.

---

## 4. Arsitektur v3

```
             ┌────────────────────────────────────────────────────────────┐
Reference ─► │ 1 INTAKE  →  2 DECONSTRUCT (Reference DNA)                 │
(URL/upload/ │                                                            │
 screenshots)│ 3 ADAPT (Script + Shot Plan + Claims Ledger)               │
             │      ▲ Product (/commerce/products)  ▲ Character (/create/  │
             │      │                                  characters)          │
             │ 4 ASSET LOCK (Character plates, Product refs, Voice master)│
             │ 5 RENDER (Shot Router: Wan 3.0 | Seedance 2.5 | MAGI-2 |    │
             │           image models untuk carousel)                     │
             │ 6 UGC EDIT PASS (ffmpeg/Remotion)                          │
             │ 7 QC + AUTO-RETAKE                                         │
             │ 8 VARIANTS + EXPORT (lineage)                              │
             └────────────────────────────────────────────────────────────┘
```

- **Satu route**: `/create/ugc` dengan tab **Video** dan **Carousel**. Redirect `/create/ugc-factory` dan `/create/ugc-generator/carousel` ke sini. Nav: grup "UGC Generator" → "UGC Factory" (video+carousel) + "Fashion Motion" (tetap).
- **Job runner**: pakai pola job yang ada (`lib/jobs`/BullMQ kalau sudah ada; kalau belum, file-queue yang sekarang). Tiap stage = job idempotent dengan status di DB.
- **Storage**: tetap `data/db/*.json` untuk MVP v3 (file baru `ugc-v3.json`), media di `data/media/ugc-v3/<productionId>/`. Siapkan interface repository supaya bisa dipindah ke Postgres.
- **Lineage** (wajib, GROK.md §8): setiap take simpan `referenceId, dnaVersion, productId, skuId, characterId, voiceId, scriptVersion, shotId, modelId, provider, providerJobId, promptHash, seed, costUsd, durationSec`.

---

## 5. Stage 1–2: Intake & Reference DNA

### 5.1 Intake
- Input: URL (TikTok/IG/YouTube Shorts via downloader resmi yang sudah ada di `ugc-reference-import.ts`), upload mp4, atau **screenshot set** untuk carousel.
- Field rights wajib: `rightsBasis = owned | licensed | public_reference`. Ini menentukan mode yang boleh dipakai (lihat 5.4).
- Reuse: `assertPublicPostUrl`, `measurePlayableVideo`, dan import queue yang ada.

### 5.2 Deconstruction pipeline (video)
Semua step di-cache per `sha256(file)`.

| Step | Tool | Output |
|---|---|---|
| Probe | ffprobe | durasi, fps, resolusi, audio ada/tidak |
| Shot detection | ffmpeg `scene` threshold adaptif (mulai 0.27, turunkan ke 0.18 kalau <1 cut per 6 detik) **+** PySceneDetect `AdaptiveDetector` kalau tersedia | `cuts[]` |
| Frame sampling | (a) 3 frame per shot: awal+0.1s, tengah, akhir−0.1s; (b) 0–3 detik: **6 fps**; (c) shot >4 detik: +1 fps | `frames[]` dengan timestamp |
| ASR | Whisper (`whisper-1` atau `gpt-4o-transcribe`) dengan **`timestamp_granularities=["word","segment"]`**; fallback WhisperX lokal | `words[] {w,start,end}` |
| Audio analysis | Demucs (vocals/music split) atau ffmpeg `silencedetect` minimal; `ebur128` loudness | pause map, music ada/tidak, LUFS, room tone level |
| Speech metrics | kode | WPM per shot, jeda >250 ms, filler list, jumlah kata per shot |
| OCR on-screen text | VLM (lihat bawah), cek silang dengan PaddleOCR bila ada | teks verbatim + posisi + style |
| Shot vision | VLM per shot dengan strip frame | schema 5.3 |
| Hook anatomy | VLM khusus 0–3 detik (frame 6 fps + kata 0–3 detik) | `hook` object |
| Edit effects | heuristik: zoom (perubahan skala antar frame dalam 1 shot), speed ramp, transisi | `edits[]` |

**VLM**: default `qwen3-vl-plus` (sudah dikonfigurasi di DashScope). Opsi yang lebih kuat: model video-native (Gemini 3.x video input) kalau key tersedia. Router VLM dibuat config, jangan hardcode. Satu call per shot (bukan satu call untuk seluruh video). Temperature 0.1, JSON schema strict.

### 5.3 Schema `ReferenceDNA` (v1)

```ts
type ReferenceDNA = {
  id: string; version: 1; sourceSha256: string; rightsBasis: "owned" | "licensed" | "public_reference";
  durationSec: number; aspect: "9:16" | "1:1" | "16:9" | "4:5";
  format: FormatId;            // lihat 5.5, diklasifikasi VLM + aturan
  narrativePattern: string;    // P01..P10 dari Yapping Bible, atau "other"
  speechMode: "talking_head" | "voiceover" | "mixed" | "silent";
  language: string; register: "casual" | "neutral" | "formal"; wpm: number;
  hook: {
    endsAtSec: number;
    visual: string;            // "creator holds product 10cm from lens, out of focus → racks to focus"
    spoken: string | null;     // verbatim
    onScreenText: string | null;
    mechanism: "question" | "objection" | "pov" | "result_first" | "pattern_interrupt" | "social_proof" | "secret" | "comment_reply" | "other";
  };
  shots: Array<{
    id: string; startSec: number; endSec: number;
    role: "hook" | "problem" | "discovery" | "demo" | "proof" | "objection" | "detail" | "reaction" | "cta" | "broll";
    shotType: "selfie_talking" | "handheld_rear" | "propped_static" | "pov_hands" | "mirror" | "macro_detail" | "screen_record" | "over_shoulder";
    framing: "ECU" | "CU" | "MCU" | "MS" | "WS";
    cameraMotion: "static" | "handheld_drift" | "walk" | "whip" | "push_in" | "reframe";
    subject: { faceVisible: boolean; eyeLine: "lens" | "product" | "off"; hands: string };
    productState: "absent" | "background" | "in_hand" | "in_use" | "hero_closeup" | "packaging";
    action: string;            // kalimat visual konkret, present tense
    setting: string; lighting: string;
    words: Array<{ w: string; start: number; end: number }>;
    pausesMs: number[]; fillers: string[];
    onScreenText: Array<{ text: string; start: number; end: number; position: "top" | "center" | "bottom" | "custom"; style: string }>;
    edits: Array<"jump_cut" | "punch_in" | "speed_ramp" | "zoom_out" | "freeze" | "sfx_hit">;
    transitionIn: "cut" | "jump_cut" | "whip" | "match_cut" | "none";
  }>;
  audio: { music: boolean; musicLufs: number | null; voiceLufs: number | null; roomTone: boolean; sfx: string[] };
  confidence: Record<string, number>; // per field, supaya UI bisa tandai yang perlu dicek manusia
};
```

UI wajib nampilin DNA sebagai **timeline yang bisa diedit**: strip thumbnail per shot, transkrip per kata, dan label role. Operator bisa koreksi sebelum adaptasi. Koreksi disimpan sebagai `dna.overrides`.

### 5.4 Mode replikasi (ganti duplicate/adapt/new)

| Mode | Yang dipertahankan | Yang diganti | Syarat rights |
|---|---|---|---|
| **Clone** | struktur shot, durasi per shot (±5%), framing, gerak kamera, gaya edit, struktur kalimat per shot | creator, produk, setting, bahasa | `public_reference` boleh, **tapi reference hanya dipakai sebagai motion/structure ref, bukan video yang di-edit** |
| **Clone-Edit** | video asli di-edit langsung (Seedance/Wan video editing: replace person/product) | person, produk, VO | **hanya `owned`/`licensed`** (footage milik sendiri/brand/creator yang dibayar) |
| **Remix** | hook mechanism, narrative pattern, shot grammar, pacing | script ditulis ulang, urutan boleh berubah | semua |
| **Inspired** | format + pattern saja | semuanya baru | semua |

> Alasan pembatasan Clone-Edit: nge-edit video orang lain secara langsung itu derivative work dari konten berhak cipta dan wajah orang asli ada di input. Clone tanpa edit tetap bisa replicate ~90% rasa (struktur, timing, framing) tanpa risiko itu.

### 5.5 Format library (pengganti 33 recipe)
Format = klasifikasi DNA, bukan template kaku. Seed awal (bisa nambah dari DNA baru):
`talking_review`, `unbox_talk`, `pov_discovery`, `problem_solution_demo`, `grwm_routine`, `day_in_life`, `comment_reply`, `honest_pros_cons`, `tiktok_made_me_buy`, `asmr_hands_demo`, `before_you_buy`, `storytime`, `haul`, `routine_voiceover`.

Tiap format punya: shot grammar default, durasi tipikal, model routing default, dan aturan claims khusus. Recipe lama dimigrasi jadi `legacyRecipeId` di format terdekat (read-only).

---

## 6. Stage 4: Asset Lock

Render nggak boleh jalan sebelum ketiga lock ini hijau.

### 6.1 Character Lock (consume `/create/characters`)
- Ambil `characterId` dan reference set dari Characters (wajah depan, 3/4, full body, outfit). **Jangan bikin creator baru di dalam UGC Factory**; kalau belum ada, link ke `/create/characters`.
- Generate **UGC Plates** per production (bukan per character): 2–4 still dari character dalam setting & framing shot DNA. Contoh: selfie arm-length di kamar, mirror shot, POV tangan dengan outfit yang sama.
  - Model: image edit/identity yang sudah ada di `engines.ts` (Seedream 5, Nano Banana, GPT Image 2.5, Qwen Image Edit, Flux Klein identity ref). Pilih via bake-off M0.
  - Prompt plate pakai Realism Spec (3.1–3.2), **bukan** "plain wall, soft daylight".
  - QC: ArcFace sim plate vs character master ≥ threshold. Kalau gagal, regenerate (maks 3).
- Outfit lock: 1 outfit per production kecuali DNA punya ganti outfit.

### 6.2 Product Lock (consume `/commerce/products`)
- Ambil SKU, listing facts (yang sudah CONFIRMED), dan semua foto produk.
- **Product Reference Pack**: minimal 3 view (depan/label, samping, belakang/atas) + packaging + **skala** (dimensi atau foto di tangan). Kalau kurang, UI minta upload (foto HP sendiri lebih bagus dari foto katalog).
- Background removal → PNG cutout per view (untuk ref image yang bersih).
- `fidelityClass`:
  - `label_critical` (skincare, suplemen, F&B, kemasan bertulisan) → wajib ref image di setiap shot dengan produk. Shot `hero_closeup` pakai **composite path** (lihat 8.4) kalau QC label gagal 2x.
  - `shape_critical` (gadget, mainan, alat dapur) → ref image wajib, label boleh sedikit soft.
  - `soft` (apparel, kain) → ref image + deskripsi material.
- Fakta produk → Claims Ledger (7.3).

### 6.3 Voice Lock
- **Voice master dibuat duluan, sebelum video.** Script final → TTS/voice clone per character → satu track VO utuh + timestamp per kata.
- Provider: pakai `lib/factory-voice.ts` / `app/api/voices` yang ada. Voice per character disimpan di Character (kalau Characters punya field voice; kalau tidak, simpan mapping di `ugc-v3.json` tanpa ubah modul Characters).
- Gaya delivery dari DNA: WPM target, jeda, filler. Generate dengan prosody yang sesuai (SSML/style prompt kalau provider support), lalu **time-stretch maksimal ±8%** biar match durasi shot DNA.
- Track ini dipotong per shot → dikirim sebagai `reference_audio` ke model yang support (Wan 3.0, MAGI-2, Seedance 2.5) → lip-sync ke suara yang sama di semua shot.
- Fallback kalau model nggak nurut audio: render tanpa dialog (mulut bicara generik), lalu lip-sync pass (8.5).

---

## 7. Stage 3: Adapt — Script & Shot Plan

### 7.1 Input ke script LLM
DNA (shots + words + role + WPM), mode replikasi, product facts (CONFIRMED saja), claims ledger, character persona (umur, vibe, register), market + locale + dialect, durasi target, dan jumlah varian.

### 7.2 Aturan penulisan
- **Line mapping**: setiap shot DNA dapat line baru dengan **role sama** dan jumlah kata ±15% dari aslinya (Clone) atau ±30% (Remix). Ini yang bikin pacing ke-replicate.
- Hook: mechanism sama dengan DNA. Tulis 3 alternatif hook per production (untuk varian).
- Register & filler mengikuti DNA, diterjemahkan ke locale. Jangan terjemah literal; adaptasi idiom.
- Kalimat pendek. Maks 12 kata per kalimat untuk talking head.
- Output per shot: `spoken`, `onScreenText`, `visualAction`, `performanceNote` (ekspresi, gaze), dan `productState`.
- Script writer: model yang dikonfigurasi (`factoryScriptLlm`), jangan hardcode nama model di logic.

### 7.3 Claims Ledger (ganti larangan "I"/testimonial)
Setiap line diklasifikasi otomatis + bisa dioverride operator:

| Kelas | Contoh | Aturan |
|---|---|---|
| `sensory_now` | "teksturnya ringan banget", "wanginya kalem" | **Boleh** first-person, asal sesuai yang tampak/kategori dan tidak bertentangan dengan facts |
| `reaction` | "jujur gue kaget", "ok ini lucu" | Boleh |
| `product_fact` | "ada 3 mode", "isi 60 pcs" | Harus link ke fact CONFIRMED (`factId`) |
| `usage_history` | "udah 3 bulan pakai" | **Blok** kecuali `testimonialSource` nyata (creator manusia yang di-brief) |
| `result_claim` | "jerawat hilang", "turun 5 kg" | **Blok** (kecuali ada evidence + kategori aman) |
| `price_offer` | "lagi diskon 50%" | Hanya dari campaign offer aktif di Products/Campaigns, dengan tanggal |
| `comparative` | "lebih bagus dari merek X" | Blok by default |

- Validator jalan setelah LLM. Line yang diblok → regenerate line itu saja (maks 2x), lalu tandai buat operator.
- Disclosure: export wajib menyertakan flag AI-generated + affiliate disclosure per platform (lihat 13).

### 7.4 Shot Plan
Shot plan = DNA shots yang di-adapt + keputusan render:
```ts
type PlannedShot = {
  id: string; dnaShotId: string | null; startSec: number; endSec: number;
  role: Role; shotType: ShotType; framing: Framing; cameraMotion: CameraMotion;
  spoken: string | null; voiceSlice: { start: number; end: number } | null;
  onScreenText: string | null; visualAction: string; performanceNote: string;
  productState: ProductState; setting: string; lighting: string;
  render: { model: "wan-3.0" | "wan-3.0-std" | "seedance-2.5" | "magi-2" | "composite" | "still+motion";
            renderGroup: string; // shot yang dirender bareng dalam 1 take panjang
            durationSec: number; refs: RefBinding[] };
};
```
**Render group**: shot A-roll yang berurutan dengan setting sama digabung jadi satu take panjang (10–20 detik), lalu dipotong jump-cut di post. Ini lebih konsisten dan lebih UGC dibanding render tiap 3 detik.

---

## 8. Stage 5: Render — Model Router

### 8.1 Kapabilitas model (cek ulang di M0, angka per riset 11 Des 2026)

| | **Wan 3.0** (`wan3.0-video-prime` / `wan3.0-video`, DashScope Intl) | **Seedance 2.5** (`dreamina-seedance-2-5-260628`, BytePlus Ark) | **MAGI-2** (Sand AI, via Higgsfield/WaveSpeed API) |
|---|---|---|---|
| Durasi | 2–30 s | 4–30 s | 4–30 s |
| Resolusi | 480P/720P/1080P, 30 fps | 480p/720p di beberapa API (cek Ark) | 1080p, 25 fps |
| Ref image | ≤10 | ≤30 (blog) | ≤9–10 |
| Ref video | ≤5, total 15 s | ≤10 | ≤3–5, total ≤30 s |
| Ref audio | ≤5, total 15 s | ≤10 | ≤5, total ≤30 s |
| First/last frame | ya (tidak bisa digabung reference) | ya (tidak bisa digabung reference di beberapa API) | ya |
| Audio native | dialog+SFX+musik, `audio` on default | selalu generate audio | dialog lip-sync, foley, ambience |
| Edit/extend | edit & extend via reference_video (input+output ≤30 s) | edit timestamp-level, extend multi-round | — |
| Kekuatan | murah (std $0.07/s 720P, prime $0.14/s per `cloud-rates.ts`), 1080p, ref audio untuk lip-sync, storyboard multi-shot 4–6 s/shot | referensi multimodal terbanyak, motion transfer dari video ref, multi-shot one-take, karakter+suara konsisten | take panjang kontinu yang stabil, instruction following, 1080p, ~$0.08/s (WaveSpeed) |
| Kelemahan | prompt_extend bisa "mempercantik" (matikan) | resolusi API bisa capped 720p, native audio belum terverifikasi di adapter sekarang | belum ke-wire; open weights butuh 8× Hopper → **hanya via API** |

Sumber: Alibaba Model Studio Wan3.0 guide; ByteDance Seed blog Seedance 2.5; Together AI Seedance 2.5 docs; WaveSpeed & Morphic MAGI-2 pages.

### 8.2 Aturan routing default (config, bukan hardcode)

| Shot / kebutuhan | Model utama | Fallback | Alasan |
|---|---|---|---|
| A-roll talking head / yapping, take 8–20 s | **MAGI-2** | Wan 3.0 Prime | take panjang stabil + ref audio lip-sync, 1080p |
| A-roll pendek ≤8 s, atau draft murah | **Wan 3.0 std** | Wan Prime | murah, ref audio |
| Demo tangan + produk yang meniru gerak reference (Clone) | **Seedance 2.5** dengan `reference_video` = potongan shot DNA + product refs + plate | Wan 3.0 (reference_video ≤15 s) | motion transfer terbaik |
| Multi-shot B-roll sequence ≤15 s (detail, POV, unboxing) | **Seedance 2.5** multi-shot | Wan storyboard | konsistensi lintas shot dalam 1 take |
| Clone-Edit (footage owned/licensed) | **Seedance 2.5** edit | Wan 3.0 edit | edit timestamp-level |
| Hero close-up label_critical | **Composite** (8.4) | Seedance + QC ketat | label nggak boleh meleleh |
| Silent ASMR/satisfying | Seedance 2.5 / Wan | — | — |

Router baca `ugc-v3.models.json`: model id, provider, endpoint, durasi min/max, limit ref, harga/detik, dan flag `nativeAudioVerified`. **Tidak ada string model di logic.** Routing bisa dioverride per shot dari UI.

### 8.3 Prompt Compiler
Satu compiler, adapter per model. Struktur **positif**, urutan tetap:

```
[DEVICE] Vertical 9:16 smartphone video, {front camera selfie | rear camera handheld | phone propped on {surface}}, slight handheld micro-shake, auto exposure, natural mixed light.
[FRAMING] {framing} {angle}. {cameraMotion}.
[SUBJECT] {refToken:character} — same face, hair, outfit as reference. {performanceNote}. Eyes {eyeLine}.
[ACTION] {visualAction} with {refToken:product} — exact shape, color and label of the product reference.
[SETTING] {setting}, lived-in, everyday objects in background, {market} home details.
[AUDIO] {speech instruction: speaks in {locale} matching {refToken:audio} | off-screen voice | no speech, room tone}. Ambient room tone.
[STYLE] Raw unedited phone footage, realistic skin texture with pores, no color grading, no cinematic lighting.
```

- Negatif: hanya lewat field `negative_prompt` kalau model support, maks 10 item: `cinematic, studio lighting, bokeh, color graded, smooth plastic skin, extra fingers, distorted text, watermark, subtitles, logo`.
- Ref token per provider: Seedance/Higgsfield `@Image1/@Video1/@Audio1`; Wan "Image 1 / Video 1 / Audio 1" (dinomori per tipe); MAGI sesuai API adapter. **Compiler yang nge-map**, bukan prompt manual.
- `prompt_extend=false` di Wan untuk shot yang sudah lengkap (biar nggak dipercantik).
- Durasi: ambil dari shot plan; render +0.5 s handle di awal & akhir untuk trimming.
- Seed: simpan; retake pakai seed baru + catatan perbaikan dari QC.

**Contoh compiled prompt (Wan 3.0, A-roll, ID market):**
> Vertical 9:16 smartphone video, front camera selfie held at arm's length slightly above eye level, slight handheld micro-shake, auto exposure, warm lamp light mixed with daylight from a window on the left. Medium close-up, she occasionally re-frames. Image 1 is the creator: same face, hair and beige oversized t-shirt. She talks to the lens like a video call with a friend, half-smile, raises eyebrows on "serius", glances down at the bottle in Image 2 then back to the lens. She lifts the bottle from Image 2 close to the camera, label facing lens: exact shape, color and label as Image 2. Small bedroom in Jakarta, unmade bed and a fan in the background, a phone charger on the side table. She speaks Indonesian in the voice and timing of Audio 1. Ambient room tone, faint fan noise. Raw unedited phone footage, realistic skin texture, no color grading.

### 8.4 Composite path (produk label_critical)
1. Render shot dengan tangan memegang **proxy object** (bentuk & warna sama) atau produk dari ref.
2. Track area produk (SAM 2 / tracker yang tersedia di ComfyUI worker).
3. Overlay cutout produk asli (perspective warp + relight ringan + motion blur match).
4. QC OCR: teks label harus terbaca = teks di product ref.
> Ini dijalankan di local worker (ComfyUI), sesuai GROK.md. Kalau worker offline → shot ditandai butuh review manual, bukan gagal diam-diam.

### 8.5 Lip-sync pass (fallback)
Kalau QC lip-sync gagal 2x: jalankan lip-sync model (LatentSync / MuseTalk di ComfyUI, atau provider cloud yang sudah ada di app kalau ada) di atas take dengan VO master. Hanya untuk shot `selfie_talking` MCU/CU.

### 8.6 Budget & spend
- Pakai `assertSpendAllowed` yang ada. Estimasi biaya per production ditampilkan **sebelum** render (shot × durasi × tarif + retake buffer 35%).
- Draft mode: semua shot pakai Wan std 480P/720P. Final mode: routing penuh. User upgrade per shot.

---

## 9. Stage 6: UGC Edit Pass

Implementasi: ffmpeg filtergraph yang di-generate dari timeline JSON. Opsional **Remotion** (Next/React stack) untuk caption & text overlay kalau ffmpeg drawtext terlalu kaku; output harus deterministik.

### 9.1 Timeline
`EditTimeline { tracks: video[], voice, music, roomTone, sfx[], captions[], overlays[] }` di-generate dari shot plan + take terpilih + timestamp kata VO master.

### 9.2 Operasi wajib
1. **Trim & assemble** take sesuai shot plan (buang handle).
2. **Jump cut**: di A-roll, potong jeda >250 ms (dari word timestamps VO master/ASR take), sisakan 80 ms.
3. **Punch-in**: scale 1.12–1.2 di kata yang ditandai `emphasis` atau setiap 2–3 jump cut (bergantian in/out). Ikuti pola `edits[]` DNA kalau Clone.
4. **Captions**: per 1–3 kata dari word timestamps; font sans bold putih dengan stroke hitam (font open-license, configurable), highlight kata aktif opsional (ikuti DNA). Posisi di safe zone: y = 55–70% tinggi frame, hindari 15% bawah dan 12% kanan (UI TikTok/Reels).
5. **Text hook** 0–2 s: replika posisi & style dari DNA `onScreenText` (warna box, posisi), isi dari script.
6. **Audio**: VO master −14 LUFS integrated; room tone bed −45 s/d −50 dBFS; musik opsional dengan sidechain duck; SFX hit opsional di punch-in kalau DNA punya.
7. **Phone finishing**: `noise=alls=4:allf=t`, unsharp ringan, sedikit vignette-off (tidak ada), fps 30, 1080×1920, H.264 high, bitrate 8–10 Mbps, NVENC kalau ada. **Hapus semua `pad=...white`.**
8. **No end-card iklan** kecuali format DNA punya.

### 9.3 Export package
- `final.mp4` (clean caption), `final_nocap.mp4`, `captions.srt`, `cover.jpg` (frame hook terbaik), `post.txt` (caption + hashtag + disclosure), `lineage.json`.

---

## 10. Stage 7: QC & Auto-retake

| Check | Metode | Gagal → |
|---|---|---|
| Face consistency | ArcFace/InsightFace embedding per shot vs character master | retake shot (seed baru, plate ref diperkuat) |
| Product fidelity | DINOv2/CLIP sim crop produk vs product refs; OCR label untuk `label_critical` | retake → composite path |
| Lip-sync | SyncNet confidence / offset | retake → lip-sync pass |
| Hands/anatomy & AI-look | VLM rubric (checklist 3.6) skor 1–5 | retake kalau ≤2 |
| Pacing | durasi shot & WPM vs DNA | re-time di edit; kalau >±15% regenerate VO slice |
| Hook | ada aksi visual + teks/VO ≤1.5 s | flag operator |
| Claims | ulang validator ledger pada transkrip ASR output (model bisa improvisasi!) | blok export sampai fix |
| Audio | ada stream audio, tidak clipping, LUFS target | normalisasi / retake |

- Budget retake: maks 2 retake per shot, maks 35% total biaya awal. Lewat itu → minta operator.
- Semua skor disimpan di `QCReport` dan tampil sebagai badge per shot di UI.
- Model video kadang ngucapin kata yang beda dari script: ASR output take wajib dibandingkan dengan script (WER ≤ 15%).

---

## 11. Stage 8: Variants & Factory mode

- **Variant axes**: hook (3 alt), character (N dari Characters), market/locale (ID/MY/SG/TH/US), CTA, durasi (15/30 s).
- Hanya shot yang berubah yang dirender ulang. Contoh: varian hook = render ulang shot 1 saja, reuse sisanya.
- **Batch**: 1 reference × M produk × K character → antrean dengan cap harian & biaya (GROK.md §7, bounded autopilot).
- Grid review: semua varian dalam satu layar, approve/reject cepat, export batch.

---

## 12. UGC Carousel v3

### 12.1 Konsep
Carousel = **photo-story UGC** (TikTok Photo Mode / IG carousel 4:5 atau 9:16), bukan banner. Pipeline-nya sama: Reference → DNA → Adapt → Asset Lock → Render → Text pass → QC.

### 12.2 Carousel DNA
Input: URL post photo-mode/carousel atau upload screenshot slide.
```ts
type CarouselDNA = {
  slides: Array<{
    index: number;
    imageType: "selfie" | "mirror" | "pov_hands" | "flatlay" | "product_in_context" | "screenshot" | "before_after" | "text_only" | "meme";
    shot: string; setting: string; lighting: string; personVisible: boolean;
    text: { content: string; lines: number; position: "top" | "center" | "bottom" | "custom"; style: "plain_white_stroke" | "white_box" | "black_box" | "handwritten" | "notes_app" | "other"; sizeRel: number };
    role: "hook" | "context" | "point" | "story_beat" | "proof" | "objection" | "cta";
  }>;
  format: "pov_story" | "things_i_wish_i_knew" | "honest_review_list" | "before_you_buy" | "routine_steps" | "storytime" | "haul" | "favorites_list" | "myth_vs_fact";
  slideCount: number; captionStyle: string; aspect: "9:16" | "4:5" | "1:1";
};
```

### 12.3 Aturan generate
- **Slide count ikut DNA** (default 6–8, bukan dipaksa 5).
- Slide 1 = hook kuat: POV/teks pertanyaan/statement personal, dengan foto creator atau produk dalam konteks. Teks hook ≤ 12 kata.
- Image: pakai **Character Lock + Product Lock** yang sama dengan video. Prompt pakai Realism Spec versi foto: "photo taken on a phone, slightly imperfect framing, flash or window light, everyday room". Ada orangnya kalau DNA ada orangnya (hapus aturan "No person and no face" global).
- **Teks dirender di kode**, bukan oleh model image (Satori/canvas → PNG overlay), dengan preset style yang meniru gaya native (white stroke, box, notes-app). Font open-license.
- Copy per slide lewat Claims Ledger yang sama (bagian 7.3). First-person sensory/reaction boleh.
- Output: PNG per slide (1080×1920 atau 1080×1350), caption post, hashtag, saran sound (nama/kategori saja, tanpa download audio berhak cipta), dan lineage.
- QC: face/product sim sama dengan video, cek teks tidak tertutup UI safe zone, dan cek gambar tidak punya teks hasil halusinasi model (OCR harus kosong sebelum overlay).

### 12.4 Migrasi
- `lib/ugc-carousel.ts` dan `lib/factory-carousel.ts` digabung ke `lib/ugc-v3/carousel/*`. Draft lama tetap bisa dibuka read-only.

---

## 13. Compliance & edge cases

- **Disclosure AI**: TikTok, Meta, dan YouTube mewajibkan label konten AI realistis. Export `post.txt` menyertakan reminder toggle "AI-generated" + `#ad`/affiliate disclosure sesuai market. (GROK.md: publishing via API resmi/export saja.)
- **Rights reference**: lihat 5.4. Simpan `rightsBasis` + bukti (lisensi/URL) di lineage. Jangan simpan atau reuse wajah creator asli dari reference sebagai identity ref, **dikunci di kode**: frame reference hanya boleh masuk sebagai motion/structure ref, tidak pernah sebagai `reference_image` untuk subject.
- **Likeness**: Character harus punya consent record di modul Characters (sudah ada rights preflight). Blok render kalau tidak ada.
- **Anak-anak** (pilot preschool toys): **jangan generate anak**. Pakai POV tangan dewasa, orang tua bicara ke kamera, atau mainan di tangan dewasa. Validator: kalau DNA punya anak di frame → shot di-adapt jadi hands-only + flag.
- **Kategori sensitif** (suplemen, skincare, kesehatan): result_claim selalu blok; tambah disclaimer per market bila diperlukan.
- **Model improvisasi**: VO di take bisa beda dari script → WER check (bagian 10).
- **Bahasa Thai/Malay**: kualitas TTS & lip-sync lebih rendah; M0 wajib test per locale; fallback ke format voiceover (mulut tidak terlihat bicara) kalau lip-sync gagal.
- **Provider down / limit**: router fallback otomatis + status di UI; jangan silent switch model tanpa dicatat di lineage.
- **Reference sangat panjang (>60 s)**: DNA tetap dibuat penuh, tapi adaptasi minta pilih durasi target; shot plan dikompres dengan menjaga hook + 1 demo + CTA.
- **Reference tanpa speech / music-only**: speechMode `silent`; Voice Lock dilewati; audio = musik + SFX + room tone.
- **Reference 16:9**: tetap bisa; output default 9:16 dengan reframing di plan (bukan crop otomatis dari wajah orang asli).

---

## 14. Data model (ringkas)

```
UgcProduction { id, kind: "video"|"carousel", mode: "clone"|"clone_edit"|"remix"|"inspired",
  referenceId, dnaId, productId, skuId, listingId, characterId, voiceId, market, locale,
  targetDurationSec, status, costEstimateUsd, costActualUsd, createdAt, updatedAt }
Reference { id, sourceUrl?, filePath, sha256, rightsBasis, rightsProof?, importedAt }
ReferenceDNA { ...lihat 5.3, overrides }
AssetLock { productionId, characterPlates[], productRefPack[], fidelityClass, voiceMaster{url, words[]} , status }
Script { productionId, version, lines[{shotId, spoken, onScreenText, claimClass, factId?}], hooksAlt[] }
PlannedShot { ...lihat 7.4 }
Take { id, shotId, model, provider, providerJobId, prompt, promptHash, refs[], seed, url, durationSec, costUsd, status }
QCReport { takeId, faceSim, productSim, ocrMatch?, lipSyncOffsetMs, aiLookScore, wer, pacingDelta, pass }
EditTimeline { productionId, version, json }
Export { productionId, variantKey, files[], lineage }
Variant { productionId, axis, value, parentProductionId }
```
Storage MVP: `data/db/ugc-v3.json` (+ media folder). Semua write lewat satu repository module dengan atomic write (pola `writeCache` tmp+rename yang sudah ada).

---

## 15. API (logis)

```
POST   /api/ugc/references                 {url|upload, rightsBasis}        → referenceId (async import)
POST   /api/ugc/references/:id/dna                                          → jobId (deconstruct)
GET    /api/ugc/references/:id/dna                                          → ReferenceDNA
PATCH  /api/ugc/references/:id/dna         {overrides}
POST   /api/ugc/productions                {referenceId, mode, kind, productId, skuId, characterId, market, locale, targetDurationSec}
POST   /api/ugc/productions/:id/script                                      → Script (+ ledger)
PATCH  /api/ugc/productions/:id/script     {lines}
POST   /api/ugc/productions/:id/lock                                        → AssetLock (plates, product pack, voice master)
POST   /api/ugc/productions/:id/plan                                        → PlannedShot[] + cost estimate
POST   /api/ugc/productions/:id/render     {mode:"draft"|"final", shotIds?}
POST   /api/ugc/takes/:id/retake           {note?}
POST   /api/ugc/productions/:id/edit                                        → EditTimeline + preview
POST   /api/ugc/productions/:id/export
POST   /api/ugc/productions/:id/variants   {axis, values[]}
```

---

## 16. UX (satu halaman, 5 langkah)

1. **Reference** — paste URL/upload, pilih rights basis. Atau pilih dari Reference Library (semua DNA yang pernah dibuat, bisa difilter format/hook/kategori).
2. **DNA** — timeline shot (thumbnail strip), transkrip per kata, label role/shotType, hook card. Operator koreksi, lalu "Lock DNA".
3. **Remake setup** — pilih Product (picker dari Products), Character (picker dari Characters), market/locale, mode, durasi. Muncul: Script per shot (side-by-side dengan line asli), Claims Ledger badge per line, dan 3 hook alt.
4. **Lock & Plan** — plates character (approve/regenerate), product ref pack, play voice master, shot plan dengan model per shot + estimasi biaya. Tombol "Render draft" / "Render final".
5. **Review & Export** — player final + per-shot take dengan badge QC, tombol retake per shot, toggle caption/musik, export, dan "Make variants".

Carousel: alur sama; langkah 4–5 nampilin grid slide.

Prinsip UI: tiap langkah punya state tersimpan; reload nggak kehilangan apa-apa; tombol berbiaya selalu menampilkan estimasi USD.

---

## 17. Milestone untuk Grok Build

Kerjakan berurutan. Tiap milestone: kode + check script (`*.check.ts`, pola yang sudah ada) + catatan di `docs/ugc-factory-v3/IMPLEMENTATION_LOG.md`.

**M0 — Bake-off & wiring model (wajib sebelum yang lain)**
- Wire MAGI-2 adapter (Higgsfield API kalau akun sudah ada di `lib/higgsfield.ts`, atau WaveSpeed). Extend `dashscope-wan.ts`: `reference_image` ≤10, `reference_audio` ≤5, `negative_prompt`, `resolution`. Extend `byteplus-dreamina.ts`: `reference_audio`, verifikasi audio native Seedance 2.5 di Ark.
- 3 reference test (talking review, unbox, hands demo) × 3 model × 1 character × 1 produk. Ukur metrik bagian 2 + biaya + latency.
- Output: `ugc-v3.models.json` dengan routing berdasarkan hasil, + laporan bake-off.
- ✅ Done kalau: tiap model punya minimal 1 take dengan ref image + ref audio yang lolos face sim, dan tabel routing terisi data nyata.

**M1 — Reference DNA**
- Pipeline 5.2, schema 5.3, cache, UI timeline DNA + override.
- ✅ 3 reference test menghasilkan DNA dengan cut yang benar (cek manual ±0.2 s), word timestamps, hook object, OCR teks.

**M2 — Script + Claims Ledger**
- 7.1–7.3, line mapping, 3 hook alt, validator.
- ✅ Untuk 3 reference: jumlah kata per shot ±15% (Clone), 0 line `result_claim` lolos, first-person sensory/reaction lolos.

**M3 — Asset Lock**
- Character plates (consume Characters), product ref pack (consume Products), voice master + word timing.
- ✅ Plates lolos face sim; voice master durasi ±8% dari target.

**M4 — Shot plan + Router + Prompt compiler + Render**
- 7.4, 8.2–8.3, render group, draft/final mode, spend estimate.
- ✅ 1 video 30 s end-to-end dari reference test; semua shot punya ref character+produk(+audio bila bicara) di lineage.

**M5 — UGC Edit Pass**
- 9.1–9.3 (jump cut, punch-in, caption per kata, text hook, audio mix, phone finishing, export package).
- ✅ Output 1080×1920 tanpa padding, caption di safe zone, LUFS sesuai.

**M6 — QC & auto-retake**
- Bagian 10.
- ✅ Retake loop jalan dengan budget cap; QC badge tampil; laporan metrik bagian 2 untuk 3 video.

**M7 — Carousel v3**
- Bagian 12.
- ✅ 2 carousel reference di-remake dengan character + produk yang sama dengan video M4.

**M8 — Variants, batch, migrasi, cleanup**
- Variants (11), redirect route lama, nav update, data lama read-only, hapus import ke engine lama dari halaman aktif.
- ✅ 1 reference × 2 produk × 2 character × 2 market = 8 video dalam satu batch dengan biaya tercatat.

---

## 18. Estimasi biaya per video 30 detik (planning, bukan invoice)

Pakai tarif `cloud-rates.ts` + WaveSpeed MAGI-2:
- A-roll 2 take × 10 s MAGI-2 @ $0.08/s = **$1.60** (atau Wan Prime @ $0.14/s = $2.80).
- B-roll/demo 3 shot × 4 s Seedance 2.5 @ $0.0738/s = **$0.89**.
- Plates 4 still ≈ $0.20; VO TTS ≈ $0.05; VLM DNA ≈ $0.05–0.15 (sekali per reference, cached).
- Retake buffer 35% ≈ $0.90.
- **Total ≈ $3.5–5 per video final.** Varian hook saja ≈ $0.5–1.

---

## 19. Open questions (tidak memblokir M0)

1. Akun API MAGI-2 mau lewat Higgsfield (sudah ada adapter-nya) atau WaveSpeed?
2. Voice provider untuk clone suara character (yang ada di `factory-voice.ts`) sudah support ID/MY/TH dengan prosody casual? Kalau belum, M0 juga bake-off TTS.
3. Reference library: mau di-seed dari 75 video Yapping collection yang sudah ada di repo (`docs/ugc-factory-rebuild/references`)? Rekomendasi: ya, jalankan DNA batch di M1.
4. Platform utama untuk carousel: TikTok Photo Mode (9:16) atau IG (4:5)? Default 9:16, preset 4:5.

---

## Lampiran A — File lama yang di-retire

| File | Nasib |
|---|---|
| `components/create/FactoryWizard.tsx`, `lib/factory-wizard*.ts` | retire setelah M8 (read-only view untuk draft lama) |
| `lib/ugc-factory-v2.ts`, `app/api/ugc-factory/v2/*` | retire; data di-migrate read-only |
| `app/create/ugc-factory/legacy-board.tsx`, `lib/ugc-factory-board.ts` | hapus |
| `lib/ugc-carousel*.ts`, `lib/factory-carousel*.ts`, `components/create/UgcCarousel.tsx`, `components/commerce/FactoryCarouselWorkspace.tsx` | diganti `lib/ugc-v3/carousel` |
| `lib/factory-wan-run.ts` | diganti render router |
| `lib/ugc-factory-recipes.ts` | jadi seed `legacyRecipeId` di format library |
| **Dipertahankan & di-reuse**: `ugc-reference-import.ts` (import/download/measure), `dashscope-wan.ts`, `byteplus-dreamina.ts`, `higgsfield.ts` (di-extend), `spend-cap.ts`, `cloud-usage.ts`, `factory-voice.ts`, `fact-evidence.ts`, `shared-catalog`, modul Characters & Products |

## Lampiran B — Sumber riset model
- Wan 3.0: https://help.aliyun.com/en/model-studio/wan3-video-generation-guide
- Seedance 2.5: https://seed.bytedance.com/en/blog/one-take-creation-flexible-referencing-introducing-seedance-2-5 · https://docs.together.ai/docs/seedance2.5-quickstart
- MAGI-2: https://wavespeed.ai/models/sand-ai/magi-2/reference-to-video · https://morphic.com/resources/models/magi-2 · https://huggingface.co/sand-ai/MAGI-2-preview
