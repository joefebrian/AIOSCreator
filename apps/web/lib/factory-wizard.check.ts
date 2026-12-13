import {
  alignWizardClip,
  applyPersonaSuggestions,
  creatorJobView,
  formatReferenceEvidence,
  compileDialog,
  formatScriptBeats,
  isCreatorStillUrl,
  parseScriptBeats,
  personaUserPrompt,
  reuseActiveCreatorJob,
  sameScriptModel,
  scriptWriterRequest,
  seedanceDurationRequest,
  creatorStillPrompt,
  descriptionFromFacts,
  dreaminaRoles,
  seedanceEditFields,
  acceptReferenceBrief,
  duplicateEditPrompt,
  duplicateLockText,
  editPrompt,
  blueprintLockText,
  blueprintScriptIssues,
  buildBlueprint,
  cleanMarketPack,
  clipJobCount,
  staleModelError,
  countryBranch,
  countryPackIssues,
  markProductTouch,
  scriptChangeRequired,
  sourceEditLimit,
  dialogIssues,
  dialogUserPrompt,
  inferSpeechMode,
  localeLabel,
  resolveHookApproach,
  scriptProvenance,
  draftDuration,
  emptyWizardDraft,
  generationLimit,
  parseDuration,
  productActionPlan,
  SEEDED_TEMPLATE_CLIPS,
  seedancePrompt,
  spokenScript,
  templateIdFromChoice,
  UGC_TEMPLATES,
  wizardBlockers,
  wizardCostUsd,
  wizardReviewPatch,
  wordBudget,
} from "./factory-wizard";
import { directTmpfilesUrl } from "./byteplus-dreamina";
import { emptyWriterCompare, measureWriterTiming, WRITER_COMPARE_BRIEFS, writerComparePrompt } from "./factory-writer-compare";

function check(name: string, ok: boolean) {
  if (!ok) {
    console.error("fail", name);
    process.exitCode = 1;
  }
}

const facts = [{ statement: "Two textured sides." }, { statement: "Use after cleansing." }];
check("description joins facts", descriptionFromFacts(facts) === "Two textured sides.\nUse after cleansing.");
check("empty description", descriptionFromFacts([]) === "");
check("10s budget", wordBudget(10) >= 8 && wordBudget(10) <= 24);
const script = "0.0-4.0s Action: Holds the pad toward the camera. Spoken: \"Dua tekstur.\"\n4.0-10.0s Action: Swipes the soft side. Spoken: \"Lepas cuci.\"";
check("script accepts beats", dialogIssues(script, 10).length === 0);
check("caption refused", dialogIssues("Two sides. Shop the listing.", 10).some((row) => /timed/i.test(row)));
check("glowy refused", dialogIssues("0.0-4.0s Action: Holds it. Spoken: \"Look how glowy my skin looks.\"\n4.0-10.0s Action: Swipes. Spoken: \"\"", 10).length > 0);
check("price refused", dialogIssues("0.0-4.0s Action: Holds it. Spoken: \"It is RM 49 today.\"\n4.0-10.0s Action: Swipes. Spoken: \"\"", 10).some((row) => /price/i.test(row)));
check("i refused", dialogIssues("0.0-4.0s Action: Holds it. Spoken: \"I love this pad.\"\n4.0-10.0s Action: Swipes. Spoken: \"\"", 10).some((row) => /starts with I/i.test(row)));
check("over time refused", dialogIssues(`0.0-4.0s Action: Holds it. Spoken: "${"word ".repeat(80)}"\n4.0-10.0s Action: Swipes. Spoken: ""`, 10).some((row) => /about/.test(row)));

