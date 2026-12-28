/** Rebuilt from the words and order of riservabianca.it/info as read on 28 Dec 2026 (name, number, then an image described as open or closed). The site's own HTML may differ. */
export const OPEN_LIFTS = ["L1", "L2", "L3", "L4", "L6", "L8", "L9", "L10", "L12", "L13", "L14", "M1", "M2"];
export const CLOSED_LIFTS = ["L7", "L11", "L15"];
export const OPEN_PISTES = ["13", "15", "17", "18", "18a", "19", "19a", "21 alta", "21 bassa", "22", "24", "26 alta", "26 bassa", "28", "29", "32", "32a", "33", "40 alta", "40 bassa", "43", "7", "7 bis"];
export const CLOSED_PISTES = ["10", "11", "15a alta", "15a bassa", "16", "20", "27 alta", "27 bassa", "30", "30a alta", "30a bassa", "30b", "31", "35", "35a", "36", "36a", "37", "37a", "40a", "40b"];
export const TODAY = Object.fromEntries([...OPEN_LIFTS, ...OPEN_PISTES].map((k) => [k, "open"]).concat([...CLOSED_LIFTS, ...CLOSED_PISTES].map((k) => [k, "closed"]))) as Record<string, "open" | "closed">;

const lift = (code: string, open: boolean) => `<article><div class="toggle"><span>Nome ${code}x</span><span class="n">${code}</span><img src="i.png" alt="Impianto risalita"><img src="s.png" alt="Impianto di risalita ${open ? "aperto" : "chiuso"}"></div><div><span>${code}</span><span>Alt. Min</span> 1043<span>Lung.</span> 100</div></article>`;
const piste = (code: string, open: boolean) => `<article><div><span>Pista ${code}x</span><span>${code}</span><img alt='Impianto di risalita ${open ? "aperto" : "chiuso"}'></div></article>`;
export const page = (openLifts = OPEN_LIFTS, total = 14) => `<html><head><script>var x="chiuso";</script><style>.a{}</style></head><body><div><img alt="temperatura"><div>10<sup>°C</sup></div><img alt="temperatura"><div>7<sup>°C</sup></div></div><p>Comprensorio: Aperto</p><p>IMPIANTI APERTI: ${total}/17</p>${[...OPEN_LIFTS, ...CLOSED_LIFTS].map((c) => lift(c, openLifts.includes(c))).join("")}${[...OPEN_PISTES, ...CLOSED_PISTES].map((c) => piste(c, OPEN_PISTES.includes(c))).join("")}</body></html>`;
