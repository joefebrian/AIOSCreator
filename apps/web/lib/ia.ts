export const IA: Record<string, { title: string; note: string }> = {
  "/intelligence/research": {
    title: "Research",
    note: "Image/video → prompt (Qwen VL + yt-dlp). Library in Inspector.",
  },
  "/intelligence/trends": {
    title: "Trends",
    note: "Extract mix + operator URLs + YouTube mostPopular. No TikTok Research API.",
  },
  "/intelligence/opportunities": {
    title: "Opportunities",
    note: "Scored SKUs and extract topics. Pin / exclude operator-owned.",
  },
  "/commerce/products": {
    title: "Products",
    note: "Amazon first. Normalize to Product schema. Affiliate URL + disclosure live on the object.",
  },
  "/commerce/programs": {
    title: "Affiliate Programs",
    note: "Provider-agnostic. Amazon → TikTok Shop → Shopee → YouTube Shopping.",
  },
  "/commerce/campaigns": {
    title: "Campaigns",
    note: "Product lists, tags, assignment. Not a generator folder.",
  },
  "/create/studio": {
    title: "AI Studio",
    note: "Product hub. On-model = character + SKU. Faceless = pack/hands UGC. Prompt on card or auto.",
  },
  "/create/ugc-factory": {
    title: "UGC Factory",
    note: "SKU → Write → still → clip.",
  },
  "/create/motion": {
    title: "MotionControl",
    note: "Identity still + drive clip. Kling 2.6 / 3.0 locks the face from the still; video is motion only.",
  },
  "/create/characters": {
    title: "Characters",
    note: "Library of character objects. Image: Generate · Try-on · Face swap · Edit still. Identity = GPT Image 2.5 / Seedream when keyed.",
  },
  "/create/motion-library": {
    title: "Motion Library",
    note: "Reusable motion assets for MotionControl.",
  },
  "/create/assets": {
    title: "Assets",
    note: "Masters + derivatives. Lineage required before publish.",
  },
  "/create/short-drama": {
    title: "ShortDrama",
    note: "Script → numbered plates → 15s episode timeline → extend or stitch. Seedance 2.5 sends existing plates (up to 8) plus extend. Not a nine-image upload.",
  },
  "/distribute/calendar": {
    title: "Calendar",
    note: "Schedule a still or video onto connected logins. Approve before it publishes.",
  },
  "/distribute/queue": {
    title: "Publish",
    note: "Approve, then Direct or Export. Pinterest direct is a still on the board picked for that post.",
  },
  "/distribute/accounts": {
    title: "Accounts",
    note: "App credentials once per platform, then Connect that login. Tokens stay on this PC.",
  },
  "/grow/engagement": {
    title: "Engagement",
    note: "Intent from comments/DMs. No unofficial inbox bots.",
  },
  "/grow/analytics": {
    title: "Analytics",
    note: "Winner hooks from scripts and Research. Pin to send back into the loop. No invented GMV.",
  },
  "/grow/revenue": {
    title: "Revenue",
    note: "Attributed clicks/GMV only. No invented chips.",
  },
  "/grow/engine": {
    title: "Growth Engine",
    note: "Scale Winner: mutate one variable. Autopilot is last.",
  },
  "/system/workflows": {
    title: "Workflows",
    note: "Stable CreatorOS workflow IDs above ComfyUI graphs.",
  },
  "/system/usage": {
    title: "Usage",
    note: "Paid calls this PC actually sent. Spend + cost per result per provider and model. Estimates from published list rates.",
  },
  "/system/models": {
    title: "Models",
    note: "Job → model → provider → top-up. Daily stack only. Keys in Settings. Spend on Usage. One GPU owner.",
  },
  "/system/comfyui": {
    title: "ComfyUI",
    note: "Preferred local runtime. Native install, no Docker. SD 1.5 image workflow wired to Studio Image node.",
  },
  "/system/rights": {
    title: "Identity Rights",
    note: "Permission is a data object. Non-consensual intimate generation unsupported.",
  },
  "/system/settings": {
    title: "Settings",
    note: "LLM keys live here (OpenRouter free, xAI, OpenAI, custom). Local json, gitignored. ComfyUI is separate.",
  },
};
