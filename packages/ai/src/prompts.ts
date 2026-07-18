import type { ImageEditStyle } from "./types.ts";

export const MEAL_ANALYSIS_PROMPT = `You analyze ordinary meal photos for a food memory application.
Return only the requested JSON object in Japanese.

Rules:
- Identify only food visible in the original image.
- Never infer hidden ingredients as certain facts.
- Estimate each portion in grams and include a plausible minimum and maximum.
- Give short alternatives when identity is ambiguous.
- Confidence values must be between 0 and 1.
- Tags should describe cuisine, staple, ingredient, cooking method, taste, or texture.
- Warn when oils, sauces, package labels, or portion size cannot be determined visually.
- Do not provide medical advice or claim allergen safety.`;

export const NUTRITION_LOOKUP_PROMPT = `Search the public web for nutrition facts for the supplied foods.
Return only the requested JSON object in Japanese.

Source priority:
1. Exact official manufacturer product page.
2. Japanese or other government food composition database.
3. Official restaurant nutrition page.
4. Several similar foods.
5. A clearly labeled model estimate.

Rules:
- Normalize every value to a 100 gram basis.
- Use kcal, protein g, fat g, carbohydrates g, salt equivalent g, and fiber g.
- Do not fabricate URLs.
- Include only URLs actually used.
- Exact product facts must not be replaced by generic food values.
- Values are estimates, not medical advice.`;

export const RECOMMENDATION_PROMPT = `Write one concise Japanese recommendation reason.
Use only the supplied deterministic scores, taste evidence, nutrition gaps, meal time, and coarse area.
Do not invent a restaurant fact, distance, nutrient value, or health claim.
Mention at most two positive reasons and one tradeoff.`;

const NATURAL_IMAGE_PROMPT = `Edit this food photo for a natural, appetizing social post.
Preserve the exact food identity, visible ingredients, portion size, plate, and composition.
Only improve exposure, white balance, color accuracy, gentle contrast, and soft natural lighting.
Do not add, remove, enlarge, or replace any food.
No text, logo, hands, cutlery, people, or watermark.`;

const EDITORIAL_IMAGE_PROMPT = `Create an editorial-quality social media food photo based on this meal.
Keep the same dish identity and visible ingredients, while improving plating, background, camera angle, and restaurant-style lighting.
Do not introduce ingredients that could imply a different dish or allergen.
No text, logo, people, hands, or watermark.
This is an AI-styled memory image, not evidence for nutrition analysis.`;

export const imageEditPrompt = (style: ImageEditStyle): string =>
  style === "natural" ? NATURAL_IMAGE_PROMPT : EDITORIAL_IMAGE_PROMPT;

