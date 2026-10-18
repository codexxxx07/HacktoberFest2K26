/**
 * Offline verification for the Clara chat reply lifecycle.
 *
 * Run: node scripts/test-claraReply.mjs   (or: npm run test:chat)
 *
 * Covers the pure decision logic in src/services/claraReply.js and the
 * single-flight guard in src/services/submitGate.js. No React, no network, and
 * no API key required. The warning/error text is injected here (sentinels), so
 * this never depends on or exposes a real key.
 */
import { resolveClaraReply, SETUP_CONTEXT } from "../src/services/claraReply.js";
import { createSubmitGate } from "../src/services/submitGate.js";

let results = 0;
let failures = 0;
function check(name, cond, extra = "") {
  results += 1;
  if (cond) console.log(`PASS  ${name}`);
  else {
    failures += 1;
    console.log(`FAIL  ${name}${extra ? ` :: ${extra}` : ""}`);
  }
}

const FULL_SETUP = "FULL SETUP :: add VITE_OPENAI_API_KEY to .env.local";
const SHORT_REMINDER = "SHORT REMINDER :: Clara needs an OpenAI API key.";
const base = { setupText: FULL_SETUP, missingKeyText: SHORT_REMINDER };

// 1. Missing API key, first message: full setup guidance, no fabricated reply.
const missing = resolveClaraReply({
  ...base,
  configured: false,
  response: { success: false, error: "API_KEY_MISSING", text: SHORT_REMINDER },
  setupShown: false,
});
check("missing key -> setup guidance", missing.kind === "setup", JSON.stringify(missing));
check("missing key -> full setup text first time", missing.text === FULL_SETUP, missing.text);
check("missing key -> not streamed as a reply", missing.stream === false);
check("missing key -> not classified as a reply", missing.kind !== "reply");
check("missing key -> marks setup as shown", missing.setupShown === true);
check("missing key -> setup context constant", SETUP_CONTEXT === "setup");

// 2. Missing key, later message: short reminder, still no fabricated reply.
const missingAgain = resolveClaraReply({
  ...base,
  configured: false,
  response: { success: false, error: "API_KEY_MISSING", text: SHORT_REMINDER },
  setupShown: true,
});
check("missing key again -> short reminder", missingAgain.kind === "setup" && missingAgain.text === SHORT_REMINDER, JSON.stringify(missingAgain));
check("missing key again -> still not a reply", missingAgain.kind !== "reply");

// 3. Configured key + successful response: only the real reply, never a warning.
const ok = resolveClaraReply({
  ...base,
  configured: true,
  response: { success: true, text: "Hello! I am Clara." },
  setupShown: false,
});
check("success -> reply, exactly one", ok.kind === "reply", JSON.stringify(ok));
check("success -> uses real response text", ok.text === "Hello! I am Clara.", ok.text);
check("success -> streamed", ok.stream === true);
check("success -> missing-key warning NOT shown", ok.kind !== "setup" && ok.text !== FULL_SETUP && ok.text !== SHORT_REMINDER);
check("success -> reports setup state unchanged", ok.setupShown === false);

// 4. Successful response after an earlier warning: no warning is re-added.
const okAfterSetup = resolveClaraReply({
  ...base,
  configured: true,
  response: { success: true, text: "Yes, you have a walk at 5 PM." },
  setupShown: true,
});
check("success after setup -> reply", okAfterSetup.kind === "reply", JSON.stringify(okAfterSetup));
check("success after setup -> warning not re-shown", okAfterSetup.text !== FULL_SETUP && okAfterSetup.text !== SHORT_REMINDER);

// 5. Genuine request failure: error message, not a configuration warning.
const failed = resolveClaraReply({
  ...base,
  configured: true,
  response: { success: false, error: "NETWORK_ERROR", text: "Could not connect to OpenAI." },
  setupShown: false,
});
check("network failure -> error", failed.kind === "error", JSON.stringify(failed));
check("network failure -> uses error text", failed.text === "Could not connect to OpenAI.", failed.text);
check("network failure -> not a setup warning", failed.kind !== "setup");

const invalid = resolveClaraReply({
  ...base,
  configured: true,
  response: { success: false, error: "INVALID_KEY", text: "API key invalid." },
  setupShown: false,
});
check("401 invalid key -> error not warning", invalid.kind === "error" && invalid.kind !== "setup", JSON.stringify(invalid));

const noText = resolveClaraReply({
  ...base,
  configured: true,
  response: { success: false, error: "UNKNOWN_ERROR" },
  setupShown: false,
});
check("failure without text -> generic message", noText.kind === "error" && noText.text.length > 0, JSON.stringify(noText));

// 6. Rapid repeated submissions are blocked until the in-flight send releases.
const gate = createSubmitGate();
check("gate starts free", gate.isBusy() === false);
check("first submit enters", gate.tryEnter() === true);
check("second rapid submit blocked", gate.tryEnter() === false);
check("third rapid submit blocked", gate.tryEnter() === false);
check("gate reports busy", gate.isBusy() === true);
gate.release();
check("gate released after completion", gate.isBusy() === false);
check("submit allowed again after release", gate.tryEnter() === true);

console.log(`\n${results - failures}/${results} checks passed`);
if (failures > 0) process.exit(1);
