/** Google Calendar's event colours (colorId 1..11) under the names the Google Calendar app uses. */
export const GOOGLE_COLOURS: { id: string; name: string; hex: string }[] = [
  { id: "1", name: "Lavender", hex: "#7986cb" },
  { id: "2", name: "Sage", hex: "#33b679" },
  { id: "3", name: "Grape", hex: "#8e24aa" },
  { id: "4", name: "Flamingo", hex: "#e67c73" },
  { id: "5", name: "Banana", hex: "#f6bf26" },
  { id: "6", name: "Tangerine", hex: "#f4511e" },
  { id: "7", name: "Peacock", hex: "#039be5" },
  { id: "8", name: "Graphite", hex: "#616161" },
  { id: "9", name: "Blueberry", hex: "#3f51b5" },
  { id: "10", name: "Basil", hex: "#0b8043" },
  { id: "11", name: "Tomato", hex: "#d50000" },
];
export const colourName = (id: string) => GOOGLE_COLOURS.find((c) => c.id === id)?.name ?? `Colour ${id}`;

export type ColourKind = "freelance" | "own" | "ignore";
export type ColourMap = Record<string, ColourKind>;
export const DEFAULT_COLOUR_MAP: ColourMap = { "5": "freelance", "11": "own" };
/** Colours the app writes on events it creates. */
export const COLOUR_FOR = { gig: "5", booking: "11" } as const;

/** Reads a stored colour map defensively (only ids 1..11 with a known kind). */
export function cleanColourMap(v: unknown): ColourMap {
  const out: ColourMap = {};
  if (v && typeof v === "object") for (const c of GOOGLE_COLOURS) {
    const k = (v as Record<string, unknown>)[c.id];
    if (k === "freelance" || k === "own" || k === "ignore") out[c.id] = k;
  }
  return out;
}

/** The colour to paint on an event the app creates: the first colour the owner mapped to that kind, else the default (5 / 11). */
export function colourForKind(map: ColourMap, kind: "freelance" | "own"): string {
  return GOOGLE_COLOURS.find((c) => map[c.id] === kind)?.id ?? (kind === "freelance" ? COLOUR_FOR.gig : COLOUR_FOR.booking);
}
