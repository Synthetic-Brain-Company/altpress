/** The same reading speed the reader site uses for "min read". */
const WORDS_PER_MINUTE = 230;

/** Words in the text, counted between spaces and line breaks. */
export function countWords(text: string): number {
  const found = text.trim().match(/\S+/g);
  return found ? found.length : 0;
}

/** "420 words · 2 min read" for the editor's side panel. */
export function wordStats(words: number): string {
  const noun = words === 1 ? "word" : "words";
  if (words === 0) return `0 ${noun}`;
  const minutes = Math.ceil(words / WORDS_PER_MINUTE);
  return `${words.toLocaleString("en-US")} ${noun} · ${minutes} min read`;
}
