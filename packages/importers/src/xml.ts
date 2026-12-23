import { decodeEntities } from "./html-doc";

/**
 * A small XML reader for export files. It reads one element at a time out of a big file, so a
 * file of hundreds of megabytes never has to be in memory at once, and it builds a plain tree for
 * one element. It does not load other files, follow links or define its own entities, so a hostile
 * file has nothing to work with. It is not a general XML parser: it reads what an export holds.
 */

export class XmlReadError extends Error {}

export interface XmlElement {
  name: string;
  attrs: Map<string, string>;
  /** The text directly inside the element, with CDATA as it is and entities decoded elsewhere. */
  text: string;
  children: XmlElement[];
}

const MAX_DEPTH = 40;
const MAX_ELEMENTS = 200_000;
const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!(?!\[CDATA\[)[^>]*>|<(\/?)([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+|<)/g;

function readAttributes(source: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of source.matchAll(/([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    const name = match[1] ?? "";
    if (!found.has(name)) found.set(name, decodeEntities(match[2] ?? match[3] ?? ""));
  }
  return found;
}

/** The first element in the text, with everything inside it. Broken or empty text gives null. */
export function parseXml(source: string): XmlElement | null {
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let count = 0;
  for (const match of source.matchAll(TOKEN)) {
    if (match[1] !== undefined) {
      const top = stack[stack.length - 1];
      if (top) top.text += match[1];
    } else if (match[3] !== undefined) {
      const name = match[3];
      if (match[2] === "/") {
        // A closing tag closes the nearest open element with that name. A stray one is ignored.
        const at = stack.map((item) => item.name).lastIndexOf(name);
        if (at >= 0) stack.length = at;
        if (stack.length === 0 && root) return root;
      } else {
        if (++count > MAX_ELEMENTS || stack.length >= MAX_DEPTH) {
          throw new XmlReadError("This file is too complex to read.");
        }
        const element: XmlElement = {
          name,
          attrs: readAttributes(match[4] ?? ""),
          text: "",
          children: [],
        };
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(element);
        else if (!root) root = element;
        else return root;
        if (match[5] !== "/") stack.push(element);
        else if (stack.length === 0) return root;
      }
    } else if (match[6] !== undefined) {
      const top = stack[stack.length - 1];
      if (top) top.text += decodeEntities(match[6]);
    }
  }
  return root;
}

/** The first child with this name, or undefined. */
export function child(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((item) => item.name === name);
}

/** The text of the first child with this name, trimmed, or an empty text. */
export function childText(element: XmlElement, name: string): string {
  return child(element, name)?.text.trim() ?? "";
}

/** The most text one element may have. A bigger one stops the read, with a plain message. */
export const MAX_ELEMENT_CHARS = 20 * 1024 * 1024;

/** The end of the element that starts at `from` (just after its closing tag), or -1 if the end is not in the text yet. A closing tag inside a CDATA block does not count. */
function elementEnd(buffer: string, from: number, closing: string): number {
  let at = from;
  for (;;) {
    const close = buffer.indexOf(closing, at);
    if (close < 0) return -1;
    const cdata = buffer.indexOf("<![CDATA[", at);
    if (cdata < 0 || cdata > close) return close + closing.length;
    const endOfCdata = buffer.indexOf("]]>", cdata + 9);
    if (endOfCdata < 0) return -1;
    at = endOfCdata + 3;
  }
}

/**
 * Reads a file and gives, in order: first the text before the first `<tag>` (the head), then the
 * text of each `<tag>...</tag>` element. Nothing else is kept. An element over the size limit
 * throws, because skipping it would need a second way to find its end.
 */
export async function* xmlElements(
  file: Blob,
  tag: string,
): AsyncGenerator<{ head: string } | { element: string }> {
  const opening = new RegExp(`<${tag}[\\s>]`);
  const closing = `</${tag}>`;
  const reader = file.stream().getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let headSent = false;
  for (let done = false; !done; ) {
    const read = await reader.read();
    done = read.done;
    buffer += read.value ? decoder.decode(read.value, { stream: true }) : decoder.decode();
    for (;;) {
      const start = buffer.search(opening);
      if (start < 0) {
        // Not found yet. Keep the end, in case the opening tag is cut in two.
        if (headSent) buffer = buffer.slice(-(tag.length + 3));
        else if (buffer.length > MAX_ELEMENT_CHARS) {
          throw new XmlReadError("This file does not look like an export.");
        }
        break;
      }
      if (!headSent) {
        yield { head: buffer.slice(0, start) };
        headSent = true;
      }
      const end = elementEnd(buffer, start, closing);
      if (end < 0) {
        if (buffer.length - start > MAX_ELEMENT_CHARS) {
          throw new XmlReadError("One post in this file is too big to read (over 20 MB).");
        }
        buffer = buffer.slice(start);
        break;
      }
      yield { element: buffer.slice(start, end) };
      buffer = buffer.slice(end);
    }
  }
  if (!headSent) yield { head: buffer };
}
