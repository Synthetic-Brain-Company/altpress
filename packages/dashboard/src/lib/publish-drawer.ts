import { type IssueItem, issuesApi, readersLabel, type SenderCheck } from "./issues";
import { saveSeoField } from "./post-settings";
import { type PostItem, postsApi } from "./posts";
import { ApiProblem } from "./settings-api";

/** The email fields as the writer sees them in the drawer. */
export interface EmailFields {
  subject: string;
  preview: string;
}

/**
 * What the writer chose. An email goes out only with "now": it needs a live post, and a post that
 * waits for its time is not live yet. The writer emails it from the live post after that.
 */
export type PublishPlan =
  { when: "now"; email: { topicId: string } | null } | { when: "later"; scheduledAt: string };

export interface PublishResult {
  post: PostItem;
  issue: IssueItem | null;
  /** The post is live but its email could not be queued. One plain sentence. */
  emailProblem: string | null;
}

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/**
 * Does what the drawer's main button says, in this order: save the email fields that changed,
 * publish or schedule, then queue the email. If the post cannot be published, nothing else runs.
 * If only the email fails, the post stays live and the problem comes back for the drawer to show.
 */
export async function runPublish(
  postId: string,
  plan: PublishPlan,
  fields: EmailFields,
  saved: EmailFields,
): Promise<PublishResult> {
  if (fields.subject !== saved.subject) await saveSeoField(postId, "emailSubject", fields.subject);
  if (fields.preview !== saved.preview) await saveSeoField(postId, "emailPreview", fields.preview);

  if (plan.when === "later") {
    return {
      post: await postsApi.schedule(postId, plan.scheduledAt),
      issue: null,
      emailProblem: null,
    };
  }
  const post = await postsApi.publish(postId);
  if (plan.email === null) return { post, issue: null, emailProblem: null };
  try {
    const issue = await issuesApi.send(postId, undefined, plan.email.topicId);
    return { post, issue, emailProblem: null };
  } catch (error) {
    return { post, issue: null, emailProblem: problemText(error) };
  }
}

/** The main button names what will happen, and for an email who gets it. */
export function publishButtonLabel(input: {
  when: "now" | "later";
  email: boolean;
  readers: number;
  /** The chosen time as words, or null when it is not valid yet. */
  time: string | null;
}): string {
  if (input.when === "later") return input.time ? `Schedule for ${input.time}` : "Schedule";
  return input.email ? `Publish and send to ${readersLabel(input.readers)}` : "Publish now";
}

export type CheckState = "ok" | "warn" | "block";

export interface PublishCheck {
  id: "title" | "text" | "readers" | "topic" | "subject" | "sender";
  state: CheckState;
  label: string;
}

const DEFAULT_TITLE = "Untitled post";
/** About the most an inbox shows on a phone before it cuts the subject. */
const LONG_SUBJECT = 70;

/**
 * The list the drawer shows above the main button. A "block" stops the button. A "warn" is advice
 * and stops nothing. The email checks appear only when an email will go out.
 */
export function publishChecks(input: {
  title: string;
  hasText: boolean;
  email: boolean;
  subject: string;
  readers: number;
  topicChosen: boolean;
  sender: Pick<SenderCheck, "state" | "message"> | null;
}): PublishCheck[] {
  const checks: PublishCheck[] = [];
  const title = input.title.trim();
  checks.push(
    title === "" || title === DEFAULT_TITLE
      ? { id: "title", state: "warn", label: "The post still has no title of its own." }
      : { id: "title", state: "ok", label: "The post has a title." },
  );
  checks.push(
    input.hasText
      ? { id: "text", state: "ok", label: "The post has text." }
      : { id: "text", state: "block", label: "The post has no text yet. Write something first." },
  );
  if (!input.email) return checks;

  checks.push(
    input.readers > 0
      ? { id: "readers", state: "ok", label: `${readersLabel(input.readers)} will get the email.` }
      : {
          id: "readers",
          state: "block",
          label: "No reader has confirmed yet, so there is nobody to email.",
        },
  );
  checks.push(
    input.topicChosen
      ? { id: "topic", state: "ok", label: "A topic is chosen." }
      : { id: "topic", state: "block", label: "Choose which topic gets this email." },
  );
  const subject = input.subject.trim();
  if (subject === "") {
    checks.push({
      id: "subject",
      state: "ok",
      label: "The email subject will be the title of the post.",
    });
  } else {
    checks.push(
      subject.length > LONG_SUBJECT
        ? {
            id: "subject",
            state: "warn",
            label: `The subject is ${subject.length} characters. Phones may cut it.`,
          }
        : { id: "subject", state: "ok", label: "The subject fits on a phone." },
    );
  }
  if (input.sender) {
    checks.push({
      id: "sender",
      state: input.sender.state === "ok" ? "ok" : "warn",
      label: input.sender.message,
    });
  }
  return checks;
}

/** A post can go out when no check blocks it. */
export function canPublish(checks: PublishCheck[]): boolean {
  return checks.every((check) => check.state !== "block");
}
