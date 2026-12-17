import { describe, expect, it } from "vitest";
import { summarizeForExaminer } from "./azurePronunciation";
import { analyze } from "./fluencyAnalyzer";
import { toStrictJsonSchema } from "./groqClient";
import { GeminiResponseJsonSchema, GeminiResponseSchema, normalizeGeminiResponse, overall, ResultSchema, roundBand } from "./schema";

describe("IELTS score rounding", () => {
  it.each([
    [0.125, 0],
    [0.25, 0.5],
    [0.625, 0.5],
    [0.75, 1],
  ])("rounds a mean of %s to %s", (mean, expected) => {
    expect(roundBand(mean)).toBe(expected);
  });

  it("rounds the mean of criterion bands to the nearest half band", () => {
    expect(overall(0.5, 0, 0, 0)).toBe(0);
    expect(overall(1, 0, 0, 0)).toBe(0.5);
    expect(overall(2.5, 0, 0, 0)).toBe(0.5);
    expect(overall(3, 0, 0, 0)).toBe(1);
  });
});

describe("fluency analysis", () => {
  it("excludes fillers from WPM, detects 1-word & 2-word repeats, and computes pauses with timestamps", () => {
    const result = analyze(
      "I um really like like studying. I think I think you know it is useful.",
      12,
      [300, 301, 1000, 1001],
      true
    );

    expect(result.hasTimingMetrics).toBe(true);
    expect(result.wordCount).toBeLessThan(result.spokenWordCount);
    expect(result.wpm).toBe(Math.round((result.wordCount / 12) * 60));
    expect(result.articulationRate).toBe(Math.round((result.wordCount / (12 - 1.001)) * 60));
    expect(result.pauseCount).toBe(3);
    expect(result.longPauseCount).toBe(1);
    expect(result.longPauseDurationSec).toBe(1);
    expect(result.fillerWords).toContain("um");
    expect(result.fillerWords).toContain("you know");
    expect(result.fillerWords).not.toContain("like");
    expect(result.repeatedWords).toContain("like");
    expect(result.repeatedWords).toContain("i think");
  });

  it("marks pause metrics as null when word timestamps are unavailable", () => {
    const result = analyze("I enjoy travelling with my family.", 10, [], false);
    expect(result.hasTimingMetrics).toBe(false);
    expect(result.pauseCount).toBeNull();
    expect(result.longPauseCount).toBeNull();
    expect(result.longPauseDurationSec).toBeNull();
  });
});

