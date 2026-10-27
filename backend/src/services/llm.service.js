/**
 * RT-XIDS LLM Explainability Layer (Google Gemini)
 * =================================================
 * Uses the official @google/genai SDK (Gemini Developer API).
 *
 * Environment (loaded from backend/.env via ../../env.js):
 *   LLM_PROVIDER — must be "gemini"
 *   LLM_MODEL    — e.g. gemini-flash-latest (see ListModels for your key)
 *   LLM_API_KEY  — Gemini API key (also accepts GEMINI_API_KEY)
 *   LLM_TIMEOUT_MS — optional, default 30000
 */

require("../../env");

const { GoogleGenAI } = require("@google/genai");

/** Current SDK-supported alias; resolves to an available Flash model. */
const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";

/** Secondary fallbacks if the configured model is unavailable. */
const MODEL_FALLBACK_CHAIN = [
  DEFAULT_GEMINI_MODEL,
  "gemini-2.5-flash",
];

const SYSTEM_INSTRUCTION =
  "You are a senior SOC analyst helping juniors interpret ML-based IDS alerts. " +
  "Respond in exactly two clear sentences without using raw numeric feature values.";

function readEnvTrim(name) {
  const value = process.env[name];
  if (value == null) return "";
  return String(value).trim();
}

function getLlmProvider() {
  return (readEnvTrim("LLM_PROVIDER") || "gemini").toLowerCase();
}

function getApiKey() {
  return readEnvTrim("LLM_API_KEY") || readEnvTrim("GEMINI_API_KEY");
}

const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 30_000;

/** @type {GoogleGenAI | null} */
let geminiClient = null;

/**
 * Resolve model id from env (CRLF-safe). Empty env → DEFAULT_GEMINI_MODEL.
 * @returns {string}
 */
function resolveLlmModel() {
  const configured = readEnvTrim("LLM_MODEL");
  return configured || DEFAULT_GEMINI_MODEL;
}

function getGeminiClient() {
  const apiKey = getApiKey().trim();
  if (!apiKey) {
    throw new Error("LLM_API_KEY is not configured.");
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey, vertexai: false });
  }
  return geminiClient;
}

/**
 * Build the user prompt from SHAP feature names (no numeric values).
 * @param {{ feature: string, contribution: number }[]} topFeatures
 */
function buildLlmPrompt(topFeatures) {
  const featureSummary = (topFeatures || [])
    .map((item) => item.feature)
    .filter(Boolean)
    .join(", ");

  const featuresClause = featureSummary
    ? `The most anomalous features were ${featureSummary}. `
    : "Several flow characteristics contributed to the attack score. ";

  return (
    "A network flow was classified as an attack. " +
    featuresClause +
    "Explain this alert simply to a junior security analyst in two sentences " +
    "without using the exact numerical values."
  );
}

/**
 * @param {unknown} error
 */
function isTimeoutError(error) {
  const message = String(error?.message || error).toLowerCase();
  return (
    error?.name === "AbortError" ||
    error?.name === "TimeoutError" ||
    error?.code === "ETIMEDOUT" ||
    message.includes("timed out") ||
    message.includes("timeout")
  );
}

/**
 * @param {unknown} error
 */
function isInvalidKeyError(error) {
  const message = String(error?.message || error).toLowerCase();
  const status = error?.status ?? error?.statusCode ?? error?.cause?.status;

  return (
    status === 401 ||
    status === 403 ||
    message.includes("api key not valid") ||
    message.includes("invalid api key") ||
    message.includes("permission denied") ||
    (message.includes("api key") && message.includes("invalid"))
  );
}

/**
 * @param {unknown} error
 */
function isModelNotFoundError(error) {
  const message = String(error?.message || error).toLowerCase();
  const status = error?.status ?? error?.statusCode ?? error?.cause?.status;

  return (
    status === 404 ||
    message.includes("is not found for api version") ||
    (message.includes("models/") && message.includes("not found"))
  );
}

/**
 * @param {unknown} error
 */
function fallbackExplanation(error) {
  if (isTimeoutError(error)) {
    return (
      "Automated explanation timed out. Prioritize investigation of the " +
      "highlighted flow characteristics listed in this alert."
    );
  }

  if (isInvalidKeyError(error)) {
    return (
      "Automated explanation unavailable (invalid or missing Gemini API key). " +
      "Review the SHAP feature rankings manually."
    );
  }

  if (isModelNotFoundError(error)) {
    return (
      "Automated explanation unavailable (configured Gemini model is retired or unavailable). " +
      "Set LLM_MODEL to a current id such as gemini-flash-latest."
    );
  }

  return (
    "Automated explanation could not be generated. Use the SHAP feature " +
    "rankings above to guide triage."
  );
}

/**
 * Call Gemini generateContent for one model id (systemInstruction in config per SDK docs).
 * @param {string} prompt
 * @param {string} modelId
 */
async function generateExplanationWithModel(prompt, modelId) {
  const ai = getGeminiClient();
  const trimmedModel = modelId.trim();

  const response = await ai.models.generateContent({
    model: trimmedModel,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      temperature: 0.4,
      maxOutputTokens: 180,
      abortSignal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty explanation.");
  }
  return text;
}

/**
 * Try configured model, then known-good fallbacks when Google returns model 404.
 * @param {string} prompt
 */
async function explainWithGemini(prompt) {
  const configuredModel = resolveLlmModel();
  const modelCandidates = [
    configuredModel,
    ...MODEL_FALLBACK_CHAIN.filter((m) => m !== configuredModel),
  ];

  let lastError = null;

  for (const modelId of modelCandidates) {
    try {
      return await generateExplanationWithModel(prompt, modelId);
    } catch (error) {
      lastError = error;
      if (isModelNotFoundError(error)) {
        console.warn(
          `[LLM] Model "${modelId}" unavailable (404). Trying next fallback...`
        );
        continue;
      }
      throw error;
    }
  }

  throw lastError || new Error("No Gemini model candidates succeeded.");
}

/**
 * Fetch a human-readable attack explanation. Never throws.
 * @param {{ feature: string, contribution: number }[]} topFeatures
 * @returns {Promise<string>}
 */
async function fetchLlmExplanation(topFeatures) {
  const provider = getLlmProvider();

  if (provider !== "gemini") {
    console.error(
      `[LLM] Unsupported LLM_PROVIDER "${provider}". Set LLM_PROVIDER=gemini.`
    );
    return (
      "Automated explanation unavailable (only Gemini is configured for this project). " +
      "Review the listed anomalous features manually."
    );
  }

  if (!getApiKey()) {
    return (
      "LLM explanation unavailable (LLM_API_KEY not configured). " +
      "Review the listed anomalous features manually."
    );
  }

  const prompt = buildLlmPrompt(topFeatures);

  try {
    return await explainWithGemini(prompt);
  } catch (error) {
    console.error("[LLM] Gemini explanation failed:", error?.message || error);
    return fallbackExplanation(error);
  }
}

module.exports = {
  fetchLlmExplanation,
  buildLlmPrompt,
  resolveLlmModel,
  get LLM_PROVIDER() {
    return getLlmProvider();
  },
  get LLM_MODEL() {
    return resolveLlmModel();
  },
};
