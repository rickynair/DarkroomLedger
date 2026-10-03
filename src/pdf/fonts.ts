import { existsSync } from "node:fs";
import { Font } from "@react-pdf/renderer";

// Best-effort CJK fallback: only available when a suitable font exists on the host
// (a single-file .ttf/.otf; react-pdf cannot load .ttc collections). Set CJK_FONT_PATH, or on Debian/Ubuntu fonts-unifont is used. Latin text always uses Helvetica.
const CANDIDATES = [process.env.CJK_FONT_PATH, "/usr/share/fonts/opentype/unifont/unifont_jp.otf"];
const found = CANDIDATES.find((p): p is string => !!p && existsSync(p));
if (found) Font.register({ family: "CJK", src: found });

export const REG: string[] = found ? ["Helvetica", "CJK"] : ["Helvetica"];
export const BOLD: string[] = found ? ["Helvetica-Bold", "CJK"] : ["Helvetica-Bold"];
