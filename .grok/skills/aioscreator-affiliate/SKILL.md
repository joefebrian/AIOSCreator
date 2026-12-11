---
name: aioscreator-affiliate
description: >
  Bind the Affitor affiliate-skills pack to CreatorOS. Use when affiliate programs,
  commissions, UGC ads, Shopee, Amazon, TikTok Shop, product promotion, landing copy,
  disclosure, or any skill from Affitor/affiliate-skills comes up in AIOSCreator.
  Also use before affiliate-program-search, affiliate-check, tiktok-script-writer,
  viral-post-writer, reddit-post-writer, landing-page-creator, or compliance-checker.
---

# CreatorOS affiliate binding

Each Affitor skill is its own folder under `.grok/skills/`. Shared doctrine is `.grok/skills/affiliate-skills/shared/references/`. When a skill says `shared/references/`, read that folder. License: MIT, Copyright (c) 2026 Affitor, https://github.com/Affitor/affiliate-skills. Use the pack for program research, angles, drafts, and disclosure. This file and `GROK.md` win when a vendored skill conflicts with them.

## Product

CreatorOS promotes catalog SKUs through market listings, then makes the ad in UGC Factory. Networks already in the product are Amazon, Shopee, TikTok Shop, and YouTube Shopping. openaffiliate.dev is optional research. It does not replace `data/db/products.json`, `data/db/affiliate-programs.json`, or a saved tracked link.

## Claims

A spoken line, caption, or ad that states a product result uses only a fact that `presentFact` in `apps/web/lib/fact-evidence.ts` would present for that SKU. Do not mark a fact or a listing verified. A PROVISIONAL listing does not carry product facts into approved copy. Leave price out unless the spoken line is that market's confirmed price. Do not invent a creator's experience, and do not turn a source testimonial into one.

## Ads

`/create/ugc-factory` is the ad path: template reference clip, person still, catalog pack shot, dialog, then Seedance. A vendored script skill may draft a hook. It does not replace the wizard, and it does not start Astra, Qwen, or Seedance.

## Publish

Draft only. Do not post, schedule, deploy a page, submit a program to openaffiliate.dev, or send a pin unless Joe asks in this turn. Pinterest stays on the sandbox board. Official APIs only. Anything a viewer could publish discloses the affiliate relationship. If a community forbids affiliate links, say so and stop. Do not write steps for dodging a ban.

## affiliate-check

Do not install bun, do not run `./setup`, and do not start the localhost daemon. Look up programs with web_fetch on `https://openaffiliate.dev/api/programs`.

## Names

The vendored authoring skill is `affiliate-skill-author`. Leave Grok's `/create-skill` alone.

## Loop

The brain loop in `GROK.md` and CreatorOS PRD v3 is Research, Create, Animate, Publish, Engage, Measure, Monetize, Learn. Affitor S1–S8 is a blog and landing-page flywheel. Use a vendored skill as a draft beside the surface that already exists.

- Programs live at `/commerce/programs`: Amazon Associates tag, Shopee Affiliate ID for Indonesia, Malaysia, Thailand, and Singapore, AliExpress PID, TikTok Shop ID stored only. A SKU's saved tracked link stays on the product. `affiliate-program-search`, `purple-cow-audit`, and `commission-calculator` are outside research. They do not write those IDs.
- What is winning lives at `/intelligence/research` (a clip through yt-dlp and Qwen VL), `/intelligence/trends` (extracts, operator URLs, YouTube mostPopular), and `/intelligence/opportunities` (scored SKUs the operator can pin or exclude). `trending-content-scout`, `content-angle-ranker`, and `content-research-brief` add notes. There is no TikTok Research API.
- The ad is assigned on `/commerce/campaigns` as one of the 50 angles in `apps/web/lib/campaign-angles.ts`. That page does not generate. The clip is made in UGC Factory or Character Affiliate. Creative law is `ugc-system/SYSTEM.md`: one angle, no invented claim, no fake experience. `tiktok-script-writer` may draft a hook only.
- Factory (`/create/ugc-factory`) is faceless, slideshow, or a throwaway adult, from the 33 recipes, and it needs that recipe's reference clip. Character Affiliate (`/create/characters/{id}/workspace?tool=affiliate`) is the named cast. Keep them separate.
- Publish is `/distribute/calendar`, then `/distribute/queue`, through an official API. An affiliate post stores `commercial` and the disclosure line from `AFFILIATE_DISCLOSURE` in `apps/web/lib/affiliate-skill.ts`. Approval, publish, and export refuse a commercial post with an empty disclosure. Pinterest stays on the sandbox board. `social-media-scheduler`, `github-pages-deployer`, and `submit-program` do not send anything.
- A campaign hook experiment uses `draftCampaignHook` in that same file. It fills the note. It does not add the experiment and it does not render.
- Outside program search is `GET /api/commerce/programs/lookup`. It reads openaffiliate.dev and does not write `affiliate-programs.json`.
- Measurement that exists: `/grow/analytics` saves hooks, `/system/usage` is spend. `/grow/revenue` and `/grow/engine` are IA shells with no job behind them. Do not invent GMV, EPC, or a conversion rate. `performance-report` may only quote numbers already stored.

Blog, SEO, HTML landers, bonus stacks, squeeze pages, webinar pages, and email drips are not app surfaces. The PRD long-form is a YouTube companion with a clickable affiliate URL, and that companion is not built.
