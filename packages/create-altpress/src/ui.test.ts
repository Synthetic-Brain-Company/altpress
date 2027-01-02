import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUi, detectStyle, formatSeconds } from "./ui.ts";

// Removes colour codes, so a test reads the words and marks.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
const strip = (text: string) => text.replace(ANSI, "");
/** What stays on the screen: each carriage return wipes the line so far. */
const screen = (text: string) =>
  strip(text)
    .split("\n")
    .map((line) => line.split("\r").pop() ?? "")
    .join("\n");

let clock = 0;
let out = "";
const make = (pretty: boolean, total?: number, unicode = true) =>
  createUi({
    write: (text) => {
      out += text;
    },
    style: { pretty, unicode },
    total,
    now: () => clock,
    tickMs: 100,
  });

beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  out = "";
});
afterEach(() => vi.useRealTimers());

describe("detectStyle", () => {
  it("is pretty in a terminal, and plain when the output goes to a pipe", () => {
    expect(detectStyle({}, true, "linux").pretty).toBe(true);
    expect(detectStyle({}, false, "linux").pretty).toBe(false);
  });

  it("is pretty in Git Bash, where Node does not see a terminal", () => {
    expect(detectStyle({ MSYSTEM: "MINGW64", TERM: "xterm-256color" }, false, "win32")).toEqual({
      pretty: true,
      unicode: true,
    });
  });

  it("is plain with NO_COLOR, a dumb terminal, or CI", () => {
    expect(detectStyle({ NO_COLOR: "1" }, true, "linux").pretty).toBe(false);
    expect(detectStyle({ TERM: "dumb" }, true, "linux").pretty).toBe(false);
    expect(detectStyle({ CI: "true" }, true, "linux").pretty).toBe(false);
  });

  it("FORCE_COLOR turns it on, even in CI, but FORCE_COLOR=0 does not", () => {
    expect(detectStyle({ FORCE_COLOR: "1", CI: "true" }, false, "linux").pretty).toBe(true);
    expect(detectStyle({ FORCE_COLOR: "0" }, false, "linux").pretty).toBe(false);
  });

  it("uses plain letters for the marks on an old Windows console", () => {
    expect(detectStyle({}, true, "win32").unicode).toBe(false);
    expect(detectStyle({ WT_SESSION: "x" }, true, "win32").unicode).toBe(true);
  });
});

describe("plain output", () => {
  it("prints every line exactly as it was written", () => {
    const ui = make(false, 12);
    ui.banner();
    ui.log("Installing the app (this takes a minute)...");
    ui.log("Your site is ready.");
    ui.log("Dashboard: https://a.example/admin/");
    expect(out).toBe(
      "AltPress setup. Your words. Your audience. On your own press.\n\n" +
        "Installing the app (this takes a minute)...\n" +
        "Your site is ready.\n" +
        "Dashboard: https://a.example/admin/\n",
    );
    expect(out).not.toContain("\x1b");
  });

  it("asks the questions with the same words as before", () => {
    const ui = make(false);
    expect(ui.prompt("Name of your publication")).toBe("Name of your publication: ");
    expect(ui.prompt("Number", "[5]")).toBe("Number [5]: ");
    expect(ui.choice(3, "Western Europe")).toBe("  3. Western Europe");
  });

  it("shows an error as a plain line", () => {
    expect(make(false).failed("It broke.")).toBe("\nIt broke.");
  });
});

describe("a step in a pretty terminal", () => {
  it("shows a spinner with the step number, then a check mark when the next step starts", () => {
    const ui = make(true, 12);
    ui.log("Creating the database...");
    expect(screen(out)).toContain("⠋ [1/12] Creating the database");
    vi.advanceTimersByTime(250);
    expect(screen(out)).toContain("⠹ [1/12] Creating the database");
    ui.log("Creating the KV namespace...");
    expect(screen(out)).toContain("✔ [1/12] Creating the database");
    expect(screen(out)).toContain("[2/12] Creating the KV namespace");
  });

  it("shows how long a slow step took", () => {
    const ui = make(true, 12);
    ui.log("Deploying the site...");
    clock = 75_000;
    ui.end();
    expect(screen(out)).toContain("✔ [1/12] Deploying the site 1m 15s");
  });

  it("shows no time for a quick step", () => {
    const ui = make(true, 12);
    ui.log("Creating the database...");
    clock = 900;
    ui.end();
    expect(screen(out)).toContain("✔ [1/12] Creating the database\n");
  });

  it("puts a cross on the step that failed, and gives the error text", () => {
    const ui = make(true, 12);
    ui.log("Running the database migrations...");
    const text = ui.failed("The database migrations did not work.");
    expect(screen(out)).toContain("✖ [1/12] Running the database migrations");
    expect(screen(out)).not.toContain("✔");
    expect(strip(text)).toContain("✖ The database migrations did not work.");
  });

  it("puts a warning mark on a step that has a note, and keeps the note", () => {
    const ui = make(true, 12);
    ui.log("Setting up the sample posts...");
    ui.log("Note: the sample posts could not be set up. Your site works.");
    expect(screen(out)).toContain("! [1/12] Setting up the sample posts");
    expect(screen(out)).toContain("Note: the sample posts could not be set up");
  });

  it("counts a second deploy as the same step", () => {
    const ui = make(true, 12);
    ui.log("Deploying the site...");
    ui.log("Deploying again with your site address...");
    ui.log("Creating the owner account...");
    const text = screen(out);
    expect(text).toContain("✔ [1/12] Deploying the site");
    expect(text).toContain("[1/12] Deploying again with your site address");
    expect(text).toContain("[2/12] Creating the owner account");
  });

  it("does not draw a spinner over the browser sign-in", () => {
    const ui = make(true, 12);
    ui.log("Signing in to Cloudflare...");
    vi.advanceTimersByTime(1000);
    expect(out).not.toContain("\r");
    expect(screen(out)).toContain("◆ [1/12] Signing in to Cloudflare");
    ui.log("Checking that the names are free...");
    expect(screen(out)).toContain("[2/12] Checking that the names are free");
  });

  it("has no counter when the total is not known (the update command)", () => {
    const ui = make(true);
    ui.log("Downloading AltPress 1.1.0...");
    ui.end();
    expect(screen(out)).toContain("✔ Downloading AltPress 1.1.0");
    expect(screen(out)).not.toContain("[");
  });

  it("hides the cursor while it spins and shows it again", () => {
    const ui = make(true, 12);
    ui.log("Creating the database...");
    expect(out).toContain("\x1b[?25l");
    ui.end();
    expect(out.endsWith("\n")).toBe(true);
    expect(out).toContain("\x1b[?25h");
  });

  it("stops drawing when it is disposed", () => {
    const ui = make(true, 12);
    ui.log("Creating the database...");
    ui.dispose();
    const before = out;
    vi.advanceTimersByTime(1000);
    expect(out).toBe(before);
    expect(out).toContain("\x1b[?25h");
  });

  it("uses plain letters when the terminal cannot show the marks", () => {
    const ui = make(true, 12, false);
    ui.log("Creating the database...");
    ui.end();
    expect(screen(out)).toContain("+ [1/12] Creating the database");
    expect(out).not.toMatch(/[✔✖◆⠋]/);
  });
});

