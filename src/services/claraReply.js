/**
 * Pure rendering policy for a single Clara reply attempt.
 *
 * Kept free of React and of the OpenAI SDK so the "which one message do we
 * show?" decision can be unit-tested in plain Node (scripts/test-claraReply.mjs)
 * and so there is exactly one place that decides whether a missing-key warning,
 * a real reply, or an error message is appended.
 *
 * Exactly one decision is returned per send: a successful response can never
 * also be classified as a missing-key warning.
 */

export const SETUP_CONTEXT = "setup";

/**
 * @param {object} params
 * @param {boolean} params.configured - Whether an OpenAI API key is present.
 * @param {{ success?: boolean, error?: string, text?: string } | undefined} params.response
 *   Structured result from aiService.getAIResponse (undefined when the service
 *   was never called because no key exists).
 * @param {boolean} [params.setupShown] - Whether the full setup guidance was
 *   already shown in this conversation.
 * @param {string} [params.setupText] - Full first-run configuration message.
 * @param {string} [params.missingKeyText] - Short reminder used after the full
 *   message has already been shown.
 * @returns {{ kind: "reply" | "setup" | "error", text: string, stream: boolean, setupShown: boolean }}
 */
export function resolveClaraReply({
  configured,
  response,
  setupShown = false,
  setupText = "",
  missingKeyText = "",
}) {
  // A real reply is shown only when the request was actually made and succeeded.
  if (configured && response?.success) {
    return { kind: "reply", text: response.text, stream: true, setupShown };
  }

  // No key means no request was made, so there is no real answer to pair with
  // the warning. Show the configuration guidance and nothing else.
  const missingKey = !configured || response?.error === "API_KEY_MISSING";
  if (missingKey) {
    return {
      kind: "setup",
      text: setupShown ? missingKeyText : setupText,
      stream: false,
      setupShown: true,
    };
  }

  // Genuine request failure: surface the honest error message.
  return {
    kind: "error",
    text: response?.text || "Something went wrong. Please try again.",
    stream: false,
    setupShown,
  };
}
