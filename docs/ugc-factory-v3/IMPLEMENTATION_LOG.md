# UGC Factory v3 — implementation log

M0 berhenti di sini untuk review. M1 belum dimulai.

## Peta file (Lampiran A)

Yang di-retire nanti, masih utuh, tidak ditambah fitur:

- `components/create/FactoryWizard.tsx` dan `lib/factory-wizard*.ts`
- `lib/ugc-factory-v2.ts`
- `app/create/ugc-factory/legacy-board.tsx`, `lib/ugc-factory-board.ts`
- `lib/ugc-carousel.ts`, `lib/factory-carousel.ts`, `components/create/UgcCarousel.tsx`
- `lib/factory-wan-run.ts`, `lib/ugc-factory-recipes.ts`

Yang dipakai ulang: `ugc-reference-import.ts`, `dashscope-wan.ts`, `byteplus-dreamina.ts`, `higgsfield.ts`, `spend-cap.ts`, `cloud-usage.ts`, `factory-voice.ts`, `fact-evidence.ts`, katalog produk, dan still karakter.

Kode baru ada di `apps/web/lib/ugc-v3/`. Route `/create/ugc` belum dibuat. Itu bagian milestone sesudah render path-nya lolos.

## Beda dokumen provider vs PRD §8.1 (12 Des 2026)

Dokumen yang dipakai: Alibaba Wan 3.0 API reference (11 Des 2026), Higgsfield MAGI-2 reference-to-video, dan contoh Ark Seedance untuk `audio_url` + `reference_audio`.

- Wan tidak punya field `negative_prompt`. Adapter menerima argumen itu dan tidak mengirimnya.
- `reference_audio` dan `reference_video` Wan harus URL https publik. Gambar boleh base64. `first_frame` tidak boleh dicampur dengan `reference_audio`.
- Default resolusi API Wan adalah 1080P. Panggilan lama tetap 720P, karena kartu tarif yang ada adalah 720P.
- Batas Wan yang cocok dengan PRD: gambar ≤10, audio ≤5 dan total ≤15 d, video referensi ≤5 dan total ≤15 d. Audio satu klip minimal 1 d.
- MAGI-2 di akun Higgsfield yang sudah ada: `sand/magi-2/reference-to-video`, 1080p saja, $0.08/d, durasi 4–30 d, gambar ≤10, video ≤5 (tiap klip 2–30 d, total ≤30 d), audio ≤5 (tiap klip 2–30 d, total ≤30 d). Halaman API tidak menyebut 25 fps. PRD menulis 25 fps. Angka itu tidak dipakai.
- WaveSpeed tidak dipanggil. Akun Higgsfield sudah ada, dan PRD melarang pindah model diam-diam.
- Seedance 2.5: `generate_audio` ada di request. Audio referensi dikirim sebagai `audio_url` role `reference_audio`, URL https. Batas 10 audio dan 30 gambar mengikuti catatan sekunder, belum dihitung dari error Ark.

## Yang jalan

`npx tsx lib/ugc-v3/ugc-v3.check.ts` lulus. Cek itu mengunci batas referensi, body request, gate `assertSpendAllowed`, dan larangan menulis id model provider di `lib/ugc-v3/*.ts`.

Tiga take Wan 3.0 Prime 720P, 5 detik, 9:16, karakter Adhisti Laras (`120ad4e4-cbcd-42b6-84ad-7de087b2b0d1`) plus foto Medicube Toner Pads (`eefa1394-fecc-4d47-af1c-2db6e55269ce`) plus satu audio referensi:

| Adegan | Job | File | Ukur |
|---|---|---|---|
| talking-review | `f043fe2f-dddc-4746-979f-a971b8498472` | `data/media/ugc-v3/bakeoff/talking-review-wan-prime.mp4` | 720×1280, H.264, AAC, 5.04 d |
| unbox | `9d562786-c8aa-4bd6-8630-4f1a554170d4` | `data/media/ugc-v3/bakeoff/unbox-wan-prime.mp4` | 720×1280, audio ada, 5.04 d |
| hands-demo | `41282998-123e-411b-83d0-adc2a4ef31f6` | `data/media/ugc-v3/bakeoff/hands-demo-wan-prime.mp4` | 720×1280, audio ada, 5.04 d |

Tiap file punya `*.lineage.json` dengan karakter, produk, audio, slot, provider, job id, dan perkiraan biaya. `nativeAudioVerified` untuk slot `wan-prime` di-set true karena ffprobe melihat stream audio. Tarif daftar 3 × $0.70 = $2.10. Itu bukan invoice.

Audio referensi 3.12 d. `edge-tts` gagal di websocket Bing. Clip yang terpakai adalah file suara pabrik yang sudah ada di `data/media/ugc-factory-vo/_cache`.

`uguu.se` tidak resolve (`EAI_AGAIN`). Audio publik untuk Wan dan Seedance naik lewat tmpfiles.org. `hostPublicFile` sekarang lanjut ke host berikutnya kalau uguu gagal di jaringan.

