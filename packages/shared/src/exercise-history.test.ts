import { describe, expect, it } from "vitest";
import { exerciseSearchTokens, matchesExerciseQuery } from "./exercise-history";

describe("exerciseSearchTokens", () => {
  it("normalizza, rimuove punteggiatura e duplicati", () => {
    expect(exerciseSearchTokens("AEROBIC CAPACITY _ RUN + run")).toEqual(["aerobic", "capacity", "run"]);
    expect(exerciseSearchTokens("Piègamenti-sulle")).toEqual(["piegamenti", "sulle"]);
    expect(exerciseSearchTokens("  _ + ")).toEqual([]);
  });
});

describe("matchesExerciseQuery", () => {
  it("trova varianti dello stesso esercizio", () => {
    expect(matchesExerciseQuery("AEROBIC CAPACITY _ RUN _ re test", "AEROBIC CAPACITY _ RUN")).toBe(true);
    expect(matchesExerciseQuery("aerobic capacity run", "AEROBIC CAPACITY _ RUN")).toBe(true);
  });
  it("non trova esercizi diversi", () => {
    expect(matchesExerciseQuery("AEROBIC CONDITIONING _ ROW", "AEROBIC CAPACITY _ RUN")).toBe(false);
  });
  it("query vuota → false", () => {
    expect(matchesExerciseQuery("Squat", "")).toBe(false);
    expect(matchesExerciseQuery("Squat", " _ ")).toBe(false);
  });
});