const prompt = dialogUserPrompt({
  name: "medicube Zero Pore Pad 2.0 | huge title",
  market: "MY",
  locale: "en-MY",
  hook: "question",
  durationSec: 10,
  action: "Face stays in frame and the adult holds the product.",
  order: "Hold, swipe, show the other side",
  actionPlan: "adapt. Replace the dropper with a pad swipe.",
  style: "storytelling, delivery",
  persona: "Beauty enthusiast. Calm energy.",
  dialect: "Malaysian English",
  referenceEvidence: "Timestamped transcript: not run.",
  facts: [{ id: "f1", statement: "Two textured sides." }],
  referenceLines: ["Look how glowy my skin looks."],
});
check("prompt uses spoken name", prompt.includes("medicube Zero Pore Pad 2.0") && !prompt.includes("huge title"));
check("prompt locks facts", prompt.includes("Two textured sides."));
check("prompt names the hook", /question/i.test(prompt));
check("prompt keeps the reference action", prompt.includes("holds the product"));
check("prompt asks for a video script", prompt.includes("Hold, swipe") && /exactly that length/.test(prompt) && /10 seconds/.test(prompt));
check("secret reveal changes the opening", dialogUserPrompt({ name: "Pad", market: "MY", locale: "ms-MY", hook: "whisper", durationSec: 15, action: "Holds a dropper.", order: "Hold", actionPlan: "adapt", style: "delivery", persona: "", dialect: "", referenceEvidence: "Timestamped transcript: not run.", facts: [{ id: "f", statement: "Two textured sides." }], referenceLines: [] }).includes("Secret reveal"));
const pads = productActionPlan("Lifts the dropper from a serum bottle.", ["Swipe the toner pad after cleansing."]);
check("dropper reference adapts to pads", pads.fit === "adapt" && /holding the pad/i.test(pads.plan));
const request23 = seedanceDurationRequest(23);
check("custom 23s is one seedance request", parseDuration(23) === 23 && generationLimit(23) === "" && "duration" in request23 && request23.duration === 23);
check("45s is not snapped", generationLimit(45).includes("30") && generationLimit(45).includes("45"));
check("15s can generate", generationLimit(15) === "" && generationLimit(20) === "" && generationLimit(30) === "" && parseDuration(0) === null && parseDuration(2.4) === null);
check("new draft defaults to 15", emptyWizardDraft("x").targetDurationSeconds === 15);
check("astra request is medium", scriptWriterRequest("gpt-6-astra").reasoning_effort === "medium" && scriptWriterRequest("gpt-6.1-sol").model === "gpt-6.1-sol");
check("snapshot model still counts as astra", sameScriptModel("gpt-6-astra", "gpt-6-astra-2026-08-01") && !sameScriptModel("gpt-6-astra", "gpt-6-luna"));
check("old 10s draft stays 10", draftDuration({ durationSec: 10 }) === 10);

const still = creatorStillPrompt(
  { presentation: "woman", age: "20s", hair: "long black hair", skin: "light-medium skin", wardrobe: "a white t-shirt" },
  "MY",
);
check("still is malaysian adult", /Malaysian appearance/.test(still) && /No product/.test(still));
check("age 20s says 20-29 years", still.includes("20–29 years") && !/in their 20s/.test(still));
check("still rejects soph hair", (() => {
  try {
    creatorStillPrompt({ presentation: "woman", age: "20s", hair: "blonde braid", skin: "light skin", wardrobe: "a white t-shirt" }, "MY");
    return false;
  } catch {
    return true;
  }
})());

const video = seedancePrompt({ dialog: "Two sides. Shop the listing.", locale: "en-MY", ratio: "9:16", action: "Only hands open the box.", voice: "en-US-AriaNeural" });
check("seedance tags both images", video.includes("@Image1") && video.includes("@Image2") && video.includes("Two sides.") && video.includes("Only hands"));
check("seedance names the voice as a style note", video.includes("Voice style: en-US-AriaNeural") && video.includes("not an Azure voice id") && video.includes("Do not vary the identity"));

