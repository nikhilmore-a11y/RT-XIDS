/**
 * RT-XIDS orchestration server entry point.
 */

require("../env");

const { createServer } = require("./app");
const { PORT, ML_SERVICE_URL } = require("./config");
const { LLM_PROVIDER, LLM_MODEL } = require("./services/llm.service");

const server = createServer();

server.listen(PORT, () => {
  console.log(`RT-XIDS orchestration server listening on http://localhost:${PORT}`);
  console.log(`ML service target: ${ML_SERVICE_URL}`);
  console.log(`LLM provider: ${LLM_PROVIDER} (model: ${LLM_MODEL})`);
});
