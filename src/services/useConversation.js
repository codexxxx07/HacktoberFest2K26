import { useCallback, useEffect, useRef, useState } from "react";
import { buildGreeting, genId, nowTime, pick, SIM_VOICE_POOL } from "./chat";
import { resolveClaraReply, SETUP_CONTEXT } from "./claraReply";
import { createSubmitGate } from "./submitGate";

export default function useConversation({ user, memories, routine, reminders, games, supportNetwork, currentTime }) {
  const [messages, setMessages] = useState(() => buildGreeting(user, currentTime));
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [streamingId, setStreamingId] = useState(null);
  const [voiceState, setVoiceState] = useState("idle");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [aiContext, setAiContext] = useState("greeting");

  const endRef = useRef(null);
  const recRef = useRef(null);
  const simTimerRef = useRef(null);
  const transcriptRef = useRef("");
  const doneRef = useRef(false);
  const dataRef = useRef({});
  const aiContextRef = useRef("greeting");
  const inputRef = useRef("");
  const thinkingRef = useRef(false);
  const voiceRef = useRef("idle");

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    thinkingRef.current = thinking;
  }, [thinking]);

  useEffect(() => {
    voiceRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    aiContextRef.current = aiContext;
  }, [aiContext]);

  useEffect(() => {
    dataRef.current = { user, memories, routine, reminders, games, supportNetwork, currentTime };
  }, [user, memories, routine, reminders, games, supportNetwork, currentTime]);

  const initialNameRef = useRef("");
  const messagesRef = useRef([]);
  const sessionRef = useRef(0);
  // Single-flight guard (see submitGate.js): blocks duplicate sends before the
  // `thinking` state has had a chance to update.
  const gateRef = useRef(null);
  if (gateRef.current == null) {
    gateRef.current = createSubmitGate();
  }
  // Tracks whether the full configuration warning was already shown in this
  // conversation. A ref (not messagesRef) avoids reading lagging React state.
  const setupShownRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    const name = user && user.name;
    if (!name) return;
    if (initialNameRef.current === name) return;
    initialNameRef.current = name;
    const pristine = messagesRef.current.length >= 2 && messagesRef.current.every((message) => message.role === "ai");
    if (pristine) {
      setMessages(buildGreeting(user, currentTime));
      aiContextRef.current = "greeting";
      setAiContext("greeting");
      setupShownRef.current = false;
    }
  }, [user, currentTime]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking, voiceState, streamingId]);

  useEffect(
    () => () => {
      window.clearTimeout(simTimerRef.current);
      if (recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          /* noop */
        }
      }
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );

  const reply = useCallback(async (text) => {
    if (thinkingRef.current || !gateRef.current.tryEnter()) return;
    setThinking(true);

    // Requests started before a chat reset must not write into the new conversation
    const session = sessionRef.current;

    // aiService (and the OpenAI SDK with it) is imported lazily so the SDK is
    // only downloaded when a chat message is actually sent. If the chunk fails
    // to load we must release the busy state or the chat would be stuck.
    let aiService;
    try {
      aiService = await import("./aiService");
    } catch (importError) {
      gateRef.current.release();
      if (session === sessionRef.current) {
        setThinking(false);
        setVoiceState("idle");
        console.error("Clara service failed to load:", importError?.message || importError);
        setMessages((prev) => [
          ...prev,
          {
            id: genId("a"),
            role: "ai",
            text: "Something went wrong. Please try again.",
            time: nowTime(),
            actions: [],
            chips: [],
            context: aiContextRef.current,
            stream: false,
          },
        ]);
      }
      return;
    }
    const { getAIResponse, isConfigured, getSetupMessage } = aiService;

    try {
      const conversationHistory = messagesRef.current.map((msg) => ({
        role: msg.role,
        text: msg.text,
        context: msg.context,
      }));

      const data = { ...dataRef.current, aiContext: aiContextRef.current };
      // getAIResponse is the single source of truth for the API-key check. It
      // returns API_KEY_MISSING (without a network call) when no key exists and
      // a structured success/error result otherwise. Routing every send through
      // it is what prevents the old "warning AND a fabricated answer" double
      // message, which came from a separate no-key fallback branch in this hook.
      const response = await getAIResponse(text, data, conversationHistory);

      if (session !== sessionRef.current) return;

      const decision = resolveClaraReply({
        configured: isConfigured(),
        response,
        setupShown: setupShownRef.current,
        setupText: getSetupMessage(),
        missingKeyText: response.text,
      });

      if (decision.kind === "setup") setupShownRef.current = true;

      const id = genId("a");
      setMessages((prev) => [
        ...prev,
        {
          id,
          role: "ai",
          text: decision.text,
          time: nowTime(),
          actions: [],
          chips: [],
          context: decision.kind === "setup" ? SETUP_CONTEXT : aiContextRef.current,
          stream: decision.stream,
        },
      ]);
      if (decision.stream) setStreamingId(id);
    } catch (error) {
      if (session !== sessionRef.current) return;
      // Never fabricate a reply on an unexpected error.
      console.error("Clara reply failed:", error?.message || error);
      setMessages((prev) => [
        ...prev,
        {
          id: genId("a"),
          role: "ai",
          text: "Something went wrong. Please try again.",
          time: nowTime(),
          actions: [],
          chips: [],
          context: aiContextRef.current,
          stream: false,
        },
      ]);
    } finally {
      // Always release the busy/loading state, whatever the outcome.
      gateRef.current.release();
      if (session === sessionRef.current) {
        setThinking(false);
        setVoiceState("idle");
      }
    }
  }, []);

  const submit = useCallback(
    (content) => {
      // The gate is entered synchronously by reply(), so a rapid double-click
      // or Enter press cannot append the same user message twice while the
      // `thinking` state is still stale.
      if (thinkingRef.current || gateRef.current.isBusy()) return;
      const value = (content === undefined ? inputRef.current : content).trim();
      if (!value) return;
      setInput("");
      setMessages((prev) => [...prev, { id: genId("u"), role: "user", text: value, time: nowTime() }]);
      reply(value);
    },
    [reply]
  );

  const finishVoice = useCallback(
    (raw) => {
      if (doneRef.current) return;
      doneRef.current = true;
      window.clearTimeout(simTimerRef.current);
      const transcript = (raw || "").trim() || pick(SIM_VOICE_POOL);
      transcriptRef.current = transcript;
      setVoiceTranscript(transcript);
      setVoiceState("processing");
      setMessages((prev) => [...prev, { id: genId("u"), role: "user", text: transcript, time: nowTime() }]);
      reply(transcript);
    },
    [reply]
  );

  const scheduleSimulated = useCallback(() => {
    simTimerRef.current = window.setTimeout(() => {
      finishVoice(pick(SIM_VOICE_POOL));
    }, 2400 + Math.random() * 1400);
  }, [finishVoice]);

  const startVoice = useCallback(() => {
    if (thinkingRef.current) return;
    setInput("");
    setVoiceTranscript("");
    transcriptRef.current = "";
    doneRef.current = false;
    setVoiceState("listening");

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (typeof SpeechRecognition === "undefined") {
      scheduleSimulated();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "en-IN";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
        }
        transcriptRef.current = transcript;
        setVoiceTranscript(transcript);
      };

      recognition.onend = () => {
        recRef.current = null;
        if (!doneRef.current) finishVoice(transcriptRef.current);
      };

      recognition.onerror = () => {
        recRef.current = null;
        if (!doneRef.current) finishVoice(transcriptRef.current);
      };

      recRef.current = recognition;
      try {
        recognition.start();
      } catch {
        finishVoice("");
      }
    } catch {
      scheduleSimulated();
    }
  }, [finishVoice, scheduleSimulated]);

  const stopVoice = useCallback(() => {
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        /* noop */
      }
    }
    window.clearTimeout(simTimerRef.current);
    if (!doneRef.current) finishVoice(transcriptRef.current);
  }, [finishVoice]);

  const toggleVoice = useCallback(() => {
    if (voiceRef.current === "listening") stopVoice();
    else startVoice();
  }, [stopVoice, startVoice]);

  const handleStreamDone = useCallback((id) => {
    setStreamingId((current) => (current === id ? null : current));
    setMessages((prev) => prev.map((message) => (message.id === id ? { ...message, stream: false } : message)));
  }, []);

  const resetChat = useCallback(() => {
    sessionRef.current += 1;
    gateRef.current.release();
    setupShownRef.current = false;
    setMessages(buildGreeting(user, currentTime));
    setAiContext("greeting");
    aiContextRef.current = "greeting";
    setStreamingId(null);
    setThinking(false);
    doneRef.current = false;
    window.clearTimeout(simTimerRef.current);
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        /* noop */
      }
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setVoiceState("idle");
  }, [user, currentTime]);

  const handleAction = useCallback(
    (action) => {
      if (action.sendText) submit(action.sendText);
      else submit(action.label);
    },
    [submit]
  );

  const handleChip = useCallback((chip) => submit(chip.label), [submit]);

  const statusText =
    voiceState === "listening"
      ? "chat.statusListening"
      : voiceState === "processing"
        ? "chat.statusWorking"
        : thinking
          ? "chat.statusThinking"
          : "chat.statusReady";

  return {
    messages,
    input,
    setInput,
    thinking,
    streamingId,
    voiceState,
    voiceTranscript,
    aiContext,
    statusText,
    endRef,
    submit,
    toggleVoice,
    stopVoice,
    handleStreamDone,
    resetChat,
    handleAction,
    handleChip,
  };
}