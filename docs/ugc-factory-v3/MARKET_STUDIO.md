# UGC Factory for affiliate operations

## Production workflow

1. Open **Products**, import a supported listing or create the product manually. Save a local identity photo and add alternate views. Use **Markets & Affiliate** to match the specific variant and review its latest tracked URL in each market. Confirm the landing page by hand. A short URL alone cannot establish the product match.
2. Choose **Buat UGC** from a product, or start at `/create/ugc`. Click an image to inspect its angles and zoom. Select the name or click **Pilih produk ini** to apply the SKU. To change the default image, open the photo in **Products** and choose **Jadikan utama**. Select one SKU and one format. Use **Recreate** to follow the opening of an authorized reference clip, **Konsep baru** to start from a product photo or **Edit lokal** to cut existing footage. Use **Carousel** for slides.
3. Set the markets, cast, language and opening. **Pemeran asli** requests that the model retain the adult actor in the reference and requires permission for all selected markets. Select **Kreator** and **Ikuti latar video** to change the actor while retaining the setting. Choose **Tangan** for a hands-only treatment. Check appearance, labels and hand movement on every output. Results depend on the model.
4. Review the localized starter lines and edit the hook, product line and CTA. To adapt an edited script, choose **Adaptasi dari … ke negara lain**. A local chat model in LM Studio is the default. The separate Qwen option sends the script and locale choices to DashScope. Review and select the translations to apply. Unselected markets retain their existing copy. The visual reference does not automatically transcribe the speaker.
5. Review costs, editorial accuracy and rights before starting. **Hasil** tracks each country, allows stopping queued work, and reopens failed variants for manual review. Download an individual output or a batch ZIP with a folder per finished market and a status manifest. Recheck the disclosure, CTA, link and claims before publishing. The factory exports drafts. No distribution account is contacted.
6. **Short Drama** opens the same editor as the sidebar and the **Drama** action in Products. The active market, locale, SKU, selected cast and location travel with the link. Start from a premise, script or genre example. Choose an ending and a role for the optional product. The editor uses the catalog photo and approved facts at creation time. It leaves affiliate copy in UGC Factory.
7. Review **Naskah** and edit the dialogue for each three-second beat. Use **Referensi** to prepare cast and location images. In **Storyboard**, check the opening frame and the action timeline. Use **Cek & render** to verify the inputs for the selected video model and confirm each render. Download each 15-second episode in **Hasil**, or combine all episodes after they finish. Review disclosures separately before posting.

| Market | Default | Other choice |
| --- | --- | --- |
| Indonesia | id-ID | |
| Malaysia | ms-MY | en-MY |
| Singapore | en-SG | |
| Thailand | th-TH | |
| Philippines | fil-PH | en-PH |
| United States | en-US | |
| Australia | en-AU | |

A missing, unconfirmed, mismatched, unavailable or superseded destination produces a draft without a store URL. The export includes an affiliate disclosure and flags AI-generated visuals where applicable. Previously downloaded or completed exports are snapshots. Check old links again before reuse. Existing marketplace imports are still subject to the shop, account and region. Additional markets do not imply a new API integration or an affiliate account.

## Grok Build handoff

- Use a **single persistent Node process** with a writable local filesystem. A short-lived serverless request or several independent replicas cannot reliably run this queue. Keep the app private to trusted operators. Preserve the existing `CREATOROS_DATA_DIR` and take a backup of its `db` and `media` directories before switching builds. The default is the repository's `data` directory.
- Keep the repository and runtime files together. The app reads the versioned templates, model catalog, Python script and fonts at run time. Use Node 24 and the checked-in lockfile. Run from `apps/web` with `npm ci`, `npm run build` and `npm start`. The pnpm alternative is `pnpm install --frozen-lockfile`, `pnpm build`, then `pnpm start` in the same directory. Keep the existing host, port and service manager.
- Install FFmpeg with libx264 and libass, FFprobe and a Thai-capable font such as Noto Sans Thai. Set `FFMPEG_PATH` and `FFPROBE_PATH` if needed. Allow uploads up to 80 MiB plus multipart overhead at the proxy.
- Optional face comparison uses `PYTHON_PATH`, OpenCV, and the YuNet and SFace files listed in `lib/ugc-v3/ugc-v3.models.json` under `media/ugc-v3/models`. Missing comparisons require visual review. No model weights or keys are in this change.
- Local editing renders 3–30 seconds of center-cropped, muted 1080 × 1920 footage with three timed text cards and an SRT. Photo carousels cycle through saved catalog images. These two options work without cloud credentials. Local script adaptation uses `127.0.0.1:1234/v1` on the server. Optional `LM_STUDIO_API_KEY` and `LM_STUDIO_MODEL` configure that service.
- Cloud video uses the Wan Singapore account for Qwen speech and Wan Standard or Prime, plus an OpenAI account for Whisper. Configure in Settings or use `DASHSCOPE_WAN_API_KEY` and `OPENAI_API_KEY`. Recreate sends only the selected 3–12 second silent excerpt to temporary **public** hosting (Uguu or Litterbox). Anyone with its URL may read it. Avoid confidential footage. Wan receives product and optional cast images, the reference URL and the provider's speech URL. Concept mode skips the public video host. Audio or the talking take goes to Whisper.
- Optional carousel image generation uses Meta Muse or Qwen Image. A separate Qwen account enables vision checks and cloud script adaptation. Missing providers stay disabled. Seedance and Magi are not new batch options. Review configured rates, the global spend cap and the separate cumulative carousel cap before live use. UI amounts are estimates. Provider billing is authoritative.

## Verification and recovery

First run the local video and photo carousel on disposable assets and inspect the download, Thai text and captions. Run `npx tsx lib/ugc-v3/studio.check.ts` from `apps/web` for the offline integration suite. The suite creates an isolated temporary data directory, intercepts network requests and exercises real FFmpeg, slide, ZIP and subtitle processing. Run `npx tsx lib/drama-story.check.ts` to verify catalog photo order, cast eligibility, script failures, episode continuity and timed dialogue with a simulated writer. Provider tests use fixtures. Confirm one authorized live variant before scaling to several markets.

The worker locks `db/ugc-batches/active` and updates its heartbeat every 30 seconds. One batch runs at a time. Cancellation skips queued countries. It cannot recall a submitted provider job. After a crash, a missing heartbeat for ten minutes marks unfinished rows as interrupted. Check Usage and the recorded provider task before manually resubmitting. There is no automatic paid restart. An interrupted request may still have been billed.

Video files and lineage live in `media/ugc-v3/jobs/<result-id>`. Carousel slides, raw images and packages live in `media/ugc-v3/carousel/<result-id>`. Drafts are stored per browser and format. For rollback, stop new work, let the active job finish, and restore the previous application build against the preserved data backup. Keep newly generated media separately if reverting the database.