## Yang belum

- Face sim ArcFace tidak terukur. `insightface` 2.1 crash saat import. `insightface` 0.7.3 butuh MSVC dan tidak ter-build. Tiga frame sudah diekstrak (`*.jpg`). Routing `primary` tetap null karena tidak ada skor ≥ 0.55.
- Seedance 2.5, tiga percobaan, ditolak sebelum video jadi. Gambar karakter di `content[1]` dianggap orang sungguhan. Request id: `021797045584070c305af2c12e62e554ff5b6f08b2a8ff74d5c67`, `0217970456681260d9bd7330cfa68208494cd13d7460bba4f4aca`, `021797045742585b60c2cebbbed8b1cc7b57b46439bb32bc7b9ac`. Audio native Seedance belum terverifikasi.
- Satu percobaan tambahan mendaftarkan still yang sama sebagai virtual portrait. API aset membalas: butuh langganan advanced atau premium. Tidak ada video.
- MAGI-2, tiga percobaan, `{"detail":"model_unavailable"}` dari `https://api.higgsfield.ai/sand/magi-2/reference-to-video`. Tidak ada take.
- Routing `a-roll-long`, `clone-edit`, `hero-label`, dan `silent` belum diuji. Tiga route yang diuji (`a-roll-short`, `demo-motion`, `broll`) berisi bukti di atas, tanpa primary.

Detail baris ada di `docs/ugc-factory-v3/bakeoff-m0.json`.

## Keputusan

M0 belum selesai menurut syarat v3: MAGI dan Seedance tidak punya take. Face sim v3 (insightface) tidak jalan. v4 mengganti syarat itu. Lanjut ke M0b di bawah. M1 tidak dimulai.

## M0b (v4)

v4 menang atas v3. MAGI tidak dirender dan `bakeoff` slot-nya dimatikan. Seedance tidak dipakai untuk wajah.

### Face sim

YuNet `face_detection_yunet_2023mar.onnx` sha256 `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`. SFace `face_recognition_sface_2021dec.onnx` sha256 `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79`.

Genuine Adhisti (headshot vs front / identity / 3/4) rata 0.8672. Lima wajah lain rata 0.2289. Threshold = max(0.363, (0.8672+0.2289)/2) = **0.548**. Tersimpan di `ugc-v3.models.json` → `qc.faceSimThreshold`.

Skor median 3 frame pada take Wan Prime yang lama: talking-review 0.775 lulus, unbox 0.807 lulus, hands-demo tidak ada wajah.

### Suara

Qwen `qwen-audio-3.1-tts-flash`, suara perempuan `longanhuan_v3.1`, `language_hints: ["id"]`, instruksi "santai, kayak video call ke temen". Wav 12.88 d di `data/media/ugc-v3/m0b/voice.wav`. Whisper word timestamps di `voice.words.json` (32 kata). Key OpenAI yang berlabel character ditolak 401. Yang dipakai key default.

### first_frame + audio

Satu request 2 d Wan std, first frame Adhisti plus audio plus `negative_prompt`. API menolak: `first_frame cannot be combined with other media types except last_frame`. Shot yang mulutnya harus ikut suara tetap mode plate. `negative_prompt` ikut terkirim di request itu dan bukan alasan penolakannya.

### Plate

Dua engine yang key-nya hidup: Qwen Image 3.0 Pro cosine 0.891, label "medicube" kebaca, teks kecil di bawahnya rusak, bajunya jadi bodysuit. Seedream 5 Pro cosine 0.761, label "medicube" kebaca, teks kecil lebih rusak, bajunya kaos putih. Pemenang: Qwen.

### Render Wan std 720P

| Skill | Shot | Mode | Detik | Biaya daftar | faceSim | WER | objectPermanence | Hasil |
|---|---|---|---|---|---|---|---|---|
| talking-review | a-roll | plate | 12 | $0.84 | 0.815 | 0.281 | — | gagal, suara 12.88 d tidak muat |
| talking-review | a-roll | plate | 14 | $0.98 | 0.826 | 0.125 | — | lulus |
| hands-demo | masuk frame | foto jar + audio slice | 4 | $0.28 | wajah tidak diminta | 0 | — | lulus |
| hands-demo | putar + tunjuk | foto jar + audio slice | 4 | $0.28 | wajah tidak diminta | 0 | — | lulus |
| hands-demo | buka tutup | foto jar + audio slice | 4 | $0.28 | wajah tidak diminta | 0 | — | lulus |
| unbox | — | — | — | $0 | — | — | — | diblok, tidak ada foto karton |

Path:

- `data/media/ugc-v3/m0b/talking-review-14.mp4`
- `data/media/ugc-v3/m0b/hands-1.mp4`
- `data/media/ugc-v3/m0b/hands-2.mp4`
- `data/media/ugc-v3/m0b/hands-3.mp4`

Preview: `http://127.0.0.1:3000/api/media/ugc-v3/m0b/talking-review-14.mp4` dan `hands-1.mp4`, `hands-2.mp4`, `hands-3.mp4` di folder yang sama.

