# PRD v4 — UGC Factory "Recreate"

Versi 4.0 · 12 Des 2026 · Owner: Yusuf (P2P Labs) · Builder: Grok Build

PRD ini menggantikan arah v3. File v3 tetap di repo sebagai lampiran, dan bagian yang masih berlaku dirujuk eksplisit. Kalau v3 dan v4 bertentangan, **ikuti v4**.

**Out of scope** (cukup di-consume, jangan di-redesign): `/commerce/products`, `/create/motion`, `/create/characters`, `/create/short-drama`.

### Changelog v4.1 (13 Des 2026, setelah M0b)
- **M0b lulus** untuk talking-review & hands-demo:
  - face sim SFace, threshold 0.548;
  - VO master Qwen TTS id;
  - WER talking 0.125, hands 0.
- **Unbox ditunda** sampai ada foto kotak tertutup. Ini aset wajib, bukan bug.
- **Constraint Wan terkonfirmasi:** `first_frame` tidak bisa digabung dengan `reference_audio`. Shot yang harus lip-sync wajib mode `plate`. Shot `first_last` dapat VO di edit.
- **Durasi take bicara** = durasi VO slice + 1.0 s handle. Pelajaran M0b: take 12 s untuk VO 12.88 s gagal WER.
- **Plate engine:** qwen-image-3.0 default dengan outfit lock (§6.2). seedream-5-pro jadi fallback kalau outfit QC gagal 2x.
- **Baru §5.5: Hook Library per brand.** Terinspirasi composio.dev/ugc-hooks: library hook video yang dicocokkan ke brand. Kita bikin versi sendiri dari sample kita, bukan copy konten mereka.
- **M1 diganti jadi "Satu halaman + satu video jadi"** (§9). Output harus 1 mp4 final dari sample → produk lain, bukan klip lepas.

---

## 0. Inti produk dalam satu kalimat

> **Ambil satu sample video UGC, lalu recreate jadi video baru dengan produk lain, creator kita sendiri, dan bahasa market.** Hook, urutan shot, framing, dan pacing tetap sama.

Mode kedua, **Concept**, pakai mesin yang sama tapi tanpa sample: lu pilih jenis konten (skill), sistem yang isi struktur dari template skill.

## 1. Keputusan yang dikunci

1. **Satu model workhorse: Wan 3.0, dua tier.**
   - `wan3.0-video` std ($0.07/s) buat draft.
   - `wan3.0-video-prime` ($0.14/s) buat final.
   - Bukti dari bake-off 12 Des:
     - Klip talking-review dan hands-demo udah kebaca UGC. Selfie arm-length, kamar beneran, label Medicube konsisten dan kebaca.
     - Ref foto creator + foto produk + ref audio diterima dalam satu request.
2. **Kualitas dikejar lewat Skill, bukan ganti model.** Model ganti tiap 3 bulan. Skill (cara bongkar sample dan cara nyuruh model) itu aset yang terus nambah.
3. **MAGI-2 ditunda.** Adapter-nya tetap boleh ada, tapi nggak dipakai di routing sampai ada alasan terukur.
4. **Seedance 2.5 cuma fallback buat shot faceless.** Wajah di-reject sebagai orang asli, dan biaya virtual portrait itu keputusan owner.
5. **Satu menu: `/create/ugc`**, tab **Video** dan **Carousel**. Masuk di M1.
6. **Bangun di atas yang udah ada.** Tipe F01–F14 / S01–S06 / T01–T13, library clip reference, pipeline evidence, dan docs `ugc-system` + Yapping Bible semuanya di-upgrade, bukan dibuang (detail di §2).

## 2. Apa yang udah ada, dan nasibnya

