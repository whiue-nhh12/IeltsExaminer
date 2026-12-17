import { describe, expect, it } from "vitest";
import { GeneratedReadingBatchSchema, normalizeReadingBatch } from "./readingGenerator";

describe("readingGenerator normalization", () => {
  it("normalizes C1/C2 reading words and drops malformed entries", () => {
    const raw = {
      words: [
        {
          word: "mitigate",
          pos: "verb",
          ipa: "/ˈmɪt.ɪ.ɡeɪt/",
          cefr: "c1",
          meaningVi: "giảm thiểu, làm dịu bớt",
          synonyms: ["alleviate", "lessen", ""],
          readingContext: "Governments are adopting stricter policies to mitigate the impact of coastal flooding.",
        },
        {
          word: "x",
          meaningVi: "",
          readingContext: "short",
        },
      ],
    };

    const parsed = GeneratedReadingBatchSchema.parse(normalizeReadingBatch(raw));
    expect(parsed.words).toHaveLength(1);
    expect(parsed.words[0].cefr).toBe("C1");
    expect(parsed.words[0].synonyms).toEqual(["alleviate", "lessen"]);
  });
});