const blocked = wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "PROVISIONAL",
  eligibleFactCount: 1,
  dialog: "Two sides. Shop the listing.",
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "16:9",
  ratio: "9:16",
  stillSource: "generated",
  volume: 1,
});
check("provisional listing blocks", blocked.some((row) => /same physical SKU/i.test(row)));
check("ratio mismatch blocks", blocked.some((row) => /ratio/i.test(row)));
check("missing template blocks", wizardBlockers({
  templateId: "",
  templateReady: false,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: "Two sides. Shop the listing.",
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "9:16",
  stillSource: "generated",
  volume: 1,
}).some((row) => /template/i.test(row)));
check("reference waits for a clip", wizardBlockers({
  templateId: "T01",
  templateReady: false,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: script,
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "9:16",
  stillSource: "generated",
  volume: 1,
}).some((row) => /reference clip/i.test(row)));
check("reference frame blocked", wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/ugc-references/clip.mp4",
  listingReview: "REVIEWED",
  eligibleFactCount: 1,
  dialog: script,
  durationSec: 10,
  stillUrl: "/api/media/uploads/person.png",
  stillAspect: "",
  ratio: "9:16",
  stillSource: "upload",
  volume: 1,
}).some((row) => /catalog photo/i.test(row)));
check("ready path is clear", wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: script,
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "9:16",
  stillSource: "generated",
  volume: 1,
  scriptModelReturned: "gpt-6-astra",
}).length === 0);
check("cost is dollars", wizardCostUsd(10, 1) > 0.5 && wizardCostUsd(10, 1) < 1.5);
check("templates are the 33 recipes", UGC_TEMPLATES.length === 33 && UGC_TEMPLATES.every((row) => /^[FST]\d\d$/.test(row.id)));
check("shoe seed is unbox talk", SEEDED_TEMPLATE_CLIPS.find((row) => row.id === "697d53aa")?.templateId === "T01");
const aligned = alignWizardClip({ templateId: "697d53aa" }, [{ id: "697d53aa", templateId: "T01" }]);
check("old clip id becomes its template", aligned.templateId === "T01" && aligned.referenceId === "697d53aa");
const unfiled = alignWizardClip({ referenceId: "abc" }, [{ id: "abc", templateId: "" }]);
check("unfiled clip stays unfiled", unfiled.templateId === "" && unfiled.referenceId === "abc");
check("unfiled choice is empty", templateIdFromChoice("UNFILED") === "");
check("known choice stays", templateIdFromChoice("T01") === "T01");
check("unknown choice drops", templateIdFromChoice("nope") === "");

