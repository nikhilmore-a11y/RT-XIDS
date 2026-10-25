/**
 * Load backend/.env regardless of the process working directory.
 * Import/require this module before reading any process.env values.
 */
const path = require("path");
const dotenv = require("dotenv");

const envPath = path.join(__dirname, ".env");
dotenv.config({ path: envPath });

module.exports = { envPath };
