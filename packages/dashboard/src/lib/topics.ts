import { call } from "./settings-api";

/** A kind of email readers can choose to get. The Resend topic ID never reaches the browser. */
export interface Topic {
  id: string;
  name: string;
  description: string;
  defaultSubscription: "opt_in" | "opt_out";
  createdAt: string;
}

export interface NewTopic {
  name: string;
  description: string;
  defaultSubscription: "opt_in" | "opt_out";
}

export const topicsApi = {
  list: async () => (await call<{ data: Topic[] }>("", {}, "/api/v1/topics")).data,
  create: (input: NewTopic) =>
    call<Topic>("", { method: "POST", body: JSON.stringify(input) }, "/api/v1/topics"),
};

/** What the panel that emails a post shows about topics. */
export type TopicState =
  | { kind: "none" }
  | { kind: "one"; topic: Topic }
  | { kind: "choose"; topics: Topic[]; picked: string };

/**
 * With no topic the person must add one first. With one topic there is nothing to choose. With
 * several they must choose, and nothing is chosen for them: a wrong topic would email the wrong readers.
 */
export function topicState(topics: Topic[], picked: string): TopicState {
  const [only] = topics;
  if (!only) return { kind: "none" };
  if (topics.length === 1) return { kind: "one", topic: only };
  return { kind: "choose", topics, picked: topics.some((t) => t.id === picked) ? picked : "" };
}

/** The topic ID to send with the email, or null when the person still has to choose. */
export function chosenTopicId(state: TopicState): string | null {
  if (state.kind === "one") return state.topic.id;
  if (state.kind === "choose" && state.picked !== "") return state.picked;
  return null;
}

export function defaultNote(topic: Pick<Topic, "defaultSubscription">): string {
  return topic.defaultSubscription === "opt_in"
    ? "Every reader gets it, until they turn it off."
    : "Only readers who ask for it.";
}
