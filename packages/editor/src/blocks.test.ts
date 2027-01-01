import { describe, expect, it } from "vitest";
import { renderEmail } from "./email";
import { renderHtml } from "./html";
import { renderMarkdown } from "./markdown";
import { excerpt, renderText } from "./text";

// Task lists, tables and callouts (D-160). Each must come out the same way on the web, in email,
// in Markdown and as plain words, and none may let raw HTML through.

const words = (text: string) => ({ type: "text", text });
const para = (text: string) => ({ type: "paragraph", content: [words(text)] });
const item = (text: string, checked: boolean) => ({
  type: "taskItem",
  attrs: { checked },
  content: [para(text)],
});
const taskList = {
  type: "taskList",
  content: [item("Write the post", true), item("Send the letter", false)],
};
const cell = (type: "tableHeader" | "tableCell", text: string, attrs: object = {}) => ({
  type,
  attrs,
  content: [para(text)],
});
const table = {
  type: "table",
  content: [
    { type: "tableRow", content: [cell("tableHeader", "Plan"), cell("tableHeader", "Price")] },
    { type: "tableRow", content: [cell("tableCell", "Free"), cell("tableCell", "0")] },
    { type: "tableRow", content: [cell("tableCell", "Paid"), cell("tableCell", "5")] },
  ],
};
const callout = (tone: unknown) => ({
  type: "callout",
  attrs: { tone },
  content: [para("Back up before you import.")],
});
const doc = (...content: object[]) => ({ type: "doc", content });

describe("task lists", () => {
  it("come out as a list with a word and a sign for each state", () => {
    const html = renderHtml(doc(taskList));
    expect(html).toBe(
      '<ul data-task-list><li data-checked="true"><p><span role="img" aria-label="Done">☑</span> Write the post</p></li>' +
        '<li data-checked="false"><p><span role="img" aria-label="Not done">☐</span> Send the letter</p></li></ul>',
    );
  });

  it("read a checked value that is not a true boolean as not done", () => {
    const odd = { type: "taskList", content: [item("A", "yes" as unknown as boolean)] };
    expect(renderHtml(doc(odd))).toContain('data-checked="false"');
  });

  it("become Markdown task items, and plain lines", () => {
    expect(renderMarkdown(doc(taskList))).toBe("- [x] Write the post\n- [ ] Send the letter");
    expect(renderText(doc(taskList))).toBe("Write the post\nSend the letter");
  });
});

describe("tables", () => {
  it("come out as a table inside a box that can scroll sideways", () => {
    const html = renderHtml(doc(table));
    expect(html.startsWith("<div data-table><table><tbody>")).toBe(true);
    expect(html).toContain(
      '<tr><th scope="col"><p>Plan</p></th><th scope="col"><p>Price</p></th></tr>',
    );
    expect(html).toContain("<tr><td><p>Free</p></td><td><p>0</p></td></tr>");
    expect(html.endsWith("</tbody></table></div>")).toBe(true);
  });

  it("keep a cell that spans columns or rows, and drop a span that is not a small number", () => {
    const spanned = {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            cell("tableCell", "A", { colspan: 2, rowspan: 3 }),
            cell("tableCell", "B", { colspan: '2" onclick="x', rowspan: 9999 }),
          ],
        },
      ],
    };
    const html = renderHtml(doc(spanned));
    expect(html).toContain('<td colspan="2" rowspan="3"><p>A</p></td>');
    expect(html).toContain("<td><p>B</p></td>");
    expect(html).not.toContain("onclick");
  });

  it("become a Markdown table, with the first row as the header and the bars kept safe", () => {
    expect(renderMarkdown(doc(table))).toBe(
      "| Plan | Price |\n| --- | --- |\n| Free | 0 |\n| Paid | 5 |",
    );
    const bar = {
      type: "table",
      content: [{ type: "tableRow", content: [cell("tableCell", "a | b")] }],
    };
    expect(renderMarkdown(doc(bar))).toContain("a \\| b");
  });

  it("give their words as plain lines", () => {
    expect(renderText(doc(table))).toBe("Plan\nPrice\nFree\n0\nPaid\n5");
  });
});

describe("callouts", () => {
  it("come out as a note with the tone as data, and an unknown tone is a note", () => {
    // The word is in the HTML, so the tone never rests on colour alone, also where styles are dropped.
    expect(renderHtml(doc(callout("tip")))).toBe(
      '<aside role="note" data-callout="tip"><p><strong>Tip</strong></p><p>Back up before you import.</p></aside>',
    );
    expect(renderHtml(doc(callout("warning")))).toContain('data-callout="warning"');
    expect(renderHtml(doc(callout('x" onclick="y')))).toBe(
      '<aside role="note" data-callout="note"><p><strong>Note</strong></p><p>Back up before you import.</p></aside>',
    );
  });

  it("become a Markdown quote that starts with the tone", () => {
    expect(renderMarkdown(doc(callout("warning")))).toBe(
      "> **Warning**\n>\n> Back up before you import.",
    );
  });

  it("give their words as plain lines", () => {
    expect(renderText(doc(callout("note")))).toBe("Back up before you import.");
    expect(excerpt(doc(callout("note")))).toBe("Back up before you import.");
  });
});

describe("in an email", () => {
  it("all three come through, and the email styles them", () => {
    const mail = renderEmail({
      doc: doc(taskList, table, callout("tip")),
      title: "Letter",
      siteName: "Example Press",
      origin: "https://example.com",
      postUrl: "https://example.com/letter",
    });
    expect(mail.html).toContain("<ul data-task-list>");
    expect(mail.html).toContain("<table>");
    expect(mail.html).toContain('<aside role="note" data-callout="tip">');
    expect(mail.html).toContain("[data-task-list]");
    expect(mail.html).toContain("data-callout");
    expect(mail.text).toContain("Write the post");
  });
});