check("prompt names the target duration", prompt.includes("target_duration_seconds: 10") && prompt.includes("Timestamped transcript: not run."));
check("character photo can be the creator", isCreatorStillUrl("/api/media/characters/face.png"));
check("reference video cannot be the creator", !isCreatorStillUrl("/api/media/ugc-templates/clip.mp4") && !isCreatorStillUrl("/api/media/ugc-references/clip.mp4"));
const beats = parseScriptBeats(script);
check("beats keep the spoken line", beats[0]?.spoken === "Dua tekstur." && spokenScript(script).includes("Dua tekstur."));
check("silent beat stays silent", parseScriptBeats('0.0-4.0s Visual: Holds it. VO: ""\n4.0-10.0s Visual: Swipes. VO: "Lepas cuci."')[0]?.spoken === "");
const leaked = '0.0-4.0s Visual: Holds the pad. Gaze: lens VO: "Dua tekstur." Delivery: calm.\n4.0-10.0s Visual: Turns it. VO: "Sisi lain."';
const leakedBeats = parseScriptBeats(leaked);
check("gaze stops before the spoken line", leakedBeats[0]?.gaze === "lens" && leakedBeats[0]?.spoken === "Dua tekstur." && !leakedBeats[0]?.gaze.includes("VO"));
check("compiled script says each line once", compileDialog(leaked).split("Dua tekstur.").length === 2 && compileDialog(leaked).includes('VO: "Dua tekstur."'));
check("formatted beats still time", dialogIssues(formatScriptBeats(beats), 10).length === 0);
const missingEvidence = formatReferenceEvidence({ filePresent: false, fileError: "Clip missing." });
check("missing reference is honest", missingEvidence.status === "missing" && missingEvidence.text.includes("Timestamped transcript: not run") && missingEvidence.text.includes("Sampled frames: not run") && !missingEvidence.text.includes("glowy"));
const partialEvidence = formatReferenceEvidence({ filePresent: true, durationSec: 20, hasAudio: true, speechError: "No speech service is configured.", visionError: "No vision client is configured.", cuts: [1.2] });
check("failed analysis stays failed", partialEvidence.status === "partial" && partialEvidence.text.includes("No speech service is configured.") && partialEvidence.text.includes("No vision client is configured."));
const personaPrompt = personaUserPrompt({ brief: "A bathroom routine.", evidence: missingEvidence.text, locale: "en-MY", market: "MY", action: "Holds a pad." });
check("persona prompt does not read appearance", personaPrompt.includes("Do not mention or infer skin, gender") && !personaPrompt.includes("light skin") && personaPrompt.includes("en-MY"));
const kept = applyPersonaSuggestions({ personaRole: "Beauty enthusiast", personaEnergy: "", personaEmotion: "", personaDialect: "", personaSetting: "" }, { role: "Doctor", energy: "Calm", emotion: "Curious", dialect: "Malaysian English", setting: "Bathroom" });
check("persona fill keeps existing text", kept.next.personaRole === "Beauty enthusiast" && kept.next.personaEnergy === "Calm" && kept.filled.includes("personaEnergy") && !kept.filled.includes("personaRole"));
const current = emptyWizardDraft("draft");
current.dialog = script;
const reviewed = wizardReviewPatch(current, { personaDialect: "Malaysian English" }, 15);
check("persona change marks review and keeps the script", reviewed.timingStale && reviewed.dialogArchive === script);
check("review blocks generate", wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: script,
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "9:16",
  stillSource: "saved",
  volume: 1,
  timingStale: true,
}).some((row) => /needs review/i.test(row)));
check("running creator job is reused", reuseActiveCreatorJob("running") && reuseActiveCreatorJob("queued") && !reuseActiveCreatorJob("failed"));
check("stale running job reads as timed out", creatorJobView({ status: "running", updatedAt: new Date(Date.now() - 13 * 60 * 1000).toISOString() }) === "timed-out");
check("fresh running job stays generating", creatorJobView({ status: "running", updatedAt: new Date().toISOString() }) === "generating");
let lunaRejected = false;
try { scriptWriterRequest("gpt-6-luna"); } catch { lunaRejected = true; }
check("luna is not a script writer", lunaRejected);
check("compare briefs are paired and unscored", WRITER_COMPARE_BRIEFS.length === 10 && WRITER_COMPARE_BRIEFS.some((row) => row.durationSec === 23) && emptyWriterCompare().length === 20 && emptyWriterCompare().every((row) => row.human === null && row.modelReturned === null));
check("astra and sol share one prompt", writerComparePrompt(WRITER_COMPARE_BRIEFS[0]) === writerComparePrompt(WRITER_COMPARE_BRIEFS[0]) && writerComparePrompt(WRITER_COMPARE_BRIEFS[4]).includes("target_duration_seconds: 23"));
check("timing check measures a short script", measureWriterTiming(script, 10).ok && measureWriterTiming(script, 10).speechSec > 0);
check("legacy draft is named", scriptProvenance({ dialog: script, model: "" }).includes("Legacy") && scriptProvenance({ dialog: script, model: "gpt-6-astra" }) === "Written by gpt-6-astra.");
check("ms-MY is a language label", localeLabel("ms-MY") === "Malay (Malaysia)");
check("talking reference is not a silent default", inferSpeechMode({ filePresent: true, hasAudio: true, segments: [{ text: "Okay, this serum." }], frames: [{ action: "woman speaks to camera" }] }) === "talking");
check("silent file stays silent", inferSpeechMode({ filePresent: true, hasAudio: false, segments: [], frames: [{ action: "hands hold a jar" }] }) === "silent");
check("auto hook explains a visible detail", resolveHookApproach("auto", { speechMode: "talking", action: "holding the pad" }).reason.includes("visible product detail"));
const quiet = "0.0-4.0s Visual: Holds it. VO: \"Dua tekstur.\"\n4.0-10.0s Visual: Swipes. VO: \"\"";
check("talking demo rejects unexplained silence", dialogIssues(quiet, 10, "talking").some((row) => /talking demo/i.test(row)) && dialogIssues(quiet, 10).length === 0);
check("camera change marks review", wizardReviewPatch({ ...emptyWizardDraft("draft"), dialog: script, styleCamera: true }, { styleCamera: false }, 15).timingStale);
check("duplicate edit uses the source video", dreaminaRoles({ mode: "duplicate", replaceProduct: true, replaceCreator: false }).join(",") === "text,reference_video,reference_image");
check("seedance edit follows the reference length", seedanceEditFields("duplicate")?.duration === -1 && seedanceEditFields("duplicate")?.ratio === "adaptive" && seedanceEditFields("new") === null && seedanceEditFields("duplicate", false) === null);
check("face duplicate sends the product photo, not the video", dreaminaRoles({ mode: "duplicate", replaceProduct: true, replaceCreator: false, faceInFrame: true }).join(",") === "text,reference_image" && duplicateEditPrompt({ locale: "en-MY", market: "MY", silent: false, faceInFrame: true, action: "Open · Reveal · CTA" }).includes("only product") && !duplicateEditPrompt({ locale: "en-MY", market: "MY", silent: false, faceInFrame: true, action: "Open · Reveal · CTA" }).includes("Holds a shoe"));
check("tmpfiles page resolves to a direct mp4", directTmpfilesUrl('<a href="https://tmpfiles.org/dl/1792435707.abc/id/clip.mp4">x</a>') === "https://tmpfiles.org/dl/1792435707.abc/id/clip.mp4" && directTmpfilesUrl("<!doctype html><title>504</title>") === "");
check("new video sends the creator and the product as references", dreaminaRoles({ mode: "new", replaceProduct: true, replaceCreator: true }).join(",") === "text,reference_image,reference_image");
check("duplicate does not require a script", !scriptChangeRequired({ mode: "duplicate", replaceDialogue: false }) && wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: "",
  durationSec: 23,
  stillUrl: "",
  stillAspect: "",
  ratio: "9:16",
  stillSource: "",
  volume: 1,
  mode: "duplicate",
  replaceProduct: true,
  sourceSeconds: 15,
  sourceReady: true,
  actionFit: "compatible",
  videoModel: "dreamina-seedance-2-5-260628",
  productLink: "https://example.com/pad",
}).length === 0);
check("dropper to pad cannot stay a duplicate", wizardBlockers({
  templateId: "T09",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: "",
  durationSec: 30,
  stillUrl: "",
  stillAspect: "",
  ratio: "9:16",
  stillSource: "",
  volume: 1,
  mode: "duplicate",
  sourceSeconds: 30,
  sourceReady: true,
  actionFit: "adapt",
  videoModel: "dreamina-seedance-2-5-260628",
}).some((row) => /Adapt UGC/i.test(row)));
check("seedance 2.0 rejects a 30s edit source", sourceEditLimit("dreamina-seedance-2-0-260128", 30).includes("15"));
check("edit prompt keeps source audio", editPrompt({ replaceProduct: true, replaceCreator: false, replaceDialogue: false, audioPolicy: "preserve", captionPolicy: "keep", actionPlan: "Hold the pad.", dialog: "", locale: "ms-MY" }).includes("Keep the source audio") && !editPrompt({ replaceProduct: true, replaceCreator: false, replaceDialogue: false, audioPolicy: "preserve", captionPolicy: "keep", actionPlan: "Hold the pad.", dialog: "", locale: "ms-MY" }).includes("Yasmin"));
const duplicated = duplicateEditPrompt({ locale: "id-ID", market: "ID", silent: false, blueprint: duplicateLockText([{ start: 0, end: 4, action: "Holds the pad.", speech: "Dua tekstur.", productTouch: "keep" }], "ID", "translate"), take: 2, takes: 3 });
check("duplicate keeps the product and translates the same message", duplicated.includes("Do not swap the product") && duplicated.includes("Do not invent a new pitch") && duplicated.includes("Spoken language id-ID") && duplicated.includes("Translate the same message") && duplicated.includes("REPLACE the person") && duplicated.includes("CHANGE the background") && duplicated.includes("Take 2 of 3") && !duplicated.includes("Keep the source audio"));
check("silent duplicate does not add a voice", duplicateEditPrompt({ locale: "ms-MY", market: "MY", silent: true }).includes("Do not add a voice") && !scriptChangeRequired({ mode: "duplicate", replaceDialogue: true }));
check("duplicate brief keeps only links that are in the evidence", acceptReferenceBrief('{"productName":"Pad","productLinks":["https://evil.example/x","https://shop.example/pad"],"message":"Two sides."}', "See https://shop.example/pad").productLinks.join(",") === "https://shop.example/pad" && acceptReferenceBrief("not json", "Spoken https://shop.example/pad now").productLinks[0] === "https://shop.example/pad");
check("duplicate ignores a creator photo from another ratio", !wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 1,
  dialog: "",
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "16:9",
  stillSource: "generated",
  volume: 1,
  mode: "duplicate",
  replaceProduct: false,
  sourceSeconds: 10,
  sourceReady: true,
  actionFit: "compatible",
  videoModel: "dreamina-seedance-2-5-260628",
}).some((row) => /ratio/i.test(row)));
check("old seedance 2.0 failure is not the current model", staleModelError("has not activated the model dreamina-seedance-2-0-260128", "dreamina-seedance-2-5-260628") && !staleModelError("has not activated the model dreamina-seedance-2-5-260628", "dreamina-seedance-2-5-260628"));
check("duplicate does not wait for a product link", !wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 1,
  dialog: "",
  durationSec: 10,
  stillUrl: "",
  stillAspect: "",
  ratio: "9:16",
  stillSource: "",
  volume: 1,
  mode: "duplicate",
  replaceProduct: false,
  replaceDialogue: false,
  scriptModelReturned: "gpt-6-astra",
  timingStale: false,
  sourceSeconds: 10,
  sourceReady: true,
  actionFit: "compatible",
  videoModel: "dreamina-seedance-2-5-260628",
}).some((row) => /product link|read the reference/i.test(row)));
const windows = buildBlueprint({
  durationSec: 10,
  frames: [
    { start: 0, end: 4, action: "Lifts the dropper from a serum bottle." },
    { start: 4, end: 10, action: "Holds the bottle toward the camera." },
  ],
  segments: [{ startSec: 0.2, endSec: 3.5, text: "this serum makes my skin glow" }],
});
const touched = markProductTouch(windows, "adapt");
check("blueprint keeps the measured windows", touched.length === 2 && touched[0].start === 0 && touched[0].end === 4 && touched[0].speech.includes("serum"));
check("only the dropper beat is replaced", touched[0].productTouch === "replace" && touched[1].productTouch === "keep");
const lock = blueprintLockText(touched, "Hold the pad.", "replace");
check("lock text keeps the window and replaces handling", lock.includes("0.0-4.0s REPLACE") && lock.includes("4.0-10.0s KEEP") && lock.includes("Do not speak the source line"));
check("country pack is not volume", clipJobCount(10, 3) === 13 && cleanMarketPack([{ market: "ID" }, { market: "MY" }, { market: "ID" }, { market: "ZZ" }], "MY").map((row) => row.market).join(",") === "ID");
check("silent country does not ask for a voice", countryBranch("TH", "th-TH", "silent").wantsVoice === false && countryBranch("TH", "th-TH", "silent").audioPolicy === "preserve" && countryBranch("ID", "id-ID", "talking").audioPolicy === "translate" && countryBranch("ID", "id-ID", "talking").wantsVoice);
check("new mode cannot fan out countries", countryPackIssues({ mode: "new", rows: [{ market: "ID", ready: true, reason: "" }] }).some((row) => /Duplicate or Adapt/.test(row)));
check("unconfirmed country blocks the pack", countryPackIssues({ mode: "duplicate", rows: [{ market: "TH", ready: false, reason: "TH shop is not confirmed as the same SKU." }] })[0].includes("TH"));
const countryScript = "0.0-4.0s Visual: Holds the pad. VO: \"Dua tekstur.\"\n4.0-10.0s Visual: Shows the other side. VO: \"Lepas cuci.\"";
check("country script can use listing facts", blueprintScriptIssues({ dialog: countryScript, durationSec: 10, beats: touched, facts: ["Two textured sides.", "Use after cleansing."], sourceSpeech: ["this serum makes my skin glow"], speechMode: "talking" }).length === 0);
check("source claim does not travel", blueprintScriptIssues({ dialog: "0.0-4.0s Visual: Holds it. VO: \"this serum makes my skin glow\"\n4.0-10.0s Visual: Shows it. VO: \"Dua tekstur.\"", durationSec: 10, beats: touched, facts: ["Two textured sides."], sourceSpeech: ["this serum makes my skin glow"], speechMode: "talking" }).some((row) => /source line/i.test(row)));
check("silent country script refuses a voice", blueprintScriptIssues({ dialog: countryScript, durationSec: 10, beats: touched, facts: ["Two textured sides."], sourceSpeech: [], speechMode: "silent" }).some((row) => /does not add a voice/i.test(row)));
check("legacy draft cannot generate", wizardBlockers({
  templateId: "F10",
  templateReady: true,
  productImageUrl: "/api/media/products/jar.jpg",
  listingReview: "REVIEWED",
  eligibleFactCount: 2,
  dialog: script,
  durationSec: 10,
  stillUrl: "/api/media/UGC_Factory/person.png",
  stillAspect: "9:16",
  ratio: "9:16",
  stillSource: "saved",
  volume: 1,
  scriptModelReturned: "",
}).some((row) => /legacy or manual/i.test(row)));

if (process.exitCode) console.error("factory wizard checks failed");
else console.log("ok");
