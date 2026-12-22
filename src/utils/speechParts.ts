const FIRST_PART_CHARS = 160;
const PART_CHARS = 350;
// Ends that are not the end of a sentence: "Dr.", "St.", "J.", "III."
const ABBREVIATION = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Prof|Capt|Col|Gen|Lt|Sgt|Rev|Hon|Jr|Sr|vs|No|[A-Z]|[IVXLC]+)\.$/;

const sentences = (text: string): string[] => {
  const out: string[] = [];
  for (const piece of text.split(/\n+/)) {
    let current = "";
    for (const word of piece.split(/\s+/).filter(Boolean)) {
      current += (current ? " " : "") + word;
      if (/[.!?]["'”’)]*$/.test(word) && !ABBREVIATION.test(current)) {
        out.push(current);
        current = "";
      }
    }
    if (current) out.push(current);
  }
  return out;
};

/**
 * A long text as parts of whole sentences, to be voiced one after the other:
 * a short first one so sound starts quickly, longer ones after it.
 */
export const speechParts = (text: string): string[] => {
  const parts: string[] = [];
  let current = "";
  for (const s of sentences(text)) {
    const limit = parts.length ? PART_CHARS : FIRST_PART_CHARS;
    if (current && current.length + s.length + 1 > limit) {
      parts.push(current);
      current = s;
    } else {
      current += (current ? " " : "") + s;
    }
  }
  if (current) parts.push(current);
  return parts;
};
