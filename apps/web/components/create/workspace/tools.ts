export const VIDEO_TOOLS = [
  { id: "affiliate", label: "Affiliate video", ready: true },
  { id: "image-to-video", label: "Image to video", ready: true },
  { id: "complete-set", label: "Complete set", ready: true },
  { id: "storyboard-to-video", label: "Storyboard to video", ready: false },
  { id: "edit-video", label: "Edit video", ready: false },
  { id: "clone-video", label: "Replicate TikTok", ready: true },
  { id: "talking-video", label: "Talking video", ready: false },
  { id: "extend-video", label: "Extend video", ready: false },
  { id: "add-subtitles", label: "Add subtitles", ready: false },
] as const;

export const IMAGE_TOOLS = [
  { id: "generate-image", label: "Generate image", ready: true },
  { id: "try-on", label: "Try-on", ready: true },
  { id: "face-swap", label: "Face swap", ready: true },
  { id: "edit-image", label: "Edit still", ready: true },
] as const;

export const WORKSPACE_I2V_ENGINES = [
  "grok-imagine-video",
  "muse-video-2",
  "seedance-2-5",
  "kling-3-0-std",
  "wan-3-0",
  "wan-3-0-std",
] as const;

export { PAID_I2V_ENGINES } from "@/lib/paid-i2v";
