import { test, expect, request as pwRequest } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, fillItem, openNewDoc, saveDoc } from "./docs";

test("unauthenticated PDF request gets 401 (not a redirect to /login)", async ({ baseURL }) => {
  const anon = await pwRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const r = await anon.get(`/api/documents/1/pdf`, { maxRedirects: 0 });
  expect(r.status()).toBe(401);
  await anon.dispose();
});

// Known limitation: CJK fallback font only loads if the host has one (not on Vercel).
test.fixme("non-Latin names (Chinese) are not dropped from the PDF", async ({ page }) => {
  const c = await createClient(page, { name: "陈大文 " + Date.now(), name2: "" });
  await openNewDoc(page, "invoice", { client: c.label });
  await fillItem(page, 0, "中文项目 Photo", 1, 100);
  const d = await saveDoc(page);
  const buf = await (await page.request.get(`/api/documents/${d.id}/pdf`)).body();
  const f = join(mkdtempSync(join(tmpdir(), "pdf-")), "x.pdf");
  writeFileSync(f, buf);
  const text = execFileSync("pdftotext", ["-enc", "UTF-8", f, "-"]).toString();
  expect(text).toContain("陈大文");
});
