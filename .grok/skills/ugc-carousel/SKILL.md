---
name: ugc-carousel
description: >
  Pick a carousel type for one AIOSCreator catalog SKU and draft the on-image lines
  the UGC Carousel generator can use. Use when the user says UGC carousel, carousel
  type, affiliator carousel, shoppable photos, or /ugc-carousel. Does not post,
  schedule, or call an image model.
---

# UGC carousel types

Draft one unpublished carousel for one catalog SKU. Read these before writing a line. They own the live caps, markets, angles, fact filter, and which angle may render stills:

- `apps/web/lib/ugc-carousel.ts`
- `apps/web/lib/ugc-carousel-store.ts`
- `presentFact` in `apps/web/lib/fact-evidence.ts`

Claims and disclosure follow `aioscreator-affiliate`. This skill only picks the type and drafts lines.

The stills are already 9:16. That matches an unpublished Instagram Stories image set of two to five stills. It is not an Instagram Feed carousel and not a Shopee listing upload.

## Pick

Use the first row that fits the request.

| Request | Draft |
| --- | --- |
| Problem-aware, or no type named | Pictured set. Cover is the catalog photo. Later slides are new scenes of the same product, from `SLIDE_BEAT`. |
| Shoppable hook then use then recap, listicle, objection, how-to, or a material line | Words only. Listicle and objection-handling ids exist, and still generation stays blocked on those ids. A how-to step or a material line is allowed only when that sentence is already a confirmed listing fact. |
| Two products, before/after, a review screenshot, a price or discount, unboxing, an unverified ingredient or cure, an Instagram Feed carousel, or a Shopee listing photo | Do not draft it. Say which row above replaces it, then draft that row. |

A line that tells the viewer they have a medical or appearance problem is the exclude row, not the problem-aware row. Problem-aware copy stays on the product and the situation.

## Write the lines

1. Take the cover from the product title.
2. Take each point from a listing fact `presentFact` would present for that SKU. Keep the builder's order and length.
3. Leave the close as the market shop tag in `ugc-carousel.ts`.
4. Keep the selling line out of the image prompt. The generator burns it on afterward.

Hand the lines back as cover, points, and close. Name the type you picked. When the type is words only, say that stills will not render until the angle is problem-aware.
