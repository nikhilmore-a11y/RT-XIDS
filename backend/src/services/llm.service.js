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

function isQuotaExceededError(error) {
  const message = String(error?.message || error).toLowerCase();
  const status = error?.status ?? error?.statusCode ?? error?.code;
  return (
    status === 429 ||
    message.includes("quota") ||
    message.includes("resource_exhausted") ||
    message.includes("rate-limits")
  );
}

/**
 * In-memory cache to save API quota for repeated attack profiles.
 * @type {Map<string, string>}
 */
const explanationCache = new Map();

const FEATURE_EXPLANATION_RULES = [
  {
    match: (name) =>
      name.includes("segment") ||
      name.includes("packet length") ||
      name.includes("packet size") ||
      name.includes("min_seg_size"),
    templates: [
      (primary, secondary) =>
        `The classifier flagged this flow primarily due to anomalous ${primary} alongside ${secondary}. ` +
        `Uniform or skewed packet and segment sizes commonly indicate automated volumetric DDoS traffic rather than normal application payloads.`,
      (primary, secondary) =>
        `Irregular payload sizing captured by ${primary} and ${secondary} pushed this flow into the attack class. ` +
        `Analysts should inspect the target service for automated HTTP or TCP flood tools generating repetitive packet dimensions.`,
    ],
  },
  {
    match: (name) =>
      name.includes("init_win") ||
      name.includes("win_bytes") ||
      name.includes("header length"),
    templates: [
      (primary, secondary) =>
        `Unusual TCP stack behavior in ${primary}, combined with ${secondary}, strongly contributed to this attack alert. ` +
        `Crafted initial window sizes and header patterns often point to automated flood generators or non-standard TCP handshake behavior.`,
      (primary, secondary) =>
        `This flow exhibited atypical ${primary} values paired with ${secondary}, deviating from standard OS network stacks. ` +
        `Verify connection state tables on the destination host for signs of half-open connections or scripted traffic tools.`,
    ],
  },
  {
    match: (name) =>
      name.includes("iat") ||
      name.includes("flow duration") ||
      name.includes("active") ||
      name.includes("idle"),
    templates: [
      (primary, secondary) =>
        `Abnormal packet timing in ${primary} alongside ${secondary} drove the intrusion detection score. ` +
        `Machine-paced inter-arrival intervals and irregular burst durations are characteristic of scripted flooding bots or connection-holding attacks.`,
      (primary, secondary) =>
        `The alert was triggered by irregular temporal behavior in ${primary} and ${secondary} that differs from organic user sessions. ` +
        `Check whether the target host is experiencing high-frequency automated bursts or prolonged resource-holding connections.`,
    ],
  },
  {
    match: (name) =>
      name.includes("packets/s") ||
      name.includes("bytes/s") ||
      name.includes("subflow") ||
      name.includes("total fwd") ||
      name.includes("total backward") ||
      name.includes("total length") ||
      name.includes("act_data_pkt") ||
      name.includes("down/up ratio"),
    templates: [
      (primary, secondary) =>
        `Excessive or asymmetric traffic volume reflected in ${primary} and ${secondary} caused this flow to be classified as malicious. ` +
        `High packet rates and skewed directional byte counts are hallmark indicators of volumetric denial-of-service activity.`,
      (primary, secondary) =>
        `This connection showed abnormal flow intensity across ${primary} and ${secondary}, diverging from normal baseline throughput. ` +
        `Prioritize checking destination bandwidth utilization and consider rate-limiting the originating source.`,
    ],
  },
  {
    match: (name) => name.includes("flag"),
    templates: [
      (primary, secondary) =>
        `Anomalous TCP flag distributions in ${primary}, paired with ${secondary}, triggered this intrusion alert. ` +
        `Unusual flag combinations or repetitive control-flag bursts often indicate state-exhaustion floods or aggressive probing.`,
      (primary, secondary) =>
        `The classifier detected suspicious control-plane signaling via ${primary} and ${secondary}. ` +
        `Review firewall and socket logs on the receiving endpoint to rule out flag-based flood attempts or abnormal session resets.`,
    ],
  },
  {
    match: (name) => name.includes("destination port"),
    templates: [
      (primary, secondary) =>
        `Targeted traffic toward ${primary} combined with anomalous ${secondary} led the model to flag this flow as an attack. ` +
        `Verify whether the exposed service on this port is under a concentrated flood or unauthorized probing attempt.`,
      (primary, secondary) =>
        `The model identified suspicious activity centered on ${primary} alongside unusual ${secondary} behavior. ` +
        `Confirm that the destination port is protected by appropriate rate limits or access controls against automated traffic.`,
    ],
  },
];

