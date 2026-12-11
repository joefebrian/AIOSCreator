import { freezeStillPrompt, motionOnlyPrompt } from "./still-motion-split";
import { studioVideoPrompt } from "./character-prompts";

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  console.log("ok", name);
}

const still = freezeStillPrompt(
  "Burgundy swimsuit, black jacket, warm lamp, right knee on the bed. Camera dollies in. 0-3s she runs.",
);
check("still keeps the frozen frame", /Burgundy swimsuit/.test(still) && /right knee/.test(still));
check("still drops the dolly", !/dollies/i.test(still));
check("still drops the timestamp", !/0-3s/.test(still) && !/\bruns\b/.test(still));

const again = freezeStillPrompt(still);
check("still freeze is stable", again === still);

const motion = motionOnlyPrompt(
  "Long black hair and a burgundy swimsuit. She blinks and the camera pushes in. 2-4s a small weight shift.",
);
check("motion drops the wardrobe line", !/burgundy swimsuit/i.test(motion) && !/long black hair/i.test(motion));
check("motion keeps the blink and the push", /blinks/i.test(motion) && /pushes in/i.test(motion));
check("motion keeps the timed beat", /2-4s/.test(motion));
check("motion strip is stable", motionOnlyPrompt(motion) === motion);

check("empty motion stays empty", motionOnlyPrompt("") === "");
check(
  "a motion prompt that is only wardrobe is kept when asked",
  motionOnlyPrompt("Long black hair and a burgundy swimsuit.", true).includes("burgundy"),
);

const video = studioVideoPrompt({ character: "Kim", product: "linen shirt", scene: "slow push in", durationSec: 6 });
check("studio video does not restate wearing", !/wearing the exact/i.test(video));
check("studio video points at the still", /first frame/i.test(video) && /push in/i.test(video));
check("studio video keeps the product readable", /readable/i.test(video));
const sent = motionOnlyPrompt(video);
check("studio video still has the push after the motion pass", /push in/i.test(sent) && /outfit change/i.test(sent));

const eye = freezeStillPrompt("CAMERA: Front view, Eye-level, Medium shot. Closed mouth.");
check("a static camera line stays on the still", /Eye-level/.test(eye) && /Closed mouth/.test(eye));

const held = freezeStillPrompt("She runs through the alley. Right knee on the bed.");
check("a run leaves the still", !/\bruns\b/.test(held) && /Right knee/.test(held));

console.log("still-motion-split checks passed");
