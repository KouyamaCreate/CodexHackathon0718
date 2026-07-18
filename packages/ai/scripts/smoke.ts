import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AzureAiProvider } from "../src/client.ts";
import { loadAzureAiConfig } from "../src/config.ts";
import { AzureAiError } from "../src/errors.ts";

const parseVars = (content: string): Record<string, string> => {
  const values: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
};

const args = process.argv.slice(2);
const varsPath = resolve(
  args.find((argument) => !argument.startsWith("--")) ?? "../../.dev.vars",
);
const environment = {
  ...process.env,
  ...parseVars(readFileSync(varsPath, "utf8")),
};

try {
  const config = loadAzureAiConfig(environment);
  const provider = new AzureAiProvider(config);
  const health = await provider.healthCheck();
  console.log(
    JSON.stringify(
      {
        text: {
          ok: health.text.ok,
          deployment: health.text.deployment,
          requestId: health.text.requestId ?? null,
        },
        image: health.image,
        webSearchTool: health.webSearchTool,
      },
      null,
      2,
    ),
  );

  if (args.includes("--web")) {
    const web = await provider.checkWebSearch();
    console.log(
      JSON.stringify(
        {
          webSearch: {
            ok: web.ok,
            usedTool: web.usedTool,
            citationCount: web.citationCount,
            requestId: web.requestId ?? null,
          },
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  if (error instanceof AzureAiError) {
    console.error(
      JSON.stringify({
        ok: false,
        code: error.code,
        status: error.status ?? null,
        retryable: error.retryable,
        requestId: error.requestId ?? null,
        message: error.message,
      }),
    );
  } else if (error instanceof Error) {
    console.error(
      JSON.stringify({
        ok: false,
        code: "CONFIGURATION_ERROR",
        message: error.message,
      }),
    );
  } else {
    console.error(
      JSON.stringify({ ok: false, code: "UNKNOWN", message: "Unknown error" }),
    );
  }
  process.exitCode = 1;
}