| Aset yang ada | File | Di v4 jadi |
|---|---|---|
| 33 tipe konten (F01–F14 faceless, S01–S06 slideshow, T01–T13 talent) | `lib/ugc-factory-recipes.ts` | **Skill**. ID tetap dipakai (`skill.legacyTypeIds`). 3 skill aktif dulu (§5), sisanya bertahap. |
| Library clip reference per tipe (upload, auto-file ke tipe via Jev) | `lib/factory-template-clips.ts`, `data/db/ugc-template-clips.json`, `data/media/ugc-templates/` | **Sample Library**. Clip yang udah ada tetap di sini. Auto-filing Jev tetap jalan, outputnya sekarang `skillId`. |
| Evidence per clip (ffprobe, scene cut, ASR, vision, cache `.evidence.json`) | `lib/factory-wizard-evidence.ts`, `lib/ugc-references.ts` | **Sample DNA** (§4). Pipeline yang sama di-upgrade: frame diambil di cut, ASR per kata, schema per shot. Cache lama diabaikan karena versinya naik. |
| Mode Duplicate / Adapt / New + step Reference → Changes → Creator → Variants → Results | `components/create/FactoryWizard.tsx` | Jadi 2 mode: **Recreate** (Duplicate+Adapt digabung) dan **Concept** (= New). Step UI disederhanakan (§7). |
| Import URL/upload reference (TikTok/IG/YT), measure, transcribe | `lib/ugc-reference-import.ts`, `UgcReferences.tsx` | Dipakai apa adanya buat intake sample. |
| Format, hook, batching playbook | `docs/ugc-system/FORMATS.md`, `HOOK_LIBRARY.md`, `BATCHING.md` | Jadi isi `skill.script` dan `hookBank` (§5). |
| Yapping Bible (75 sample, 10 narrative pattern) | `docs/ugc-factory-rebuild/references/` | Dipakai sebagai `narrativePattern` di DNA + aturan claims. |
| Adapter Wan / Seedance / spend cap / usage log | `dashscope-wan.ts`, `byteplus-dreamina.ts`, `spend-cap.ts`, `cloud-usage.ts` | Di-reuse. Wan di-extend (ref_image ≤10, ref_audio ≤5, first+last frame, negative_prompt). |
| Hasil M0 Grok | `lib/ugc-v3/*`, `data/media/ugc-v3/bakeoff/` | Dilanjutkan, jangan ditulis ulang. |

## 3. Alur Recreate (yang harus kerja duluan)

```
Sample video ─► Sample DNA ─► Skill match ─► Product + Creator + Market
                                   │
                                   ▼
                  Script recreate (per shot, claims ledger)
                                   ▼
            Keyframe per shot (still)  ── operator cek murah ──┐
                                   ▼                           │
           Render per shot (Wan std draft → Wan Prime final)   │
                                   ▼                           │
                Edit pass meniru edit sample ◄─────────────────┘
                                   ▼
                     QC + retake per shot ─► Export
```

Prinsip yang ditarik dari bake-off:
- **Satu take = satu aksi.** Unbox gagal karena satu take 5 detik disuruh buka, reveal, lalu taruh. Akibatnya objek muncul dan hilang (kotak tisu nongol, jar ganda).
- **Asset wajib per skill.** Unbox tanpa foto packaging = gagal. Sistem **blok** sebelum bayar.
- **Keyframe dulu, video belakangan.** Still itu murah, jadi komposisi, outfit, produk, dan packaging dikunci di still dulu. Baru setelah itu bayar per detik video.

## 4. Sample DNA

Upgrade dari pipeline evidence yang ada. Schema lengkap ada di **PRD v3 §5.3**, tetap berlaku. Yang berubah dari kode sekarang:

| Sekarang | v4 |
|---|---|
| 6 frame rata buat 30 detik | 3 frame per shot (awal/tengah/akhir) + 6 fps di 0–3 detik |
| `whisper-1` per segment | ASR per kata (`timestamp_granularities=["word","segment"]`) |
| Vision 1 call satu video, teks bebas | 1 call VLM per shot, JSON schema strict (shotType, framing, cameraMotion, faceVisible, eyeLine, productState, action, setting, onScreenText+style, edits) |
| Brief dari LLM teks | Dihapus. Semua turunan dari DNA. |

Tambahan v4: `dna.skillId` (hasil auto-file Jev, bisa dioverride) dan `dna.assetNeeds` (aset yang dibutuhkan sample ini, mis. `packaging` kalau ada shot buka kotak).

UI: timeline shot (thumbnail strip + transkrip per kata + role). Operator bisa koreksi lalu Lock.

## 5. Skill Library

### 5.1 Apa itu Skill
Skill = paket cara bikin satu jenis UGC: struktur shot, aset wajib, cara prompt, aturan script, aturan edit, dan cara cek. Disimpan sebagai file di repo supaya bisa di-review dan di-versioning:

