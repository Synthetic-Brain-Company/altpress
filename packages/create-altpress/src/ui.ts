// Colour, a spinner and check marks for the setup command. It uses no package: this command must
// have none (D-152). The core code only calls `log(line)`. This file turns those lines into steps.
// In a plain terminal (no colour, a pipe, CI) the lines come out exactly as they were written.

export interface Style {
  /** Colour, a spinner and check marks. Off means plain lines. */
  pretty: boolean;
  /** Check marks and spinner dots. Off means plain letters, for old Windows consoles. */
  unicode: boolean;
}

/** Decides from the environment how the output looks. */
export function detectStyle(
  env: Record<string, string | undefined>,
  isTTY: boolean,
  platform: string,
): Style {
  const forced = Boolean(env.FORCE_COLOR) && env.FORCE_COLOR !== "0" && env.FORCE_COLOR !== "false";
  const off = Boolean(env.NO_COLOR) || env.TERM === "dumb" || (Boolean(env.CI) && !forced);
  // Git Bash (mintty) sets MSYSTEM. It shows colour, but Node does not see a terminal there.
  const pretty = !off && (forced || isTTY || Boolean(env.MSYSTEM));
  const unicode =
    platform !== "win32" ||
    Boolean(env.MSYSTEM) ||
    Boolean(env.WT_SESSION) ||
    env.TERM_PROGRAM === "vscode";
  return { pretty, unicode };
}

const UNICODE = { ok: "✔", fail: "✖", warn: "!", wait: "◆", logo: "▲", arrow: "›", dot: "•" };
const ASCII = { ok: "+", fail: "x", warn: "!", wait: "*", logo: "^", arrow: ">", dot: "-" };
const FRAMES_UNICODE = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const FRAMES_ASCII = ["-", "\\", "|", "/"];

const CLEAR_LINE = "\r\x1b[2K";
const HIDE_CURSOR = "\x1b[?25l";
const SHOW_CURSOR = "\x1b[?25h";

/** A line that says "this step is starting". The last three characters are dots. */
const STEP_LINE = /^[^\n]+\.\.\.$/;
/** Steps where another program may write to the screen (the browser sign-in). No spinner there. */
const QUIET_STEP = /^Signing in/;
const URL_LINE = /^https?:\/\/\S+$/;

