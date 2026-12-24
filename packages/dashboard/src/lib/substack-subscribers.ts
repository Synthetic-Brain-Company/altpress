import type { SubstackPerson } from "@altpress/importers";
import { ApiProblem, call } from "./settings-api";

/** The server takes at most this many people in one call (`MAX_IMPORT_PEOPLE`). */
export const PEOPLE_PER_CALL = 100;
/** After this many calls fail one after the other, the import stops. */
export const STOP_AFTER_CALL_FAILURES = 3;

export interface PeopleResult {
  added: number;
  already: number;
  invalid: number;
}

export const peopleApi = {
  send: (people: SubstackPerson[]) =>
    call<{ data: PeopleResult }>(
      "/substack/subscribers",
      { method: "POST", body: JSON.stringify({ people }) },
      "/api/v1/imports",
    ).then((answer) => answer.data),
};

/** The same call for a plain CSV file. The server keeps `csv` as the people's source. */
export const csvPeopleApi = {
  send: (people: SubstackPerson[]) =>
    call<{ data: PeopleResult }>(
      "/subscribers",
      { method: "POST", body: JSON.stringify({ people }) },
      "/api/v1/imports",
    ).then((answer) => answer.data),
};

export interface PeopleOutcome extends PeopleResult {
  /** People in calls that failed. They are not on the list. Run the import again for them. */
  failed: number;
  /** The reason of the last failed call, or null. */
  message: string | null;
  stopped: "none" | "cancelled" | "failures";
}

/**
 * Sends the people in parts of 100. A call that failed on the network is tried once more. A run can
 * be repeated: the server leaves everyone who is on the list as they are, so nobody is added twice.
 */
export async function importPeople(
  people: SubstackPerson[],
  send: (part: SubstackPerson[]) => Promise<PeopleResult>,
  onProgress: (done: number) => void,
  signal?: AbortSignal,
): Promise<PeopleOutcome> {
  const total: PeopleOutcome = {
    added: 0,
    already: 0,
    invalid: 0,
    failed: 0,
    message: null,
    stopped: "none",
  };
  let failuresInARow = 0;
  for (let at = 0; at < people.length; at += PEOPLE_PER_CALL) {
    if (signal?.aborted) return { ...total, stopped: "cancelled" };
    const part = people.slice(at, at + PEOPLE_PER_CALL);
    try {
      let result: PeopleResult;
      try {
        result = await send(part);
      } catch (error) {
        if (!(error instanceof ApiProblem) || error.code !== "network_error") throw error;
        result = await send(part);
      }
      total.added += result.added;
      total.already += result.already;
      total.invalid += result.invalid;
      failuresInARow = 0;
    } catch (error) {
      total.failed += part.length;
      total.message =
        error instanceof ApiProblem ? error.message : "This part could not be sent. Try again.";
      failuresInARow += 1;
    }
    onProgress(Math.min(at + part.length, people.length));
    if (failuresInARow >= STOP_AFTER_CALL_FAILURES) return { ...total, stopped: "failures" };
  }
  return total;
}

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
}

/** One plain sentence about what happened. */
export function peopleSummary(result: PeopleOutcome): string {
  const parts = [`${count(result.added, "person", "people")} added as waiting to confirm`];
  if (result.already > 0)
    parts.push(`${result.already.toLocaleString("en-GB")} already on your list`);
  if (result.invalid > 0) parts.push(`${count(result.invalid, "address", "addresses")} skipped`);
  if (result.failed > 0) parts.push(`${count(result.failed, "person", "people")} not sent`);
  return `${parts.join(", ")}.`;
}