describe("grading result schema & normalization", () => {
  const feedback = {
    feedback: "Clear answer",
    strengths: ["Relevant example"],
    improvements: ["Extend the explanation"],
  };

  it("parses a complete result with a transcript", () => {
    const result = {
      transcript: "I visited my friend.",
      scores: { overall: 6.5, fluencyCoherence: 6.5, lexicalResource: 6, grammaticalRange: 6, pronunciation: 7 },
      criteriaFeedback: {
        fluencyCoherence: feedback,
        lexicalResource: feedback,
        grammaticalRange: feedback,
        pronunciation: feedback,
      },
      annotatedErrors: [],
      vocabularyUpgrades: [],
      sampleAnswer: "I visited a close friend last weekend.",
      actionPlan: ["Practise adding a reason to each answer."],
    };

    expect(ResultSchema.parse(result).scores.overall).toBe(6.5);
    expect(GeminiResponseSchema.parse(result).transcript).toBe("I visited my friend.");
  });

  it("rejects score values outside half-band increments in strict ResultSchema", () => {
    const result = {
      scores: { overall: 6.25, fluencyCoherence: 6.25, lexicalResource: 6, grammaticalRange: 6, pronunciation: 7 },
      criteriaFeedback: {
        fluencyCoherence: feedback,
        lexicalResource: feedback,
        grammaticalRange: feedback,
        pronunciation: feedback,
      },
      annotatedErrors: [],
      vocabularyUpgrades: [],
      sampleAnswer: "Answer",
      actionPlan: ["Practise"],
    };

    expect(ResultSchema.safeParse(result).success).toBe(false);
  });

  it("normalizes non-half-band Gemini scores and clamps actionPlan to 1..5 items", () => {
    const raw = {
      transcript: "I like music.",
      scores: { overall: 6.1, fluencyCoherence: 6.3, lexicalResource: 5.8, grammaticalRange: 6.2, pronunciation: 7.4 },
      criteriaFeedback: {
        fluencyCoherence: feedback,
        lexicalResource: feedback,
        grammaticalRange: feedback,
        pronunciation: feedback,
      },
      annotatedErrors: [],
      vocabularyUpgrades: [],
      sampleAnswer: "I am passionate about music.",
      actionPlan: ["1", "2", "3", "4", "5", "6"],
    };

    const parsed = GeminiResponseSchema.parse(normalizeGeminiResponse(raw));
    expect(parsed.scores.fluencyCoherence).toBe(6.5);
    expect(parsed.scores.lexicalResource).toBe(6);
    expect(parsed.scores.grammaticalRange).toBe(6);
    expect(parsed.scores.pronunciation).toBe(7.5);
    expect(parsed.scores.overall).toBe(6.5);
    expect(parsed.actionPlan).toHaveLength(5);
    expect(parsed.sampleCollocations).toEqual([]);
  });

  it("normalizes sampleCollocations from sample answer output", () => {
    const raw = {
      transcript: "I like working with others.",
      scores: { overall: 7, fluencyCoherence: 7, lexicalResource: 7, grammaticalRange: 7, pronunciation: 7 },
      criteriaFeedback: {
        fluencyCoherence: feedback,
        lexicalResource: feedback,
        grammaticalRange: feedback,
        pronunciation: feedback,
      },
      annotatedErrors: [],
      vocabularyUpgrades: [],
      sampleAnswer: "I thrive in a collaborative environment.",
      sampleCollocations: [
        {
          phrase: "thrive in a collaborative environment",
          kind: "collocation",
          meaningVi: "phát triển tốt trong môi trường hợp tác",
          exampleFromSample: "I thrive in a collaborative environment.",
        },
      ],
      actionPlan: ["Use stronger collocations."],
    };

    const parsed = GeminiResponseSchema.parse(normalizeGeminiResponse(raw));
    expect(parsed.sampleCollocations).toHaveLength(1);
    expect(parsed.sampleCollocations[0].phrase).toBe("thrive in a collaborative environment");
  });
});

describe("Azure examiner summary", () => {
  it("extracts overall scores and filters weak words for prompt compression", () => {
    const raw = [
      {
        NBest: [
          {
            PronunciationAssessment: {
              AccuracyScore: 82,
              FluencyScore: 78,
              ProsodyScore: 74,
              CompletenessScore: 95,
              PronScore: 80,
            },
            Words: [
              { Word: "good", PronunciationAssessment: { AccuracyScore: 92, ErrorType: "None" }, Phonemes: [] },
              {
                Word: "think",
                PronunciationAssessment: { AccuracyScore: 54, ErrorType: "Mispronunciation" },
                Phonemes: [
                  {
                    Phoneme: "θ",
                    PronunciationAssessment: { AccuracyScore: 40 },
                    NBestPhonemes: [{ Phoneme: "s" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const summary = summarizeForExaminer(raw);
    expect(summary?.totalWords).toBe(2);
    expect(summary?.overallScores.prosodyScore).toBe(74);
    expect(summary?.weakWords).toHaveLength(1);
    expect(summary?.weakWords[0].word).toBe("think");
    expect(summary?.weakWords[0].weakPhonemes[0]).toEqual({
      phoneme: "θ",
      accuracyScore: 40,
      heardAs: "s",
    });
  });
});

describe("Groq strict JSON schema transform", () => {
  it("adds additionalProperties: false and full required arrays recursively", () => {
    const strict = toStrictJsonSchema(GeminiResponseJsonSchema) as any;
    expect(strict.additionalProperties).toBe(false);
    expect(strict.required).toEqual(Object.keys(strict.properties));
    expect(strict.properties.scores.additionalProperties).toBe(false);
    expect(strict.properties.annotatedErrors.items.additionalProperties).toBe(false);
    expect(strict.properties.criteriaFeedback.properties.pronunciation.additionalProperties).toBe(false);
  });
});
