import { readFileSync, writeFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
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
const optionValue = (name: string): string | undefined => {
  const prefix = `${name}=`;
  return args.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
};

const varsPath = resolve(
  args.find((argument) => !argument.startsWith("--")) ?? "../../.dev.vars",
);
const environment = {
  ...process.env,
  ...parseVars(readFileSync(varsPath, "utf8")),
};
const textDeployment = optionValue("--text-deployment");
const imageDeployment = optionValue("--image-deployment");
if (textDeployment) {
  environment.AZURE_OPENAI_TEXT_DEPLOYMENT = textDeployment;
}
if (imageDeployment) {
  environment.AZURE_OPENAI_IMAGE_DEPLOYMENT = imageDeployment;
}

const imageMimeType = (path: string): string => {
  switch (extname(path).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    default:
      return "image/png";
  }
};

const imageDataUri = (path: string): string => {
  const bytes = readFileSync(path);
  return `data:${imageMimeType(path)};base64,${bytes.toString("base64")}`;
};

const imageEditResult = async (
  response: Response,
  outputPath: string | undefined,
): Promise<{ imageCount: number; savedTo?: string }> => {
  const body = (await response.json()) as {
    data?: Array<{ b64_json?: unknown }>;
  };
  const images = Array.isArray(body.data)
    ? body.data.filter((item) => typeof item.b64_json === "string")
    : [];
  if (images.length < 1) {
    throw new Error("Azure Image API returned no base64 image");
  }
  if (!outputPath) {
    return { imageCount: images.length };
  }
  const resolvedOutput = resolve(outputPath);
  writeFileSync(
    resolvedOutput,
    Buffer.from(images[0]!.b64_json as string, "base64"),
  );
  return { imageCount: images.length, savedTo: resolvedOutput };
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

  const analyzeImagePath = optionValue("--analyze-image");
  if (analyzeImagePath) {
    const resolvedImage = resolve(analyzeImagePath);
    const analysis = await provider.analyzeMeal({
      imageUrl: imageDataUri(resolvedImage),
      locale: "ja-JP",
      detail: "low",
      context: "Connection smoke test. Describe only visible food.",
    });
    console.log(
      JSON.stringify(
        {
          mealAnalysis: {
            ok: true,
            source: basename(resolvedImage),
            mealTitle: analysis.mealTitle,
            itemCount: analysis.items.length,
            overallConfidence: analysis.overallConfidence,
          },
        },
        null,
        2,
      ),
    );
  }

  const editImagePath = optionValue("--edit-image");
  if (editImagePath) {
    const resolvedImage = resolve(editImagePath);
    const bytes = readFileSync(resolvedImage);
    const response = await provider.proxyImageEdit({
      image: new Blob([new Uint8Array(bytes)], {
        type: imageMimeType(resolvedImage),
      }),
      filename: basename(resolvedImage),
      style: "natural",
      quality: "low",
      size: "1024x1024",
    });
    const result = await imageEditResult(
      response,
      optionValue("--image-output"),
    );
    console.log(
      JSON.stringify(
        {
          imageEdit: {
            ok: true,
            deployment: config.imageDeployment,
            source: basename(resolvedImage),
            ...result,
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
