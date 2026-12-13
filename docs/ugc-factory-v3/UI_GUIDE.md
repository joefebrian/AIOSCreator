# UGC Factory UI

This page is `/create/ugc` only. Other pages stay as they are.

## Chrome

One title: UGC Factory. Next to it: Video | Carousel, Recreate | Concept, and the chip `Biaya sesi $x.xx`. Video in this session stays at $0.00. Carousel shows the carousel ledger, cap $6.

## Desktop

At 1440 the page is three columns: stepper 280px, canvas, inspector 320px. Spacing uses 4, 8, 12, 16, and 24. Cards use radius 12. Inputs use radius 8 via `inputClass`. One accent, `#652DFF`. Type is 13, 14, 16, and 24. Focus is a purple outline.

Carousel steps: Sample, DNA, Brand & Produk, Copy, Gambar, Export.

Video steps: Sample, Swap, Script, Plates, Render, Video. The canvas is a gallery of finished clips: thumb, duration, cost, QC, Download. No stacked player. No new video render.

## Mobile

At 390 the stepper is a horizontal tab row. The inspector is a bottom sheet. The canvas stays the phone preview or the gallery.

## Carousel canvas

The phone frame is 9:16 or 4:5. Arrows and dots move between slides. Text can be hidden. Starters show as wireframe cards (image type and the text pattern), not photos. Uploaded samples are not used as the final pixels.

The image model is a required radio in the inspector. Nothing is preselected. The Rekomendasi badge is only a hint: person slides point at `qwen-image-3.0`, product-only slides point at the other ready engine. The pay button reads `Generate N slide · ~$x.xx` and stays disabled until a model is chosen.

Technical warnings are a small yellow badge with a tooltip. Empty states are one sentence and one button. Loading is a skeleton.

## Inspector

Brand, product thumb and short name, creator avatar, market and language, image model, and the SKU warning.
