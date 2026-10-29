/**
 * Smoke test: verifies API key + model id against the live Gemini API.
 * Usage: node scripts/test-gemini.js
 */
require("../env");

const { GoogleGenAI } = require("@google/genai");
const { resolveLlmModel } = require("../src/services/llm.service");

async function main() {
  const apiKey = (process.env.LLM_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Missing LLM_API_KEY in backend/.env");
    process.exit(1);
  }

  const ai = new GoogleGenAI({ apiKey, vertexai: false });
  const model = resolveLlmModel();

  console.log(`Testing model: ${model}`);
  const response = await ai.models.generateContent({
    model,
    contents: "Reply with exactly: RT-XIDS Gemini OK",
    config: {
      systemInstruction: "Reply with exactly the requested test phrase.",
      maxOutputTokens: 32,
    },
  });

  console.log("Response:", response.text?.trim());
  console.log("Gemini smoke test passed.");
}

main().catch((error) => {
  console.error("Gemini smoke test failed:", error.message || error);
  process.exit(1);
});