Ledger daftar sekitar $3.20, di bawah batas $8. Termasuk probe 2 d yang ditolak. Bukan invoice.

### Skill

`apps/web/lib/ugc-v3/skills/talking-review.skill.json`, `hands-demo.skill.json`, `unbox.skill.json`, plus `_schema.ts`. `knownFailures` diisi dari take ini.

### Yang perlu keputusan Yusuf

1. Upload foto karton Medicube tertutup (dan foto karton terbuka kalau ada). Delapan foto di produk `eefa1394` semuanya jar atau iklan. Unbox tidak dirender.
2. Plate engine: Qwen menang skor muka dan label, tapi bajunya jadi bodysuit. Seedream tetap kaos, skor muka lebih rendah. Pakai Qwen, atau pindah ke Seedream?
3. Open dan reveal unbox tidak bisa lip-sync. `first_frame` tidak mau digabung dengan audio. Suara shot itu nempel di edit.

## M1

Satu halaman `/create/ugc` (tab Video + Carousel). Nav UGC Generator tinggal UGC Factory dan Fashion Motion. `/create/ugc-factory` dan `/create/ugc-generator/carousel` redirect. Wizard lama di `/create/ugc/legacy`.

Dua final 1080×1920:

| Video | Shot | Mode | Detik | Biaya daftar | faceSim | WER | Retake | Hasil |
|---|---|---|---|---|---|---|---|---|
| talking, sample T02, produk Medicube | selfie | plate | 16 | $1.12 | 0.83 | 0.29 | tidak (bug di batas 16 d) | QC gagal di WER |
| hands, sample F10, produk Medicube | hands | foto produk + VO | 16 | $1.12 | — | 0.129 | tidak | lulus |

Outfit lock jalan: kaos putih dan jeans biru. Plate pertama sempat bikin toples kaca. Plate yang dipakai di final talking sudah tub putih tutup biru. Tulisan kecil di label tetap rusak.

Total ledger job sekitar $5.53. Di bawah batas $10. Prime tidak dipakai. Unbox tidak dirender.

Path:

- `data/media/ugc-v3/jobs/5bf31b5b-bdb6-4fdf-91be-082f5a0f3cc7/final.mp4`
- `data/media/ugc-v3/jobs/2fe334fd-b257-4694-97c6-44a2cd925803/final.mp4`

Screenshot headless Edge tidak sempat nulis file. Halaman `/create/ugc` membalas 200 dan HTML-nya memuat Recreate plus link Wizard lama.

## Carousel C1–C3

Empat zip, model `qwen-image-3.0`, video $0. Ledger carousel utama selesai di $1.966 sebelum Patch 1, lalu naik jadi $3.528 karena patch ikut menulis ledger yang sama.

- `data/media/ugc-v3/carousel/daily-medicube/carousel.zip`
- `data/media/ugc-v3/carousel/daily-tumbler/carousel.zip`
- `data/media/ugc-v3/carousel/how-tumbler/carousel.zip`
- `data/media/ugc-v3/carousel/daily-medicube-hook2/carousel.zip`

Produk kedua: CIVAGO tumbler, karena barang yang diulang tiap hari. Beberapa slide Medicube masih ada huruf di gambar model setelah satu retake.

## Patch 1

Cap patch $2. Terpakai $1.562. Edit teks $0, ledger patch tidak bergerak.

Radio model tidak bereaksi karena elemen inspector yang sama dipasang di kolom desktop dan di sheet mobile. Sekarang dua inspector terpisah. Pilihan disimpan di `localStorage` key `ugc-carousel-draft`. Tes Playwright: pilih `qwen-image-3.0`, reload, radio tetap terpilih.

Uji satu plate selfie Adhisti pegang Medicube:

| Model | Face sim | Outfit | Label | Biaya |
|---|---|---|---|---|
| muse-image-1.0 | 0.649 | ok | ok | $0.01 + VLM |
| qwen-image-2.1 | 0.827 | ok | rusak | $0 GPU + VLM |

Rekomendasi picker: wajah = Qwen 3.0 (0.891). Produk = Muse (label ok). Seedream tetap mati, BytePlus minta plan. Qwen 2.1 badge lisensi riset.

Carousel tangan saja `how_i_use_it` × Medicube × `qwen-image-3.0`: `data/media/ugc-v3/carousel/hands-medicube/carousel.zip`. Wajah tidak terlihat di keenam slide. Slide 6 diubah dari selfie ke tangan.

Carousel tanpa orang `always_in_my_bag` × CIVAGO × `qwen-image-3.0`: `data/media/ugc-v3/carousel/none-tumbler/carousel.zip`. Lima dari enam slide masih ketahuan ada wajah setelah satu retake.

Edit slide 1 hands-medicube: "malam" jadi "hari", posisi bawah, style `black_box_white_text`. Overlay saja. Patch spend tetap $1.562. Zip di-refresh. Bug pertama: teks hitam di atas kotak hitam. Sudah dibetulkan sebelum laporan.
