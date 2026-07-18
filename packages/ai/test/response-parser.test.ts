import assert from "node:assert/strict";
import test from "node:test";
import {
  extractOutputText,
  extractUrlCitations,
  parseJsonOutput,
  validateMealAnalysis,
} from "../src/response-parser.ts";
import type { MealAnalysis } from "../src/types.ts";

test("extracts text from nested Responses API output", () => {
  const text = extractOutputText({
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: "nested result" }],
      },
    ],
  });
  assert.equal(text, "nested result");
});

test("parses a fenced JSON object without including surrounding prose", () => {
  const parsed = parseJsonOutput<{ ok: boolean }>({
    output_text: '```json\n{"ok":true}\n```\n',
  });
  assert.deepEqual(parsed, { ok: true });
});

test("extracts and deduplicates URL citations", () => {
  const citations = extractUrlCitations({
    output: [
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: "result",
            annotations: [
              {
                type: "url_citation",
                url: "https://example.test/food",
                title: "Food source",
              },
              {
                type: "url_citation",
                url: "https://example.test/food",
                title: "Food source duplicate",
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(citations.length, 1);
  assert.equal(citations[0]?.url, "https://example.test/food");
});

test("rejects inconsistent portion ranges", () => {
  const analysis: MealAnalysis = {
    mealTitle: "テスト定食",
    items: [
      {
        name: "ご飯",
        ingredients: ["米"],
        estimatedGrams: 180,
        minGrams: 200,
        maxGrams: 220,
        confidence: 0.9,
        alternatives: [],
        tags: ["和食"],
      },
    ],
    visibleEvidence: ["白いご飯"],
    warnings: [],
    overallConfidence: 0.9,
  };
  assert.throws(() => validateMealAnalysis(analysis), /portion range/);
});