const DEFAULT_EXPLANATION_TEMPLATES = [
  (primary, secondary) =>
    `The intrusion model flagged this flow based on combined anomalies in ${primary} and ${secondary}. ` +
    `Because these flow statistics diverge sharply from benign baselines, triage the source and destination hosts for potential DDoS or scanning activity.`,
  (primary, secondary) =>
    `Elevated anomaly contributions from ${primary} and ${secondary} pushed this connection above the attack threshold. ` +
    `Inspect recent traffic to the same destination to determine whether this is part of a coordinated flood.`,
];

function pickTemplateIndex(seedText, length) {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return hash % length;
}

/**
 * Generate a domain-accurate 2-sentence fallback when LLM is unavailable or quota-limited.
 * @param {{ feature: string, contribution: number }[]} topFeatures
 */
function generateHeuristicExplanation(topFeatures) {
  const validFeatures = (topFeatures || []).filter((f) => f && f.feature);
  const primaryObj =
    validFeatures.find((f) => Number(f.contribution) > 0) || validFeatures[0];
  const primary = primaryObj?.feature || "flow characteristics";
  const secondaryObj = validFeatures.find((f) => f.feature !== primary);
  const secondary = secondaryObj?.feature || "overall flow behavior";

  const normalizedPrimary = primary.toLowerCase();
  const matchedRule = FEATURE_EXPLANATION_RULES.find((rule) =>
    rule.match(normalizedPrimary)
  );
  const templates = matchedRule
    ? matchedRule.templates
    : DEFAULT_EXPLANATION_TEMPLATES;
  const idx = pickTemplateIndex(`${primary}|${secondary}`, templates.length);

  return templates[idx](primary, secondary);
}

/**
 * @param {unknown} error
 * @param {{ feature: string, contribution: number }[]} topFeatures
 */
function fallbackExplanation(error, topFeatures = []) {
  if (isQuotaExceededError(error)) {
    console.warn("[LLM] Gemini Free Tier quota exceeded (429). Utilizing intelligent domain heuristic fallback.");
    return generateHeuristicExplanation(topFeatures);
  }

  if (isTimeoutError(error)) {
    return generateHeuristicExplanation(topFeatures);
  }

  if (isInvalidKeyError(error)) {
    return generateHeuristicExplanation(topFeatures);
  }

  if (isModelNotFoundError(error)) {
    return generateHeuristicExplanation(topFeatures);
  }

  return generateHeuristicExplanation(topFeatures);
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
    return generateHeuristicExplanation(topFeatures);
  }

  if (!getApiKey()) {
    return generateHeuristicExplanation(topFeatures);
  }

  const cacheKey = (topFeatures || []).map((f) => f.feature).sort().join("|");
  if (cacheKey && explanationCache.has(cacheKey)) {
    return explanationCache.get(cacheKey);
  }

  const prompt = buildLlmPrompt(topFeatures);

  try {
    const text = await explainWithGemini(prompt);
    if (cacheKey && text) {
      explanationCache.set(cacheKey, text);
    }
    return text;
  } catch (error) {
    console.error("[LLM] Gemini explanation failed:", error?.message || error);
    const fallbackText = fallbackExplanation(error, topFeatures);
    if (cacheKey && fallbackText) {
      explanationCache.set(cacheKey, fallbackText);
    }
    return fallbackText;
  }
}

module.exports = {
  fetchLlmExplanation,
  generateHeuristicExplanation,
  buildLlmPrompt,
  resolveLlmModel,
  get LLM_PROVIDER() {
    return getLlmProvider();
  },
  get LLM_MODEL() {
    return resolveLlmModel();
  },
};
