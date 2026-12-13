"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatLanguage } from "@/lib/chat/types";

type SpeakOptions = { rate: number; onWord?: (charIndex: number) => void; onEnd?: () => void };

const PREFERRED: Record<string, string[]> = {
  hi: ["hi-IN", "hi"],
  // Hinglish is Hindi written in Latin script: an Indian English voice reads it most naturally.
  hinglish: ["en-IN", "hi-IN", "en"],
  en: ["en-IN", "en-GB", "en-US", "en"],
};

function pickVoice(voices: SpeechSynthesisVoice[], language: ChatLanguage): SpeechSynthesisVoice | null {
  for (const prefix of PREFERRED[language] ?? PREFERRED.en) {
    const matches = voices.filter((voice) => voice.lang.replace("_", "-").toLowerCase().startsWith(prefix.toLowerCase()));
    // Prefer the higher-quality network voices browsers ship ("Google …", "Microsoft … Online").
    const best = matches.find((voice) => /google|online|natural/i.test(voice.name)) ?? matches[0];
    if (best) return best;
  }
  return null;
}

/**
 * Narration through the browser's own speech engine: no audio files, works offline once voices are installed.
 * Speaking is optional and the explainer never depends on it (captions always carry the words).
 */
export function useNarration(language: ChatLanguage) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const token = useRef(0);

  useEffect(() => {
    if (!supported) return;
    const load = () => setVoice(pickVoice(window.speechSynthesis.getVoices(), language));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [supported, language]);

  const stop = useCallback(() => {
    token.current += 1;
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  /** Speaks `text`; callbacks from an utterance that was stopped or replaced are ignored. */
  const speak = useCallback((text: string, { rate, onWord, onEnd }: SpeakOptions) => {
    if (!supported || !text.trim()) {
      onEnd?.();
      return;
    }
    stop();
    const current = token.current;
    const utterance = new SpeechSynthesisUtterance(text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? (language === "hi" ? "hi-IN" : "en-IN");
    utterance.rate = Math.min(2, Math.max(0.5, rate * 0.98));
    utterance.onboundary = (event) => {
      if (current === token.current && event.name === "word") onWord?.(event.charIndex);
    };
    const finish = () => {
      if (current === token.current) onEnd?.();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }, [supported, voice, language, stop]);

  useEffect(() => stop, [stop]);

  return { supported, speak, stop, voiceName: voice?.name ?? null };
}
