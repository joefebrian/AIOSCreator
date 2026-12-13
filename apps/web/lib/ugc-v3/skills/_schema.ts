export type Skill = {
  id: string;
  version: number;
  name: string;
  legacyTypeIds: string[];
  faceVisible: "yes" | "no" | "mixed";
  requiredAssets: Array<"creator" | "product_front" | "product_back" | "product_in_hand_scale" | "packaging" | "packaging_open" | "texture" | "voice_master">;
  shotGrammar: Array<{
    role: "hook" | "problem" | "discovery" | "demo" | "detail" | "proof" | "reaction" | "cta" | "broll";
    shotType: "selfie_talking" | "handheld_rear" | "propped_static" | "pov_hands" | "mirror" | "macro_detail";
    action: string;
    durationSec: [number, number];
    keyframe: "plate" | "first_last" | "none";
    speech: "creator" | "voiceover" | "silent";
    optional?: boolean;
  }>;
  promptBlocks: { device: string; setting: string; performance: string; style: string; negatives: string[] };
  script: { hookMechanisms: string[]; register: string[]; wordsPerSec: [number, number]; rules: string[] };
  edit: { jumpCutPauseMs: number; punchIn: boolean; captions: "word" | "phrase" | "none"; textHook: boolean; music: "none" | "low" };
  qc: { faceSim: boolean; productSim: boolean; ocrLabel: boolean; lipSync: boolean; objectPermanence: boolean };
  knownFailures: Array<{ symptom: string; fix: string }>;
};
