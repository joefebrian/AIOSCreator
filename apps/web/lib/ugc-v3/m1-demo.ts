import { runRecreate } from "./recreate-run";

const which = process.argv[2];
const input = which === "hands"
  ? { clipId: "download", skillId: "hands-demo", productId: "eefa1394-fecc-4d47-af1c-2db6e55269ce", characterId: "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1", market: "ID" }
  : { clipId: "sampling-ugc-1", skillId: "talking-review", productId: "eefa1394-fecc-4d47-af1c-2db6e55269ce", characterId: "120ad4e4-cbcd-42b6-84ad-7de087b2b0d1", market: "ID" };

runRecreate(input).then((job) => {
  console.log(JSON.stringify({ id: job.id, status: job.status, spent: job.spent, finalUrl: job.finalUrl, takes: job.takes, error: job.error }, null, 2));
}).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