```
apps/web/lib/ugc-v3/skills/
  talking-review.skill.json
  hands-demo.skill.json
  unbox.skill.json
  _schema.ts
  _blocks/          # potongan prompt bersama: device, setting per market, performance
```

### 5.2 Schema

```ts
type Skill = {
  id: string; version: number; name: string;
  legacyTypeIds: string[];                 // mis. ["T03","T07"]
  faceVisible: "yes" | "no" | "mixed";
  requiredAssets: Array<"creator" | "product_front" | "product_back" | "product_in_hand_scale" | "packaging" | "packaging_open" | "texture" | "voice_master">;
  shotGrammar: Array<{
    role: "hook" | "problem" | "discovery" | "demo" | "detail" | "proof" | "reaction" | "cta" | "broll";
    shotType: "selfie_talking" | "handheld_rear" | "propped_static" | "pov_hands" | "mirror" | "macro_detail";
    action: string;                        // template SATU aksi, mis. "lifts {product} into frame, label to lens"
    durationSec: [number, number];
    keyframe: "plate" | "first_last" | "none";  // cara ngunci shot
    speech: "creator" | "voiceover" | "silent";
    optional?: boolean;
  }>;
  promptBlocks: { device: string; setting: string; performance: string; style: string; negatives: string[] };
  script: { hookMechanisms: string[]; register: string[]; wordsPerSec: [number, number]; rules: string[] };
  edit: { jumpCutPauseMs: number; punchIn: boolean; captions: "word" | "phrase" | "none"; textHook: boolean; music: "none" | "low" };
  qc: { faceSim: boolean; productSim: boolean; ocrLabel: boolean; lipSync: boolean; objectPermanence: boolean };
  knownFailures: Array<{ symptom: string; fix: string }>;   // diisi dari QC dan review, dan terus nambah
};
```

Kalau ada **sample**, `shotGrammar` diambil dari DNA (sample menang), skill cuma ngisi yang kosong: aset wajib, prompt block, QC, dan known failures. Kalau **Concept**, `shotGrammar` skill dipakai langsung.

### 5.3 Tiga skill pertama

**A. `talking-review`** (legacy T03 Talking, T07 Review)
- Aset wajib: creator, product_front, voice_master.
- Shot grammar default (15–30 detik):
  1. hook, selfie_talking, 2–3 s: ngomong ke lensa, produk belum keliatan atau baru masuk frame. Keyframe: plate.
  2. discovery, selfie_talking, 3–5 s: angkat produk dekat lensa, label ke kamera, lirik produk lalu balik ke lensa.
  3. detail, handheld_rear atau macro, 2–3 s, silent/VO: close-up label/tekstur. Keyframe: plate.
  4. proof/reaction, selfie_talking, 4–8 s: penjelasan 1 fakta CONFIRMED + reaksi sensory.
  5. cta, selfie_talking, 2–3 s: santai, tanpa harga kecuali ada offer aktif.
- A-roll (1, 2, 4, 5) boleh dirender sebagai 1–2 take panjang (8–15 s) di setting yang sama, lalu dipotong jump-cut di edit.
- Known failures awal: mulut nggak sinkron kalau ref audio >15 s (batas Wan) → potong VO per take ≤15 s.

**B. `hands-demo`** (legacy F10 Hands-only, F13 Stop-scroll, T13 Demo)
- Aset wajib: product_front, product_back atau texture. Creator opsional (cuma tangan + outfit/lengan).
- Shot grammar default (10–20 detik):
  1. hook, pov_hands, 2 s: produk masuk frame dari bawah/samping, setting nyata (wastafel, meja rias).
  2. demo, pov_hands, 3–4 s: putar produk, tunjuk 1 detail dengan jari.
  3. demo, pov_hands/macro, 3–4 s: buka tutup / ambil isi (pad, krim) = satu aksi.
  4. detail, macro_detail, 2–3 s: tekstur di jari/punggung tangan.
  5. cta, pov_hands, 2 s: produk ditaruh, label ke lensa.
- Speech: voiceover (VO master) atau silent + teks. Seedance faceless boleh jadi fallback kalau Wan gagal QC 2x.
- Known failures: jari tambahan saat tangan dekat lensa → framing MCU, jangan ECU tangan.

