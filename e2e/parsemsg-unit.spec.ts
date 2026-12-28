import { test, expect } from "@playwright/test";
import { findAmount, findDate, findLocation, findPhone, findTimes, parseMessage } from "../src/lib/parsemsg";

const T = "2026-12-09";
test("dates in common Malaysian formats", () => {
  expect(findDate("see you 15 Jan 2027!", T)).toBe("2027-01-15");
  expect(findDate("Saturday 3rd of... 3rd March", T)).toBe("2027-03-03"); // no year: next occurrence
  expect(findDate("Dec 20", T)).toBe("2026-12-20");
  expect(findDate("Dec 5", T)).toBe("2027-12-05"); // already past this year
  expect(findDate("on 15/01/2027", T)).toBe("2027-01-15");
  expect(findDate("2027-02-30", T)).toBe(""); // impossible date
  expect(findDate("no date here", T)).toBe("");
});
test("times", () => {
  expect(findTimes("10am-2pm")).toEqual({ start: "10:00", end: "14:00" });
  expect(findTimes("from 10.30 to 1.30pm")).toEqual({ start: "10:30", end: "13:30" });
  expect(findTimes("start at 3pm")).toEqual({ start: "15:00", end: "" });
  expect(findTimes("1500hrs")).toEqual({ start: "15:00", end: "" });
  expect(findTimes("nothing")).toEqual({ start: "", end: "" });
});
test("amount, phone, location", () => {
  expect(findAmount("budget RM 1,200")).toBe("1200");
  expect(findAmount("rm800.50 only")).toBe("800.5");
  expect(findAmount("rm1.5k")).toBe("1500");
  expect(findAmount("500 ringgit")).toBe("500");
  expect(findAmount("nothing")).toBe("");
  expect(findPhone("call 012-345 6789 ok")).toBe("012-345 6789");
  expect(findPhone("+60 11-2345 6789")).toBe("+60 11-2345 6789");
  expect(findLocation("Venue: Grand Hall, Ipoh\nBring flash")).toBe("Grand Hall, Ipoh");
  expect(findLocation("we are at Pavilion KL")).toBe("Pavilion KL");
});
test("a whole message", () => {
  const p = parseMessage("Hi! Name: Aisyah\nEvent: Nikah\n15 Jan 2027, 10am-2pm\nVenue: Masjid Wilayah\nBudget RM 2,500\n012-345 6789", T);
  expect(p).toMatchObject({ title: "Aisyah - Nikah", date: "2027-01-15", startTime: "10:00", endTime: "14:00", location: "Masjid Wilayah", amount: "2500", phone: "012-345 6789" });
});
