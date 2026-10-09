import { test, expect } from "@playwright/test";
import { decryptToken, encryptToken } from "../src/lib/google/crypto";
import { ampmOf, diffAgainstSnapshot, eventWhen, resolveTimes, similarNames, suggestClient, templateUrl, toGoogleBody } from "../src/lib/google/events";

// Pure logic only (no browser, no server, no database).
test.beforeAll(() => { process.env.AUTH_SECRET = "unit-test-secret"; delete process.env.GOOGLE_TOKEN_KEY; });

test("tokens are encrypted at rest with AES-256-GCM and tampering is detected", () => {
  const blob = encryptToken("1//refresh-token-value");
  expect(blob).toMatch(/^v1:/);
  expect(blob).not.toContain("refresh-token-value");
  expect(encryptToken("1//refresh-token-value")).not.toBe(blob); // fresh IV every time
  expect(decryptToken(blob)).toBe("1//refresh-token-value");
  const parts = blob.split(":"); parts[3] = Buffer.from("tampered").toString("base64url");
  expect(decryptToken(parts.join(":"))).toBeNull();
  process.env.GOOGLE_TOKEN_KEY = "another-key"; // a different key cannot read it
  expect(decryptToken(blob)).toBeNull();
  expect(decryptToken(encryptToken("x"))).toBe("x");
  delete process.env.GOOGLE_TOKEN_KEY;
  expect(decryptToken(null)).toBeNull();
});

test("client suggestion: name, company or contact; longest match; kind lists are separate", () => {
  const free = [{ id: 1, name: "Sai Foto", name2: null, company: null }, { id: 2, name: "Sai", name2: null, company: "Studio Sai Foto Sdn Bhd" }, { id: 3, name: "Li", name2: null, company: null, contact_person: "Ms Tan" }];
  expect(suggestClient("Sai Foto Wedding Shoot", free)?.id).toBe(1);
  expect(suggestClient("Studio Sai Foto Sdn Bhd wedding", free)?.id).toBe(2); // the longer company name wins
  expect(suggestClient("SAI FOTO wedding", [free[0]])?.id).toBe(1);
  expect(suggestClient("Call ms tan about the gala", free)?.id).toBe(3);
  expect(suggestClient("Holiday", free)).toBeNull();
  expect(suggestClient("Saigon trip", [free[0]])).toBeNull(); // whole words only
  expect(suggestClient("Liverpool", free)).toBeNull(); // too short / not a whole word
});

test("already-added detection compares names loosely", () => {
  expect(similarNames("Sai Foto Wedding Shoot", "Sai Foto Wedding")).toBe(true);
  expect(similarNames("Acme - Product launch", "Product launch")).toBe(true);
  expect(similarNames("Dentist", "Sai Foto Wedding")).toBe(false);
});

test("times: exact wins, defaults per AM/PM, AM before noon", () => {
  expect(resolveTimes("08:15", "10:45", "")).toMatchObject({ start: "08:15", end: "10:45", note: "" });
  expect(resolveTimes(null, null, "AM")).toMatchObject({ start: "09:00", end: "13:00" });
  expect(resolveTimes(null, null, "PM")).toMatchObject({ start: "17:00", end: "22:00" });
  expect(resolveTimes("20:00", null, "").end).toBe("22:00");
  expect(resolveTimes(null, null, "").start).toBeNull();
  expect(ampmOf("11:59")).toBe("AM");
  expect(ampmOf("12:00")).toBe("PM");
});

test("Google times are read in Malaysia time", () => {
  expect(eventWhen({ start: { dateTime: "2026-10-12T01:30:00Z" }, end: { dateTime: "2026-10-12T05:00:00Z" } })).toEqual({ date: "2026-10-12", startTime: "09:30", endTime: "13:00", allDay: false });
  expect(eventWhen({ start: { dateTime: "2026-10-12T18:00:00Z" } })?.date).toBe("2026-10-13"); // 02:00 next day in KL
  expect(eventWhen({ start: { date: "2026-10-12" }, end: { date: "2026-10-13" } })).toMatchObject({ allDay: true, date: "2026-10-12" });
});

test("event body and template link", () => {
  const d = { summary: "A & B", location: "KL", description: "x", date: "2026-10-12", startTime: "09:00", endTime: "13:00", colorKind: "freelance" as const };
  expect(toGoogleBody(d, "5")).toMatchObject({ colorId: "5", start: { dateTime: "2026-10-12T09:00:00", timeZone: "Asia/Kuala_Lumpur" } });
  expect(toGoogleBody(d)).not.toHaveProperty("colorId");
  expect(toGoogleBody({ ...d, startTime: null, endTime: null }).end).toMatchObject({ date: "2026-10-13" });
  const u = new URL(templateUrl(d));
  expect(u.searchParams.get("dates")).toBe("20261012T090000/20261012T130000");
  expect(u.searchParams.get("ctz")).toBe("Asia/Kuala_Lumpur");
  expect(u.searchParams.get("text")).toBe("A & B");
});

test("changes are only reported for start, location and title", () => {
  const snap = { event_start: "2026-10-12T09:00", location: "KL", summary: "Job" };
  expect(diffAgainstSnapshot(snap, { id: "1", summary: "Job", location: "KL", start: { dateTime: "2026-10-12T09:00:00+08:00" } })).toEqual([]);
  expect(diffAgainstSnapshot(snap, { id: "1", summary: "Job 2", location: "PJ", start: { dateTime: "2026-10-12T10:00:00+08:00" } }).map((d) => d.field)).toEqual(["start", "location", "summary"]);
});
