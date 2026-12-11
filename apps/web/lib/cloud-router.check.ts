import { cloudKeyGapMessage, isBillingReject } from "./cloud-router";

function check(name: string, ok: boolean) {
  if (!ok) throw new Error(name);
  console.log("ok", name);
}

const credit = "Your team has either used all available credits or reached its monthly spending limit.";
check("credit reply is billing", isBillingReject(credit));
check("new team with no credits is billing", isBillingReject("Your newly created team doesn't have any credits or licenses yet."));
check("401 invalid key is not billing", !isBillingReject("Incorrect API key provided"));

const gap = cloudKeyGapMessage([
  {
    name: "xAI Grok Imagine",
    label: "imagine",
    status: "dead",
    ready: false,
    keyHint: "xai-…",
    lastError: credit,
  },
]);
check("dead key names Settings", Boolean(gap && gap.includes("already in Settings") && gap.includes("imagine") && gap.includes("credits")));
check(
  "live key is not a gap",
  cloudKeyGapMessage([{ name: "xAI Grok Imagine", label: "imagine", status: "live", ready: true, keyHint: "xai-…" }]) === undefined,
);
check(
  "dead key without a reason says Revive",
  Boolean(cloudKeyGapMessage([{ name: "xAI Grok Imagine", label: "imagine", status: "dead", ready: false, keyHint: "xai-…" }])?.includes("Revive")),
);
