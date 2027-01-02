import { describe, expect, it } from "vitest";

// The look guard (D-179). Screens use the shared parts in @altpress/ui and the named values in
// tokens.css. This test reads every screen file and fails, with the file and the line, when a
// screen goes around them. The rules are in docs/UI_RULES.md. The values are in
// docs/design-tokens.json.

// Vite reads the files as text, so no file-system types are needed here. The dashboard has no
// Vite types, so the two calls say so.
// @ts-expect-error import.meta.glob is a Vite feature and has no type in this package
const SCREENS: Record<string, string> = import.meta.glob(
  ["./app.tsx", "./pages/**/*.tsx", "./components/**/*.tsx", "!./**/*.test.tsx"],
  { query: "?raw", import: "default", eager: true },
);

// Vitest turns CSS files into empty text, so the colour names are read from the file itself.
// @ts-expect-error the file-system types are not installed in this package
import { readFileSync } from "node:fs";

/** Comments are taken out, but every line keeps its number. */
function withoutComments(text: string): string {
  const blanked = text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "));
  return blanked.replace(/(?<![:\w"'`])\/\/.*$/gm, "");
}

/** The two named places where a fixed colour is allowed, and why. */
function withoutNamedColours(file: string, text: string): string {
  if (file === "pages/site-design.tsx") {
    // The small pictures of the reader themes. They show what readers see, in light and dark.
    return text.replace(/const READER_LOOK = \{[\s\S]*?\n\} as const;/, (block) =>
      block.replace(/[^\n]/g, " "),
    );
  }
  if (file === "pages/email-preview.tsx") {
    // The email is drawn on white in both themes.
    return text.replace(/^const EMAIL_PAPER = .*$/m, "");
  }
  return text;
}

interface Problem {
  file: string;
  line: number;
  rule: string;
  found: string;
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

function scan(text: string, pattern: RegExp, file: string, rule: string): Problem[] {
  return [...text.matchAll(pattern)].map((match) => ({
    file,
    line: lineOf(text, match.index ?? 0),
    rule,
    found: match[0],
  }));
}

function report(problems: Problem[]): string[] {
  return problems.map((p) => `${p.file}:${p.line}  ${p.rule}  (${p.found.trim()})`);
}

const files = Object.entries(SCREENS).map(([path, raw]) => ({
  file: path.replace(/^\.\//, ""),
  raw,
}));

// The colour names in tokens.css, and the sizes that share a class prefix with colours.
const TOKENS: string = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const COLOURS = new Set([...TOKENS.matchAll(/--color-([\w-]+):/g)].map((match) => match[1]));
const SIZES = new Set([...TOKENS.matchAll(/--text-([a-z][\w-]*?):/g)].map((match) => match[1]));

// Words that sit after bg-, text-, border-, divide- or ring- and are not colours.
const NOT_COLOURS: Record<string, RegExp> = {
  bg: /^(transparent|none|cover|contain|center|fixed|no-repeat|repeat|clip-\w+|origin-\w+)$/,
  text: /^(transparent|current|inherit|center|left|right|start|end|justify|wrap|nowrap|balance|pretty|ellipsis|clip|xs|sm|base|lg|xl)$/,
  border:
    /^(transparent|current|none|solid|dashed|dotted|collapse|separate|spacing|[xytblrse]|[xytblrse]?-?\d+|\d+|\(--[\w-]+\))$/,
  divide: /^(transparent|current|[xy]|[xy]?-?\d+|reverse|solid|dashed|dotted|none)$/,
  ring: /^(transparent|current|inset|\d+|offset-\d+)$/,
};

describe("the look guard", () => {
  it("reads the colour names in tokens.css", () => {
    expect(COLOURS.size).toBeGreaterThan(30);
    expect(SIZES.has("body-sm")).toBe(true);
  });
  it("finds the screen files", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it("uses no typed-in text size", () => {
    const problems = files.flatMap(({ file, raw }) =>
      scan(
        withoutNamedColours(file, withoutComments(raw)),
        /text-\[[\d.]+(px|rem|em)\]/g,
        file,
        "typed-in text size, use a text token",
      ),
    );
    expect(report(problems)).toEqual([]);
  });

  it("uses no typed-in colour", () => {
    const problems = files.flatMap(({ file, raw }) => {
      const text = withoutNamedColours(file, withoutComments(raw));
      return [
        ...scan(text, /#[0-9a-fA-F]{3,8}\b/g, file, "hex colour, use a colour token"),
        ...scan(
          text,
          /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|divide|ring)-(?:white|black)(?![\w-])/g,
          file,
          "white or black, use a colour token",
        ),
      ];
    });
    expect(report(problems)).toEqual([]);
  });

  it("keeps no local style constants for a button, field, card, heading or area", () => {
    const problems = files.flatMap(({ file, raw }) =>
      scan(
        withoutComments(raw),
        /^const [A-Z0-9_]*(?:BUTTON|FIELD|CARD|HEADING|TEXTAREA|AREA|SELECT)\s*=/gm,
        file,
        "local style constant, use the part from @altpress/ui",
      ),
    );
    expect(report(problems)).toEqual([]);
  });

  it("uses the window height only in the frame, the sign-in and the setup wizard", () => {
    const allowed = new Set(["app.tsx", "pages/sign-in.tsx", "pages/setup-wizard.tsx"]);
    const problems = files
      .filter(({ file }) => !allowed.has(file))
      .flatMap(({ file, raw }) =>
        scan(
          withoutComments(raw),
          /(?<![\w-])(?:[a-z-]+:)*(?:min-h|max-h|h)-(?:screen|dvh|svh|lvh)(?![\w-])|\b100[dsl]?vh\b/g,
          file,
          "window height, use the height of the page area",
        ),
      );
    expect(report(problems)).toEqual([]);
  });

  it("uses only colour classes that tokens.css defines", () => {
    const problems = files.flatMap(({ file, raw }) => {
      const text = withoutNamedColours(file, withoutComments(raw));
      const found: Problem[] = [];
      for (const match of text.matchAll(
        /(?<![\w-])(?:[a-z0-9-]+:)*(bg|text|border|divide|ring)-([a-z][\w-]*)(?:\/\d+)?/g,
      )) {
        const [whole, prefix = "", rawName = ""] = match;
        // border-l-agent-solid is a colour on one side.
        const name = prefix === "border" ? rawName.replace(/^[xytblrse]-(?=[a-z])/, "") : rawName;
        if (COLOURS.has(name)) continue;
        if (prefix === "text" && SIZES.has(name)) continue;
        if (NOT_COLOURS[prefix]?.test(name)) continue;
        // A side or a width, such as border-b-2 or ring-offset-2, is not a colour.
        if (/^[xytblrse]-\d+$/.test(name) || /^(offset|inset)-/.test(name)) continue;
        // A word inside a sentence, such as "text-only", is not a class.
        found.push({
          file,
          line: lineOf(text, match.index ?? 0),
          rule: "colour class that tokens.css does not define",
          found: whole,
        });
      }
      return found;
    });
    expect(report(problems)).toEqual([]);
  });

  it("wraps every routed page in Page", () => {
    const app = files.find(({ file }) => file === "app.tsx")?.raw ?? "";
    // Routes that hand the whole screen to the component, and why.
    const ownLayout = new Set([
      "PostEditor", // the editor sets its own columns and scrolls its own text
    ]);
    // Routes that sit straight in the frame: page("/x", Name) and createRoute with the frame as parent.
    const inFrame = new Set<string>();
    for (const match of app.matchAll(/page\("[^"]*",\s*(\w+)\)/g)) inFrame.add(match[1] ?? "");
    for (const match of app.matchAll(
      /createRoute\(\{[^}]*getParentRoute: \(\) => frameRoute[^}]*component: (\w+)/g,
    )) {
      inFrame.add(match[1] ?? "");
    }
    // A small wrapper such as HomeRoute passes the route data on to one page.
    const routed = new Set<string>();
    for (const name of inFrame) {
      const wrapper = app.match(
        new RegExp(`function ${name}\\(\\)[^{]*\\{[\\s\\S]*?return <(\\w+)\\b`),
      );
      routed.add(wrapper?.[1] ?? name);
    }
    const imports = new Map<string, string>();
    for (const match of app.matchAll(/import \{([^}]+)\} from "\.\/pages\/([\w-]+)"/g)) {
      for (const name of (match[1] ?? "").split(",")) {
        imports.set(name.trim().replace(/^type /, ""), `pages/${match[2]}.tsx`);
      }
    }
    expect(routed.size).toBeGreaterThan(10);
    const problems: string[] = [];
    for (const name of routed) {
      if (ownLayout.has(name)) continue;
      const file = imports.get(name);
      if (!file) continue;
      const source = files.find((item) => item.file === file)?.raw ?? "";
      if (!/<Page[\s>]/.test(source))
        problems.push(`${file}  ${name} is routed but does not render Page`);
    }
    expect(problems).toEqual([]);
  });
});
