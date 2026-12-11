import { AFFILIATE_DISCLOSURE, disclosureIssue, draftCampaignHook, withDisclosure } from "./affiliate-skill";

function check(name: string, ok: boolean) {
  if (!ok) {
    console.error("fail", name);
    process.exitCode = 1;
  }
}

check("blank commercial blocks", /disclosure/i.test(disclosureIssue({ commercial: true, disclosure: "  " })));
check("filled commercial passes", disclosureIssue({ commercial: true, disclosure: AFFILIATE_DISCLOSURE }) === "");
check("portrait passes", disclosureIssue({ commercial: false, disclosure: "" }) === "");
check("hook names the sku", draftCampaignHook("Unboxing", "Crybaby").includes("Crybaby") && draftCampaignHook("Unboxing", "Crybaby").includes("Unboxing"));
check("hook stays short", draftCampaignHook("Unboxing", "x".repeat(200)).length <= 160);
check("disclosure survives the cap", withDisclosure("a".repeat(400), "Affiliate link.", 40).endsWith("Affiliate link."));
check("plain caption", withDisclosure("Hello", "", 10) === "Hello");

if (!process.exitCode) console.log("ok");
