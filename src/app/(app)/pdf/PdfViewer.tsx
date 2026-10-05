"use client";
import { useEffect, useRef, useState } from "react";

/** Renders every page of a PDF as canvases inside the app (no browser PDF viewer, which has no Back button
 *  in a home-screen app and shows only page 1 on some phones). */
export function PdfViewer({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [pages, setPages] = useState(0);

  useEffect(() => {
    let dead = false;
    const el = box.current;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
        const doc = await pdfjs.getDocument({ url: src, withCredentials: true }).promise;
        if (dead || !el) return;
        setPages(doc.numPages);
        el.replaceChildren();
        const width = el.clientWidth;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          if (dead) return;
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
          canvas.style.cssText = `width:100%;height:auto;display:block;background:#fff;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.25)`;
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `Page ${n} of ${doc.numPages}`);
          el.appendChild(canvas);
          await page.render({ canvas, viewport: vp }).promise;
        }
        if (!dead) setState("ready");
      } catch (e) {
        console.error("PDF viewer failed", e);
        if (!dead) setState("error");
      }
    })();
    return () => { dead = true; };
  }, [src]);

  return (
    <div>
      {state === "loading" && <p className="text-sm text-muted" role="status" data-testid="pdf-loading">Loading PDF…</p>}
      {state === "error" && <p className="card text-bad text-sm" role="alert" data-testid="pdf-error">Couldn&apos;t show this PDF. Use Download to save it instead.</p>}
      <div ref={box} className="grid gap-3" data-testid="pdf-pages" data-pages={pages} />
    </div>
  );
}
