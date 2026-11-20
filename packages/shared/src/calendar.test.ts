import { describe, expect, it } from "vitest";
import {
  addDays, blockLetter, compareIso, compliance, compliancePct, groupByDate, isoDate, monthGrid,
  parseIso, pasteOffsets, splitUpcomingPast, startOfWeekMonday, templateDate, workoutStatus
} from "./index";

const w = (scheduledOn: string, done = false, position = 0) => ({
  scheduledOn, position, completedAt: done ? "x" : null
});

describe("date helpers", () => {
  it("month boundaries and leap year", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("DST-adjacent dates", () => {
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(addDays("2026-10-26", -1)).toBe("2026-10-25");
  });
  it("parse, compare, isoDate, week start", () => {
    expect(parseIso("2026-11-20")).toEqual({ year: 2026, month: 11, day: 20 });
    expect(compareIso("2026-01-01", "2026-01-02")).toBe(-1);
    expect(isoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(startOfWeekMonday("2026-11-22")).toBe("2026-11-16");
    expect(startOfWeekMonday("2026-11-16")).toBe("2026-11-16");
  });
  it("templateDate", () => {
    expect(templateDate("2026-11-02", 1, 1)).toBe("2026-11-02");
    expect(templateDate("2026-11-02", 2, 3)).toBe("2026-11-11");
  });
});

describe("monthGrid", () => {
  it("month starting on Sunday (Feb 2026... Feb 1 is Sunday)", () => {
    const g = monthGrid(2026, 2);
    expect(g).toHaveLength(6);
    g.forEach((r) => expect(r).toHaveLength(7));
    expect(g[0][0]).toEqual({ date: "2026-01-26", inMonth: false });
    expect(g[0][6]).toEqual({ date: "2026-02-01", inMonth: true });
  });
  it("month starting on Monday (Jun 2026)", () => {
    const g = monthGrid(2026, 6);
    expect(g[0][0]).toEqual({ date: "2026-06-01", inMonth: true });
    expect(g[5][6].date).toBe("2026-07-12");
    expect(g[5][6].inMonth).toBe(false);
  });
  it("leap February 2028", () => {
    const days = monthGrid(2028, 2).flat().filter((c) => c.inMonth);
    expect(days).toHaveLength(29);
  });
});

describe("status & compliance", () => {
  it("workoutStatus", () => {
    expect(workoutStatus(w("2026-11-01", true), "2026-11-20")).toBe("completed");
    expect(workoutStatus(w("2026-11-01"), "2026-11-20")).toBe("missed");
    expect(workoutStatus(w("2026-11-20"), "2026-11-20")).toBe("upcoming");
  });
  it("today excluded unless completed", () => {
    const today = "2026-11-20";
    const list = [w("2026-11-19", true), w("2026-11-18"), w(today), w("2026-11-25")];
    expect(compliance(list, today, 7)).toEqual({ done: 1, scheduled: 2, pct: 50 });
    expect(compliance([...list, w(today, true)], today, 7)).toEqual({ done: 2, scheduled: 3, pct: 67 });
  });
  it("window edges and empty", () => {
    const today = "2026-11-20";
    expect(compliance([w("2026-11-14")], today, 7).scheduled).toBe(1);
    expect(compliance([w("2026-11-13")], today, 7).scheduled).toBe(0);
    expect(compliance([], today, 7).pct).toBeNull();
    expect(compliancePct(0, 0)).toBeNull();
    expect(compliancePct(1, 3)).toBe(33);
  });
});

describe("paste & grouping", () => {
  it("pasteOffsets", () => {
    expect(pasteOffsets(["2026-11-04", "2026-11-02", "2026-11-09"], "2026-12-01")).toEqual([
      "2026-12-03", "2026-12-01", "2026-12-08"
    ]);
    expect(pasteOffsets([], "2026-12-01")).toEqual([]);
  });
  it("groupByDate / splitUpcomingPast", () => {
    const list = [w("2026-11-21", false, 1), w("2026-11-21", false, 0), w("2026-11-10"), w("2026-11-20")];
    const g = groupByDate(list);
    expect([...g.keys()]).toEqual(["2026-11-10", "2026-11-20", "2026-11-21"]);
    expect(g.get("2026-11-21")!.map((x) => x.position)).toEqual([0, 1]);
    const s = splitUpcomingPast(list, "2026-11-20");
    expect(s.upcoming.map((x) => x.scheduledOn)).toEqual(["2026-11-20", "2026-11-21", "2026-11-21"]);
    expect(s.past.map((x) => x.scheduledOn)).toEqual(["2026-11-10"]);
  });
});

describe("blockLetter", () => {
  it("wraps to AA", () => {
    expect(blockLetter(0)).toBe("A");
    expect(blockLetter(25)).toBe("Z");
    expect(blockLetter(26)).toBe("AA");
  });
});
