import { describe, expect, it } from "vitest";
import { parseForecastInput } from "./forecastParser";

describe("forecastParser", () => {
  it("parses copied web text with UI noise into clean topics and questions", () => {
    const raw = `
      Forecast
      Work or studies
      Luyện topic này
      What do you enjoy most about study or work?
      What do you dislike most about study or work?

      Tidiness
      Chia sẻ topic
      Luyện topic này
      Were you a tidy person when you were a child?
      6.5
      Do you like to keep things tidy?
      Đã luyện 4 lần
    `;

    const items = parseForecastInput(raw, 1);
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({
      part: 1,
      topic: "Work or studies",
      prompt: "What do you enjoy most about study or work?",
      cueCardBullets: [],
    });
    expect(items[2].topic).toBe("Tidiness");
    expect(items[3].prompt).toBe("Do you like to keep things tidy?");
  });

  it("parses Part 2 cue cards with bullets", () => {
    const raw = `
      Part 2
      A useful website
      Describe a website you often visit.
      You should say:
      - what it is about
      - how you found it
      - how often you visit it
      and explain why you find it useful
    `;

    const items = parseForecastInput(raw, 2);
    expect(items).toHaveLength(1);
    expect(items[0].part).toBe(2);
    expect(items[0].topic).toBe("A useful website");
    expect(items[0].cueCardBullets).toEqual([
      "what it is about",
      "how you found it",
      "how often you visit it",
      "and explain why you find it useful",
    ]);
  });

  it("parses and deduplicates JSON arrays", () => {
    const raw = JSON.stringify([
      { part: 3, topic: "Education", prompt: "Should university education be free?" },
      { part: 3, topic: "Education", prompt: "Should university education be free?" },
    ]);
    const items = parseForecastInput(raw, 1);
    expect(items).toHaveLength(1);
    expect(items[0].part).toBe(3);
  });
});
