/**
 * Reads the resort's public lift-and-piste board (riservabianca.it/info).
 *
 * It is a normal web page, not a data feed, so this works on the words in it:
 * each entry is a name, its number, then "aperto" (open) or "chiuso" (closed).
 * If the page changes shape we return null and the app says "status unknown",
 * because a wrong "open" is worse than none.
 */
export type OpenState = "open" | "closed";
export interface ResortStatus { statuses: Record<string, OpenState>; liftsOpen: number; liftsTotal: number; pistesOpen: number; pistesTotal: number }

const LIFTS = ["L1", "L2", "L3", "L4", "L6", "L7", "L8", "L9", "L10", "L11", "L12", "L13", "L14", "L15", "M1", "M2"];
const PISTES = ["10", "11", "13", "15", "15a alta", "15a bassa", "16", "17", "18", "18a", "19", "19a", "20", "21 alta", "21 bassa", "22", "24", "26 alta", "26 bassa", "27 alta", "27 bassa", "28", "29", "30", "30a alta", "30a bassa", "30b", "31", "32", "32a", "33", "35", "35a", "36", "36a", "37", "37a", "40 alta", "40 bassa", "40a", "40b", "43", "7", "7 bis"];

/** Visible words of a page, one per line, keeping image descriptions (that is where the open/closed icon is explained). */
export function pageToLines(html: string): string[] {
  return html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const text = /\balt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag) ?? /\btitle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
      return `\n${text ? (text[2] ?? text[3] ?? "") : ""}\n`;
    })
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&#0?39;|&rsquo;/gi, "'")
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const OPEN = /^(?:.*\b)?apert[oa]$/i, CLOSED = /^(?:.*\b)?chius[oa]$/i;

export function parseResortStatus(html: string): ResortStatus | null {
  const lines = pageToLines(html);
  const statuses: Record<string, OpenState> = {};
  const read = (codes: string[]) => {
    for (const code of codes) {
      const states = new Set<OpenState>();
      lines.forEach((line, i) => {
        if (line.toLowerCase() !== code.toLowerCase()) return;
        // The state follows the number within a few words, before the next entry's figures.
        for (const next of lines.slice(i + 1, i + 5)) {
          if (/^(alt\.|num\.|dislivello|lung)/i.test(next)) break;
          if (OPEN.test(next)) { states.add("open"); break; }
          if (CLOSED.test(next)) { states.add("closed"); break; }
        }
      });
      // Contradictory readings mean we misread the page: leave it unknown.
      if (states.size === 1) statuses[code] = [...states][0];
    }
  };
  read(LIFTS);
  read(PISTES);
  const count = (codes: string[], state?: OpenState) => codes.filter((c) => (state ? statuses[c] === state : statuses[c])).length;
  if (count(LIFTS) < 12 || count(PISTES) < 28) return null;
  // Cross-check with the page's own "14/17" and "24/45" totals (they include school carpets we skip).
  const totals = /impianti(?: aperti)?:?\s*(\d+)\s*(?:\/|su)\s*(\d+)/i.exec(lines.join(" "));
  if (totals && Math.abs(Number(totals[1]) - count(LIFTS, "open")) > 2) return null;
  return { statuses, liftsOpen: count(LIFTS, "open"), liftsTotal: count(LIFTS), pistesOpen: count(PISTES, "open"), pistesTotal: count(PISTES) };
}
