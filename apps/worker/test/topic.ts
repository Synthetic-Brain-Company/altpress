import { type Actor, saveTopic } from "@altpress/core";
import type { KeyRing } from "@altpress/crypto";
import type { Db } from "@altpress/db";

const OWNER: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };
export const TOPIC_RESEND_ID = "topic_made_up_1";

/** One made-up topic, the way a send needs it. Returns the topic ID. */
export async function addTopic(
  db: Db,
  ring: KeyRing,
  name = "Weekly newsletter",
  resendId = TOPIC_RESEND_ID,
): Promise<string> {
  const topic = await saveTopic(
    db,
    ring,
    OWNER,
    { name, description: "", defaultSubscription: "opt_in" },
    resendId,
  );
  return topic.id;
}