export function formatSeconds(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

export interface UiOptions {
  write: (text: string) => void;
  style: Style;
  /** How many steps the run has, for the "3/12" counter. Leave out for no counter. */
  total?: number;
  now?: () => number;
  /** Time between two spinner frames. */
  tickMs?: number;
}

export interface Ui {
  banner(): void;
  /** The text of one question. Plain: "Label hint: ". */
  prompt(label: string, hint?: string): string;
  /** A numbered choice in a list. */
  choice(number: number, label: string): string;
  /** The `log` function for the setup and update code. */
  log(line: string): void;
  /** Marks the step that is running as failed, and returns the text to show for the error. */
  failed(message: string): string;
  /** Marks the step that is running as done. */
  end(): void;
  /** Stops the spinner and shows the cursor again. Safe to call twice. */
  dispose(): void;
}

export function createUi(options: UiOptions): Ui {
  const { write, style, total } = options;
  const now = options.now ?? Date.now;
  const tickMs = options.tickMs ?? 80;
  const pretty = style.pretty;
  const sym = style.unicode ? UNICODE : ASCII;
  const frames = style.unicode ? FRAMES_UNICODE : FRAMES_ASCII;

  const paint = (open: string, close: string) => (text: string) =>
    pretty ? `\x1b[${open}m${text}\x1b[${close}m` : text;
  const bold = paint("1", "22");
  const dim = paint("2", "22");
  const red = paint("31", "39");
  const green = paint("32", "39");
  const yellow = paint("33", "39");
  const cyan = paint("36", "39");
  const indigo = paint("38;5;99", "39");
  const underline = paint("4", "24");

  let count = 0;
  let firstStepAt: number | undefined;
  let hidden = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let frame = 0;
  let current: { text: string; number: number; started: number; quiet: boolean } | undefined;

  const counter = (number: number) => (total ? `${dim(`[${number}/${total}]`)} ` : "");
  const elapsed = (started: number) => {
    const ms = now() - started;
    return ms >= 2000 ? dim(` ${formatSeconds(ms)}`) : "";
  };

  function drawSpinner() {
    if (!current) return;
    const mark = cyan(frames[frame++ % frames.length] ?? "");
    write(
      `${CLEAR_LINE}  ${mark} ${counter(current.number)}${current.text}${elapsed(current.started)}`,
    );
  }

  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = undefined;
    if (hidden) {
      write(SHOW_CURSOR);
      hidden = false;
    }
  }

  function finish(kind: "ok" | "fail" | "warn") {
    if (!current) return;
    const step = current;
    current = undefined;
    stopTimer();
    // A quiet step printed its own line when it began, and its screen may hold other output.
    if (step.quiet) return;
    const mark = { ok: green(sym.ok), fail: red(sym.fail), warn: yellow(sym.warn) }[kind];
    write(`${CLEAR_LINE}  ${mark} ${counter(step.number)}${step.text}${elapsed(step.started)}\n`);
  }

  function begin(line: string) {
    finish("ok");
    const text = line.slice(0, -3);
    // "Deploying again" is the same step as "Deploying the site".
    if (!/^Deploying again/.test(text)) count++;
    firstStepAt ??= now();
    const quiet = QUIET_STEP.test(text);
    current = { text, number: count, started: now(), quiet };
    if (quiet) {
      write(`  ${cyan(sym.wait)} ${counter(count)}${text}\n`);
      return;
    }
    write(HIDE_CURSOR);
    hidden = true;
    frame = 0;
    drawSpinner();
    timer = setInterval(drawSpinner, tickMs);
    timer.unref?.();
  }

  function plainLine(line: string) {
    write(`${line}\n`);
  }

  function prettyLine(line: string) {
    if (STEP_LINE.test(line)) return begin(line);
    if (/^(Warning|Note):/.test(line)) {
      finish("warn");
      return write(`    ${yellow(line)}\n`);
    }
    finish("ok");
    const dashboard = /^Dashboard: (\S+)$/.exec(line);
    const numbered = /^(\d+)\. (.*)$/.exec(line);
    const next = /^Next:(.*)$/.exec(line);
    const news = /^What is new in (\S+):$/.exec(line);
    const change = /^- (.*)$/.exec(line);
    const fullNotes = /^Full notes: (\S+)$/.exec(line);
    if (line === "Your site is ready." || /^Your site is now on AltPress /.test(line)) {
      const time = firstStepAt === undefined ? "" : dim(`  ${formatSeconds(now() - firstStepAt)}`);
      write(`  ${green(sym.ok)} ${bold(line)}${time}\n`);
    } else if (/^Your site is on AltPress /.test(line)) {
      write(`  ${bold(line)}\n`);
    } else if (news) {
      write(`  ${indigo(bold(`${sym.logo} What is new in ${news[1]}`))}\n`);
    } else if (change) {
      write(`    ${cyan(sym.dot)} ${change[1]}\n`);
    } else if (fullNotes) {
      write(`  ${bold("Full notes")}  ${cyan(underline(fullNotes[1] ?? ""))}\n`);
    } else if (dashboard) {
      write(`\n  ${bold("Dashboard")}  ${cyan(underline(dashboard[1] ?? ""))}\n`);
    } else if (URL_LINE.test(line)) {
      write(`  ${cyan(underline(line))}\n`);
    } else if (/^Your first sign-in link/.test(line)) {
      write(`  ${bold("Sign-in link")}  ${dim("(works once, lasts 15 minutes)")}\n`);
    } else if (next) {
      write(`  ${bold("Next:")}${next[1]}\n`);
    } else if (numbered) {
      write(`  ${cyan(`${numbered[1]}.`)} ${numbered[2]}\n`);
    } else if (/^Dry run\./.test(line)) {
      write(`\n${yellow(bold(line))}\n`);
    } else if (line === "") {
      write("\n");
    } else {
      write(`${line}\n`);
    }
  }

  return {
    banner() {
      if (!pretty)
        return write("AltPress setup. Your words. Your audience. On your own press.\n\n");
      write(
        `\n  ${indigo(bold(`${sym.logo} AltPress setup`))}\n  ${dim("Your words. Your audience. On your own press.")}\n\n`,
      );
    },
    prompt(label, hint) {
      if (!pretty) return `${label}${hint ? ` ${hint}` : ""}: `;
      return `  ${cyan("?")} ${bold(label)}${hint ? ` ${dim(hint)}` : ""} ${cyan(sym.arrow)} `;
    },
    choice(number, label) {
      return pretty ? `    ${cyan(`${number}.`)} ${label}` : `  ${number}. ${label}`;
    },
    log: (line) => (pretty ? prettyLine(line) : plainLine(line)),
    failed(message) {
      finish("fail");
      return pretty ? `\n  ${red(sym.fail)} ${message}\n` : `\n${message}`;
    },
    end: () => finish("ok"),
    dispose() {
      current = undefined;
      stopTimer();
    },
  };
}
