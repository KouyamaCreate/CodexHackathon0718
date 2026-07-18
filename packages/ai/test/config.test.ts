import assert from "node:assert/strict";
import test from "node:test";
import { loadAzureAiConfig } from "../src/config.ts";

test("loads the legacy text deployment alias without exposing secrets", () => {
  const config = loadAzureAiConfig({
    AZURE_OPENAI_ENDPOINT:
      "https://example-resource.openai.azure.com/openai/v1/",
    AZURE_OPENAI_API_KEY: "secret-value",
    AZURE_OPENAI_DEPLOYMENT: "gpt-5.6-terra-demo",
  });

  assert.equal(config.endpoint, "https://example-resource.openai.azure.com");
  assert.equal(config.textDeployment, "gpt-5.6-terra-demo");
  assert.equal(config.webSearchTool, "web_search");
  assert.equal(config.timeoutMs, 45_000);
  assert.equal(config.maxRetries, 1);
  assert.equal(config.imageDeployment, undefined);
});

test("rejects non-HTTPS endpoints", () => {
  assert.throws(
    () =>
      loadAzureAiConfig({
        AZURE_OPENAI_ENDPOINT: "http://example.test",
        AZURE_OPENAI_API_KEY: "secret",
        AZURE_OPENAI_TEXT_DEPLOYMENT: "deployment",
      }),
    /must use HTTPS/,
  );
});

test("accepts the preview web search tool as an explicit fallback", () => {
  const config = loadAzureAiConfig({
    AZURE_OPENAI_ENDPOINT: "https://example.test",
    AZURE_OPENAI_API_KEY: "secret",
    AZURE_OPENAI_TEXT_DEPLOYMENT: "deployment",
    AZURE_WEB_SEARCH_TOOL: "web_search_preview",
    AZURE_OPENAI_IMAGE_DEPLOYMENT: "image-deployment",
  });

  assert.equal(config.webSearchTool, "web_search_preview");
  assert.equal(config.imageDeployment, "image-deployment");
});