describe("the last screen in a pretty terminal", () => {
  it("shows the dashboard address, the sign-in link and how long it took", () => {
    const ui = make(true, 12);
    ui.log("Creating the owner account...");
    clock = 102_000;
    ui.log("");
    ui.log("Your site is ready.");
    ui.log("Dashboard: https://a.example/admin/");
    ui.log("Your first sign-in link works once and lasts 15 minutes:");
    ui.log("https://a.example/auth/magic-link/verify?token=abc");
    ui.log("");
    ui.log("Next: open the link, then connect Resend.");
    const text = screen(out);
    expect(text).toContain("✔ [1/12] Creating the owner account");
    expect(text).toContain("✔ Your site is ready.  1m 42s");
    expect(text).toContain("Dashboard  https://a.example/admin/");
    expect(text).toContain("Sign-in link  (works once, lasts 15 minutes)");
    expect(text).toContain("  https://a.example/auth/magic-link/verify?token=abc\n");
    expect(text).toContain("Next: open the link, then connect Resend.");
  });

  it("keeps the link whole, with no colour code inside it", () => {
    const ui = make(true, 12);
    ui.log("https://a.example/auth/magic-link/verify?token=abc");
    const link = "https://a.example/auth/magic-link/verify?token=abc";
    expect(out).toContain(link);
  });

  it("numbers the steps of a dry run", () => {
    const ui = make(true, 12);
    ui.log("Dry run. Nothing will be created or changed. These are the steps:");
    ui.log("1. Install the app on this computer.");
    expect(screen(out)).toContain("1. Install the app on this computer.");
    expect(screen(out)).not.toContain("[");
  });
});

describe("the update notes in a pretty terminal", () => {
  it("shows a heading for each version and a dot in front of each change", () => {
    const ui = make(true);
    ui.log("Your site is on AltPress 0.2.3. The newest is 0.2.5.");
    ui.log("");
    ui.log("What is new in 0.2.4:");
    ui.log("- Show setup steps with check marks");
    ui.log("Full notes: https://github.com/a/b/releases");
    const text = screen(out);
    expect(text).toContain("Your site is on AltPress 0.2.3. The newest is 0.2.5.");
    expect(text).toContain("What is new in 0.2.4");
    expect(text).not.toContain("What is new in 0.2.4:");
    expect(text).toContain("    • Show setup steps with check marks");
    expect(text).toContain("Full notes  https://github.com/a/b/releases");
    expect(out).toContain("https://github.com/a/b/releases");
  });

  it("uses a plain dash on a console that cannot show the dot", () => {
    const ui = make(true, undefined, false);
    ui.log("- Show setup steps");
    expect(screen(out)).toContain("    - Show setup steps");
  });

  it("prints the same lines in a plain terminal", () => {
    const ui = make(false);
    ui.log("What is new in 0.2.4:");
    ui.log("- Show setup steps");
    expect(out).toBe("What is new in 0.2.4:\n- Show setup steps\n");
  });
});

describe("questions in a pretty terminal", () => {
  it("shows a mark, the question, and the hint after it", () => {
    const ui = make(true);
    expect(strip(ui.prompt("Number", "[5]"))).toBe("  ? Number [5] › ");
    expect(strip(ui.choice(2, "Eastern North America"))).toBe("    2. Eastern North America");
  });
});

describe("formatSeconds", () => {
  it("shows seconds, then minutes", () => {
    expect(formatSeconds(4_000)).toBe("4s");
    expect(formatSeconds(59_400)).toBe("59s");
    expect(formatSeconds(61_000)).toBe("1m 01s");
    expect(formatSeconds(125_000)).toBe("2m 05s");
  });
});