**C. `unbox`** (legacy F07 Unbox, F08 What's in the box, T01 Unbox talk)
- Aset wajib: **packaging** (foto kotak tertutup), product_front. Disarankan: packaging_open (foto kotak terbuka / isi).
- **Blok render kalau `packaging` kosong.** UI kasih 2 pilihan: upload foto kotak, atau ganti skill ke hands-demo.
- Shot grammar default (10–20 detik):
  1. hook, pov_hands atau selfie, 2–3 s: kotak tertutup di tangan/meja. Keyframe: plate (kotak dari foto packaging).
  2. open, pov_hands, 2–3 s: **satu aksi**: buka tutup/segel. Keyframe: first_last (first = kotak tertutup, last = kotak terbuka).
  3. reveal, pov_hands, 2–3 s: **satu aksi**: angkat produk keluar. Keyframe: first_last (first = kotak terbuka, last = produk di tangan).
  4. detail, macro/handheld, 2–3 s: label/isi.
  5. reaction/cta, selfie (talent) atau pov, 2–4 s.
- Known failures (dari bake-off): objek muncul/hilang saat satu take berisi >1 aksi → wajib 1 aksi per take + first_last keyframe. Benda random (kotak tisu) masuk frame → prompt sebut isi meja secara eksplisit dan batasi benda di meja.

### 5.4 Skill makin tajam (loop)
- Setiap take yang gagal QC atau di-reject operator → form 1 klik "kenapa" (wajah beda, produk salah, objek hilang, gerak aneh, mulut nggak sinkron, kerasa AI, lainnya) + catatan.
- Kalau ada 3 kegagalan dengan gejala sama di satu skill, dashboard skill nampilin itu, dan operator/Grok nambah `knownFailures` + fix (ubah prompt block, durasi, atau keyframe).
- Skill di-versioning; setiap take nyimpen `skillId@version` di lineage. Jadi kelihatan versi mana yang lebih bagus.
- Performance (views/CTR/CVR via import CSV) masuk belakangan (M9).

### 5.5 Hook Library per brand (v4.1)

**Kenapa:** 1–3 detik pertama yang nentuin video ditonton atau di-skip. Hook paling efektif kalau diambil dari pola yang udah kebukti di kategori/brand sejenis, bukan ditulis dari nol. Inspirasinya library hook video yang bisa dicari "buat brand gue" ala composio.dev/ugc-hooks. Kita bangun sendiri dari sample yang kita punya.

**Sumber hook:**
- Setiap Sample DNA otomatis menyumbang 1 entri dari `dna.hook` (0–3 detik).
- Tambahan dari upload/URL khusus hook (cukup klip 2–5 detik, nggak perlu video penuh).
- Seed awal dari library clip yang ada + 75 sample Yapping.

**Entri hook:**
```ts
type HookEntry = {
  id: string; sampleId: string; clip: { startSec: number; endSec: number; url: string; thumb: string };
  mechanism: "question" | "objection" | "pov" | "result_first" | "pattern_interrupt" | "social_proof" | "secret" | "comment_reply" | "contrarian" | "list" | "identity" | "other";
  visual: string;              // apa yang terjadi di frame, 1 kalimat
  spokenPattern: string;       // POLA, bukan transkrip: "pertanyaan ke penonton soal {masalah} + produk masuk frame"
  textOverlayPattern: string | null;
  shotType: string; faceVisible: boolean; productVisibleBySec: number | null;
  category: string;            // skincare, kitchen, toys, fashion, ...
  audience: string[]; tone: "casual" | "hype" | "calm" | "expert" | "funny";
  priceTier: "budget" | "mid" | "premium" | "unknown";
  market: string; language: string;
  skillIds: string[];          // skill yang cocok dipasangi hook ini
  performance?: { views?: number; ctr?: number; hookRate?: number; source: "import" | "manual" };
};
```

**Brand Profile** (baru, disimpan di ugc-v3; baca data dari Products/Campaigns, nggak ngubah modul itu):
- `brandId`, kategori, audience, tone, price tier, market, bahasa.
- Kata yang wajib/terlarang.
- Klaim yang boleh (link ke facts CONFIRMED).
- 3–5 sample favorit brand.
- Profil dibuat sekali per brand. Bisa di-draft otomatis oleh LLM dari listing produk + sample favorit, lalu operator koreksi.

**Matching** (tombol "Cari hook buat brand ini"):
1. Filter keras:
   - `faceVisible` cocok dengan creator yang tersedia;
   - skill yang dipilih;
   - bahasa bisa diadaptasi;
   - mechanism tidak butuh klaim yang tidak dimiliki brand (mis. `result_first` diblok kalau brand tidak punya result claim CONFIRMED).
2. Skor:
   - kemiripan embedding (category+audience+tone) brand vs hook: 50%;
   - performa kalau ada: 30%;
   - variasi mechanism, supaya 5 hook teratas tidak sama semua: 20%.
3. Output: 5 hook teratas, masing-masing dengan alasan 1 kalimat + preview klip + versi tulisan yang sudah diadaptasi ke produk & bahasa brand (lewat Claims Ledger).

**Dipakai di mana:**
- **Recreate:** default hook = hook sample. Operator bisa "Swap hook". Hanya shot 1 yang ditulis ulang + dirender ulang. Shot lain tidak disentuh.
- **Concept:** hook dipilih dari library dulu, baru skill mengisi sisanya.
- **Variants:** 1 video × 3–5 hook = varian A/B murah (cuma bayar shot hook).
- Hook library tampil sebagai grid video autoplay-on-hover, filter mechanism/kategori/skill/market.

**Rights:** klip hook dari konten publik hanya untuk referensi internal (pola). Jangan pernah dipakai sebagai footage di video final.

## 6. Render: Keyframe + Wan

### 6.1 Dua strategi per shot (pilih di skill, divalidasi di M0b)
- **`plate` (reference mode):** request Wan dengan `reference_image` = plate shot itu (creator+produk dalam setting) + foto produk; `reference_audio` = potongan VO master (≤15 s total) kalau shot bicara.
- **`first_last` (keyframe mode):** `first_frame` (+ `last_frame`) = still yang dibuat untuk shot itu. Dipakai buat transisi state (kotak tertutup → terbuka). Catatan docs: first/last frame tidak bisa digabung dengan reference_*. Jadi suara shot ini = VO di edit, bukan lip-sync. Kalau shot butuh bicara di depan kamera, pakai `plate`.

### 6.2 Keyframe/plate generator
- Image model dengan ref character + produk + packaging (pilih yang terbaik dari engines yang ada: Seedream 5 / Nano Banana / GPT Image 2.5 / Qwen Edit; dites di M0b).
- Prompt pakai blok Realism dari PRD v3 §3 (kamera HP, setting lived-in, cahaya campuran). Jangan "plain wall".
- **Outfit lock (v4.1):** ref image ke-3 = foto outfit character (crop badan dari foto Characters), dan prompt menyebut outfit secara literal (mis. "plain white crew-neck cotton t-shirt"). QC: VLM jawab ya/tidak "outfit sama dengan referensi". Gagal 2x → pindah ke engine fallback.
- Label kecil di plate boleh blur. Label produk di video dibawa oleh ref foto produk asli, bukan oleh plate.
- **Operator approve still sebelum video dirender.** Biaya still sekitar $0.03–0.07, jauh lebih murah dari salah render video.

### 6.3 Prompt compiler
Struktur positif dari PRD v3 §8.3 tetap berlaku, dengan tambahan:
- Kalimat aksi diambil **dari DNA shot sample** (recreate) atau `shotGrammar.action` skill (concept), dengan `{product}` diganti nama + deskripsi fisik produk baru.
- Isi meja/frame disebut eksplisit dan dibatasi ("on the table: only the jar and a phone").
- Negatif maks 10 item di `negative_prompt`.
- `prompt_extend=false`.

### 6.4 Tier
Draft = Wan std 720P semua shot. Final = Wan Prime cuma buat shot yang sudah lolos review draft. Estimasi biaya muncul sebelum klik.

## 7. UX (satu halaman, tab Video)

Mode toggle: **Recreate** | **Concept**.

Recreate:
1. **Sample**: pilih dari Sample Library (clip lama tetap ada, dikelompokkan per skill), atau upload/URL.
2. **DNA**: timeline shot, transkrip, skill terdeteksi, aset yang dibutuhkan. Lock.
3. **Swap**: Product (picker Products), Creator (picker Characters), market/bahasa. Checklist aset wajib skill (merah kalau kurang, ada tombol upload).
4. **Script**: side-by-side line sample vs line baru per shot, badge claims, 3 hook alternatif.
5. **Keyframes**: grid still per shot, approve/regenerate.
6. **Render & Review**: draft → final, player + per-shot take, retake per shot, export.

Concept: step 1 = pilih Skill (kartu skill dengan contoh), sisanya sama mulai step 3.

Mode lama Duplicate/Adapt/New disembunyikan setelah M3 (data lama read-only).

## 8. Bagian v3 yang tetap berlaku
- §3 UGC Realism Spec
- §6.2 Product Lock (fidelityClass) + §6.3 Voice Lock (VO master dibuat dulu)
- §7.2–7.3 aturan script + **Claims Ledger**
- §9 UGC Edit Pass
- §10 QC (face sim pakai OpenCV SFace, threshold dikalibrasi, lihat changelog v3.1)
- §12 Carousel (dipindah ke M8, pakai skill S01–S06)
- §13 Compliance & edge cases (AI disclosure, rights sample, tidak generate anak)

Yang **dicabut dari v3**: router multi-model (§8.2), MAGI di M0, Clone-Edit sebagai fitur aktif.

## 9. Milestone v4

| M | Isi | Selesai kalau |
|---|---|---|
| **M0b** Closeout bake-off | Face sim SFace, VO master (Qwen TTS / VoiceStudio), Wan `plate` vs `first_last`, unbox ulang dengan foto packaging, uji image model buat plate | Lihat prompt Grok |
| **M1** Satu halaman + satu video jadi | `/create/ugc` tab Video+Carousel, nav cuma "UGC Factory" + "Fashion Motion", redirect route lama. Sample Library dari `ugc-template-clips.json`. Recreate end-to-end v0 (talking-review + hands-demo): sample → skill → script → plate → Wan draft → **assembler** (concat take + VO master + caption per kata + room tone) → 1 mp4 | Klik dari 1 halaman menghasilkan **satu mp4 final 1080×1920** buat produk ≠ produk sample, dan di-review di halaman yang sama |
| **M1.5** Hook Library + Brand Profile | §5.5: entri dari DNA, brand profile, matching, swap hook di shot 1 | 5 hook teratas buat Medicube + 1 video dengan hook di-swap tanpa render ulang shot lain |
| **M2** Sample DNA | Upgrade evidence → DNA (§4), UI timeline + override | 3 sample (talking, hands, unbox) punya DNA dengan cut ±0.2 s + kata ber-timestamp |
| **M3** Skill engine + 3 skill | Schema + loader + 3 file skill + match DNA→skill + cek aset wajib | Unbox tanpa packaging diblok; skill dipilih otomatis dari DNA |
| **M4** Script recreate | Line mapping per shot, claims ledger, hook alt | Kata per shot ±15% dari sample; 0 result_claim lolos |
| **M5** Keyframes + Render + QC | Plate/keyframe per shot, approve, Wan draft/final, QC per shot + retake + form "kenapa" | 3 video recreate end-to-end (1 per skill) dengan produk ≠ produk sample |
| **M6** Edit pass | Jump cut, punch-in, caption per kata, text hook, audio mix, finishing, export | 1080×1920, tanpa padding, caption di safe zone |
| **M7** Concept mode + 3 skill berikutnya | Concept flow + skill dari tipe dengan clip terbanyak di library (mis. GRWM/T08, POV/T10, problem-solution/F05) | 1 video concept per skill baru |
| **M8** Carousel | v3 §12 di atas skill S01–S06, character+produk lock yang sama | 2 carousel recreate dari sample screenshot |
| **M9** Variants, batch, performance import, cleanup | v3 §11, import CSV performa ke skill, hapus engine lama | 1 sample × 2 produk × 2 creator × 2 market dalam satu batch |

Berhenti untuk review di akhir M0b, M3, M5.

## 10. Biaya (planning)
- Recreate 20 detik, 5 shot: draft Wan std 20 s × $0.07 = $1.40; final Wan Prime 20 s × $0.14 = $2.80; plates 5 × ~$0.05 = $0.25; retake buffer 35% ≈ $1.00.
- **Total ≈ $5.5 per video final termasuk draft**, atau sekitar $3.5 kalau draft dilewati untuk skill yang udah stabil.
