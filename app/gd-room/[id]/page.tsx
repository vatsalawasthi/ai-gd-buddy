"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Clock,
  StopCircle,
  Sparkles,
  Users,
  AlertCircle,
  CheckCircle2,
  Brain,
  MessageSquare,
  CornerDownLeft,
} from "lucide-react";
import { formatTime } from "@/lib/utils";

export default function GDRoomPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.id as string;

  const [session, setSession] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState("");

  // Turn & Active Speaker State
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [isAiResponding, setIsAiResponding] = useState(false);
  const [aiStatus, setAiStatus] = useState<{
    configured: boolean;
    activeModel?: string | null;
    lastError?: string | null;
  } | null>(null);

  // Timer State
  const [remainingSeconds, setRemainingSeconds] = useState<number>(600);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  // Audio / Speech State
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [autoFlow, setAutoFlow] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speakingMessageKey, setSpeakingMessageKey] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingMode, setRecordingMode] = useState<"speech" | "audio">("speech");
  const [interimText, setInterimText] = useState("");
  const [speechSupported, setSpeechSupported] = useState(true);
  const [userInput, setUserInput] = useState("");
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interimTextRef = useRef("");
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const isMutedRef = useRef(false);
  const volumeRef = useRef(1);
  const autoFlowRef = useRef(true);
  const isSpeakingRef = useRef(false);
  const isRecordingRef = useRef(false);
  const isAiRespondingRef = useRef(false);
  const userInputRef = useRef("");
  const remainingSecondsRef = useRef(600);
  const evaluatingRef = useRef(false);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechSessionRef = useRef(0);
  const speechTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplayWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunkWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoTurnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSpeechRef = useRef<{ text: string; speakerId?: string; messageKey?: string; autoAdvanceAfter?: boolean } | null>(null);

  // Sync audio & discussion state refs
  useEffect(() => {
    isMutedRef.current = isMuted;
    if (activeAudioRef.current) {
      activeAudioRef.current.volume = isMuted ? 0 : volumeRef.current;
    }
  }, [isMuted]);

  useEffect(() => {
    autoFlowRef.current = autoFlow;
  }, [autoFlow]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isAiRespondingRef.current = isAiResponding;
  }, [isAiResponding]);

  useEffect(() => {
    userInputRef.current = userInput;
    if (userInput.trim() && autoTurnTimerRef.current) {
      clearTimeout(autoTurnTimerRef.current);
      autoTurnTimerRef.current = null;
    }
  }, [userInput]);

  useEffect(() => {
    remainingSecondsRef.current = remainingSeconds;
  }, [remainingSeconds]);

  useEffect(() => {
    evaluatingRef.current = evaluating;
  }, [evaluating]);

  useEffect(() => {
    volumeRef.current = volume;
    if (activeAudioRef.current) {
      activeAudioRef.current.volume = isMutedRef.current ? 0 : volume;
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("ai-gd-volume", String(volume));
    }
  }, [volume]);

  // Load saved volume & browser TTS voices
  useEffect(() => {
    if (typeof window === "undefined") return;

    const savedVol = localStorage.getItem("ai-gd-volume");
    if (savedVol !== null) {
      const parsed = parseFloat(savedVol);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        setVolume(parsed);
        volumeRef.current = parsed;
      }
    }

    const hasHtmlAudio = typeof Audio !== "undefined";
    const hasSpeechSynth = "speechSynthesis" in window;
    if (!hasHtmlAudio && !hasSpeechSynth) {
      setTtsSupported(false);
      return;
    }

    const loadVoices = () => {
      if (!hasSpeechSynth) return;
      const list = window.speechSynthesis.getVoices();
      if (list && list.length > 0) {
        voicesRef.current = list;
      }
    };

    loadVoices();
    if (hasSpeechSynth) {
      window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    }

    return () => {
      if (hasSpeechSynth) {
        window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      }
      stopSpeaking();
    };
  }, []);

  // Initial Load: Fetch Session & Messages
  useEffect(() => {
    async function initSession() {
      try {
        const [meRes, sessRes] = await Promise.all([
          fetch("/api/auth/me"),
          fetch(`/api/gd/sessions/${sessionId}`),
        ]);

        if (meRes.ok) {
          const u = await meRes.json();
          setCurrentUser(u.user);
        }

        if (!sessRes.ok) {
          throw new Error("Could not load GD session");
        }

        const data = await sessRes.json();
        setSession(data.session);
        setMessages(data.messages || []);
        if (data.aiStatus) {
          setAiStatus(data.aiStatus);
        }

        // If session was already completed, go to report
        if (data.session.status === "completed" && data.session.evaluationId) {
          router.push(`/reports/${data.session.evaluationId}`);
          return;
        }

        // Set initial timer
        const totalDurationSec = (data.session.duration || 10) * 60;
        const elapsedSec = Math.floor(
          (Date.now() - new Date(data.session.startedAt).getTime()) / 1000
        );
        const rem = Math.max(totalDurationSec - elapsedSec, 0);
        setRemainingSeconds(rem);
        setIsTimerRunning(true);

        // Highlight & read out latest AI message if any
        if (data.messages?.length > 0) {
          const lastIdx = data.messages.length - 1;
          const lastMsg = data.messages[lastIdx];
          if (lastMsg.speakerType === "ai") {
            speakText(
              lastMsg.message,
              lastMsg.speakerId,
              lastMsg._id || String(lastIdx),
              false,
              true
            );
          }
        }
      } catch (err: any) {
        setError(err.message || "Failed to initialize discussion room");
      } finally {
        setLoading(false);
      }
    }
    initSession();
  }, [sessionId, router]);

  // Check Speech / Mic Support & Cleanup on Unmount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    const hasMediaRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    if (!SpeechRecognition && !hasMediaRecorder) {
      setSpeechSupported(false);
    }

    return () => {
      stopAllMicCapture();
    };
  }, []);

  // Timer Tick
  useEffect(() => {
    if (!isTimerRunning) return;

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleEndDiscussion();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isTimerRunning]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages]);

  const clearAutoTurnTimer = () => {
    if (autoTurnTimerRef.current) {
      clearTimeout(autoTurnTimerRef.current);
      autoTurnTimerRef.current = null;
    }
  };

  const clearSpeechTimers = () => {
    if (speechTimeoutRef.current) {
      clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }
    if (autoplayWatchdogRef.current) {
      clearTimeout(autoplayWatchdogRef.current);
      autoplayWatchdogRef.current = null;
    }
    if (chunkWatchdogRef.current) {
      clearTimeout(chunkWatchdogRef.current);
      chunkWatchdogRef.current = null;
    }
  };

  const setSpeakingState = (speaking: boolean, speakerId: string | null, messageKey: string | null) => {
    isSpeakingRef.current = speaking;
    setIsSpeaking(speaking);
    setActiveSpeakerId(speakerId);
    setSpeakingMessageKey(messageKey);
  };

  const scheduleNextAutoTurn = (delayMs = 1500) => {
    clearAutoTurnTimer();
    if (
      !autoFlowRef.current ||
      isSpeakingRef.current ||
      isRecordingRef.current ||
      isAiRespondingRef.current ||
      evaluatingRef.current ||
      userInputRef.current.trim() !== "" ||
      remainingSecondsRef.current <= 2
    ) {
      return;
    }

    autoTurnTimerRef.current = setTimeout(() => {
      autoTurnTimerRef.current = null;
      if (
        !autoFlowRef.current ||
        isSpeakingRef.current ||
        isRecordingRef.current ||
        isAiRespondingRef.current ||
        evaluatingRef.current ||
        userInputRef.current.trim() !== "" ||
        remainingSecondsRef.current <= 2
      ) {
        return;
      }
      handleLetAiSpeak();
    }, delayMs);
  };

  const stopSpeaking = () => {
    speechSessionRef.current += 1;
    clearSpeechTimers();
    clearAutoTurnTimer();
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.onended = null;
        activeAudioRef.current.onerror = null;
        activeAudioRef.current.pause();
        activeAudioRef.current.src = "";
      } catch {
        // Ignore HTML audio stop errors
      }
      activeAudioRef.current = null;
    }
    activeUtteranceRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel errors
      }
    }
    setSpeakingState(false, null, null);
  };

  const splitIntoSpeechChunks = (text: string): string[] => {
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (!cleaned) return [];
    const sentences = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [cleaned];
    const chunks: string[] = [];
    let current = "";
    for (const sentence of sentences) {
      const s = sentence.trim();
      if (!s) continue;
      if ((current + " " + s).trim().length > 180 && current) {
        chunks.push(current.trim());
        current = s;
      } else {
        current = (current ? current + " " : "") + s;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks.length > 0 ? chunks : [cleaned];
  };

  const pickVoiceForSpeaker = (speakerId?: string): { voice: SpeechSynthesisVoice | null; pitch: number; ttsLang: string } => {
    const accents = ["en", "en-GB", "en-IN", "en-AU"];
    const hash = (speakerId || "default")
      .split("")
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const ttsLang = accents[hash % accents.length];

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return { voice: null, pitch: 1.0, ttsLang };
    }
    if (voicesRef.current.length === 0) {
      voicesRef.current = window.speechSynthesis.getVoices() || [];
    }
    const allVoices = voicesRef.current;
    const englishVoices = allVoices.filter((v) =>
      v.lang?.toLowerCase().startsWith("en")
    );
    const pool = englishVoices.length > 0 ? englishVoices : allVoices;
    if (pool.length === 0) {
      return { voice: null, pitch: 1.0, ttsLang };
    }

    // Strongly prefer local OS voices so Chrome/Edge does not stall on offline cloud voices
    const ranked = [...pool].sort((a, b) => {
      const aScore = (a.localService ? 10 : 0) + (a.lang === "en-IN" ? 3 : a.lang === "en-US" || a.lang === "en-GB" ? 2 : 1);
      const bScore = (b.localService ? 10 : 0) + (b.lang === "en-IN" ? 3 : b.lang === "en-US" || b.lang === "en-GB" ? 2 : 1);
      return bScore - aScore;
    });

    const voice = ranked[hash % Math.min(ranked.length, 4)];
    const pitches = [0.96, 1.0, 1.04];
    return { voice, pitch: pitches[hash % pitches.length], ttsLang };
  };

  // Text-to-Speech Helper (MP3 /api/tts primary + Web Speech API fallback)
  const speakText = (
    text: string,
    speakerId?: string,
    messageKey?: string,
    fromUserGesture = true,
    autoAdvanceAfter = false
  ) => {
    if (typeof window === "undefined") return;

    const hasHtmlAudio = typeof Audio !== "undefined";
    const hasSpeechSynth = "speechSynthesis" in window;
    if (!hasHtmlAudio && !hasSpeechSynth) {
      setTtsSupported(false);
      if (autoAdvanceAfter) {
        scheduleNextAutoTurn(5000);
      }
      return;
    }

    if (isMutedRef.current || volumeRef.current <= 0) {
      pendingSpeechRef.current = { text, speakerId, messageKey, autoAdvanceAfter };
      setSpeakingState(false, null, null);
      if (autoAdvanceAfter) {
        scheduleNextAutoTurn(4500);
      }
      return;
    }

    const chunks = splitIntoSpeechChunks(text);
    if (chunks.length === 0) return;

    const currentSession = ++speechSessionRef.current;
    clearSpeechTimers();
    clearAutoTurnTimer();
    setSpeakingState(true, speakerId || null, messageKey || null);

    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.onended = null;
        activeAudioRef.current.onerror = null;
        activeAudioRef.current.pause();
        activeAudioRef.current.src = "";
      } catch {
        // Ignore stop errors
      }
      activeAudioRef.current = null;
    }
    activeUtteranceRef.current = null;

    const wasSynthActive =
      hasSpeechSynth &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending);
    if (wasSynthActive) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }

    const { voice, pitch, ttsLang } = pickVoiceForSpeaker(speakerId);

    const speakWithWebSpeech = (startIdx: number) => {
      if (!hasSpeechSynth || speechSessionRef.current !== currentSession || isMutedRef.current) {
        setSpeakingState(false, null, null);
        if (autoAdvanceAfter) {
          scheduleNextAutoTurn(3000);
        }
        return;
      }

      try {
        window.speechSynthesis.resume();
      } catch {
        // Ignore resume errors
      }

      let chunkIndex = startIdx;
      let started = false;

      setSpeakingState(true, speakerId || null, messageKey || null);

      const speakNextChunk = () => {
        if (
          speechSessionRef.current !== currentSession ||
          isMutedRef.current ||
          volumeRef.current <= 0
        ) {
          return;
        }

        if (chunkIndex >= chunks.length) {
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          activeUtteranceRef.current = null;
          pendingSpeechRef.current = null;
          setSpeakingState(false, null, null);
          if (autoAdvanceAfter) {
            scheduleNextAutoTurn(1400);
          }
          return;
        }

        const chunkText = chunks[chunkIndex];
        const utterance = new SpeechSynthesisUtterance(chunkText);
        activeUtteranceRef.current = utterance;
        utterance.volume = Math.max(0, Math.min(1, volumeRef.current));
        utterance.rate = 1.0;
        utterance.pitch = pitch;
        utterance.lang = voice?.lang || "en-US";
        if (voice && voice.localService) {
          utterance.voice = voice;
        }

        const armSynthWatchdog = () => {
          if (chunkWatchdogRef.current) clearTimeout(chunkWatchdogRef.current);
          chunkWatchdogRef.current = setTimeout(() => {
            if (speechSessionRef.current !== currentSession) return;
            try {
              window.speechSynthesis.cancel();
            } catch {
              // Ignore cancel errors
            }
            chunkIndex += 1;
            speakNextChunk();
          }, Math.max(10000, chunkText.length * 130));
        };

        utterance.onstart = () => {
          if (speechSessionRef.current !== currentSession) return;
          started = true;
          pendingSpeechRef.current = null;
          setAudioBlocked(false);
          setSpeakingState(true, speakerId || null, messageKey || null);
          armSynthWatchdog();
        };

        utterance.onend = () => {
          if (speechSessionRef.current !== currentSession) return;
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          chunkIndex += 1;
          speakNextChunk();
        };

        utterance.onerror = (event: any) => {
          if (speechSessionRef.current !== currentSession) return;
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          const errCode = event?.error;
          if (errCode === "not-allowed" || (!started && !fromUserGesture)) {
            pendingSpeechRef.current = { text, speakerId, messageKey, autoAdvanceAfter };
            setAudioBlocked(true);
            setSpeakingState(false, null, null);
            return;
          }
          if (errCode === "interrupted" || errCode === "canceled") {
            return;
          }
          console.warn("[TTS SpeechSynthesis Error]:", errCode || event);
          setSpeakingState(false, null, null);
          if (autoAdvanceAfter) {
            scheduleNextAutoTurn(2500);
          }
        };

        armSynthWatchdog();
        window.speechSynthesis.speak(utterance);
      };

      speakNextChunk();

      if (!fromUserGesture) {
        autoplayWatchdogRef.current = setTimeout(() => {
          if (
            speechSessionRef.current === currentSession &&
            !started &&
            !window.speechSynthesis.speaking &&
            !window.speechSynthesis.pending
          ) {
            pendingSpeechRef.current = { text, speakerId, messageKey, autoAdvanceAfter };
            setAudioBlocked(true);
            setSpeakingState(false, null, null);
          }
        }, 700);
      }
    };

    const speakWithHtmlAudio = (startIdx: number) => {
      if (!hasHtmlAudio) {
        speakWithWebSpeech(startIdx);
        return;
      }

      let chunkIndex = startIdx;
      setSpeakingState(true, speakerId || null, messageKey || null);

      const playNextChunk = async () => {
        if (
          speechSessionRef.current !== currentSession ||
          isMutedRef.current ||
          volumeRef.current <= 0
        ) {
          return;
        }

        if (chunkIndex >= chunks.length) {
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          activeAudioRef.current = null;
          pendingSpeechRef.current = null;
          setSpeakingState(false, null, null);
          if (autoAdvanceAfter) {
            scheduleNextAutoTurn(1400);
          }
          return;
        }

        const chunkText = chunks[chunkIndex];
        const audioUrl = `/api/tts?text=${encodeURIComponent(
          chunkText
        )}&lang=${encodeURIComponent(ttsLang)}`;

        const audio = new Audio(audioUrl);
        audio.volume = Math.max(0, Math.min(1, volumeRef.current));
        activeAudioRef.current = audio;

        let startedPlaying = false;
        if (chunkWatchdogRef.current) clearTimeout(chunkWatchdogRef.current);
        // If audio fails to start within 4.5s (e.g. network stall), fall back to Web Speech
        chunkWatchdogRef.current = setTimeout(() => {
          if (speechSessionRef.current !== currentSession || startedPlaying) return;
          try {
            audio.onended = null;
            audio.onerror = null;
            audio.pause();
            audio.src = "";
          } catch {
            // Ignore cleanup errors
          }
          activeAudioRef.current = null;
          speakWithWebSpeech(chunkIndex);
        }, 4500);

        audio.onplay = () => {
          if (speechSessionRef.current !== currentSession) return;
          startedPlaying = true;
          pendingSpeechRef.current = null;
          setAudioBlocked(false);
          setSpeakingState(true, speakerId || null, messageKey || null);

          if (chunkWatchdogRef.current) clearTimeout(chunkWatchdogRef.current);
          chunkWatchdogRef.current = setTimeout(() => {
            if (speechSessionRef.current !== currentSession) return;
            try {
              audio.pause();
              audio.src = "";
            } catch {
              // Ignore cleanup errors
            }
            chunkIndex += 1;
            playNextChunk();
          }, Math.max(12000, chunkText.length * 130));
        };

        audio.onended = () => {
          if (speechSessionRef.current !== currentSession) return;
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          chunkIndex += 1;
          playNextChunk();
        };

        audio.onerror = () => {
          if (speechSessionRef.current !== currentSession) return;
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          activeAudioRef.current = null;
          // Fall back cleanly to browser Web Speech Synthesis
          speakWithWebSpeech(chunkIndex);
        };

        try {
          await audio.play();
        } catch (err: any) {
          if (speechSessionRef.current !== currentSession) return;
          if (chunkWatchdogRef.current) {
            clearTimeout(chunkWatchdogRef.current);
            chunkWatchdogRef.current = null;
          }
          activeAudioRef.current = null;
          if (err?.name === "NotAllowedError") {
            pendingSpeechRef.current = { text, speakerId, messageKey, autoAdvanceAfter };
            setAudioBlocked(true);
            setSpeakingState(false, null, null);
          } else {
            speakWithWebSpeech(chunkIndex);
          }
        }
      };

      playNextChunk();
    };

    if (wasSynthActive) {
      speechTimeoutRef.current = setTimeout(() => speakWithHtmlAudio(0), 60);
    } else {
      speakWithHtmlAudio(0);
    }
  };

  const handleEnableAudio = () => {
    setAudioBlocked(false);
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
    }
    if (volumeRef.current <= 0) {
      setVolume(1);
      volumeRef.current = 1;
    }

    if (pendingSpeechRef.current) {
      const pending = pendingSpeechRef.current;
      speakText(
        pending.text,
        pending.speakerId,
        pending.messageKey,
        true,
        pending.autoAdvanceAfter ?? true
      );
      return;
    }

    const lastAiIdx = [...messages].reverse().findIndex((m) => m.speakerType === "ai");
    if (lastAiIdx !== -1) {
      const actualIdx = messages.length - 1 - lastAiIdx;
      const msg = messages[actualIdx];
      speakText(msg.message, msg.speakerId, msg._id || String(actualIdx), true, true);
    }
  };

  const stopAllMicCapture = () => {
    if (micTimerRef.current) {
      clearTimeout(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore speech recognition abort errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore recorder stop errors
      }
      mediaRecorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore track stop errors
      }
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
    isRecordingRef.current = false;
  };

  const startAudioRecorderFallback = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Microphone recording is not supported in this browser. Please type your message.");
      setIsRecording(false);
      isRecordingRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      setRecordingMode("audio");

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        // Always release mic hardware tracks immediately
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        mediaRecorderRef.current = null;
        setIsRecording(false);
        isRecordingRef.current = false;

        const blob = new Blob(audioChunksRef.current, {
          type: mimeType || "audio/webm",
        });
        audioChunksRef.current = [];

        if (blob.size < 500) return;

        setIsTranscribing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, "speech.webm");
          const res = await fetch("/api/stt", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Could not transcribe audio");
          }
          if (data.transcript && data.transcript.trim()) {
            setUserInput((prev) =>
              prev.trim()
                ? `${prev.trim()} ${data.transcript.trim()}`
                : data.transcript.trim()
            );
          }
        } catch (err: any) {
          setError(err?.message || "Voice transcription failed. You can type your response.");
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      isRecordingRef.current = true;
    } catch (err: any) {
      console.warn("[MediaRecorder Mic Error]:", err);
      setIsRecording(false);
      isRecordingRef.current = false;
      if (err?.name === "NotAllowedError") {
        setError("Microphone access denied. Please allow mic permission in your browser bar.");
      } else {
        setError("Could not access microphone. Please check your mic or type your message.");
      }
    }
  };

  const startSpeechRecognition = () => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      startAudioRecorderFallback();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event: any) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const piece = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalChunk += (finalChunk ? " " : "") + piece.trim();
          } else {
            interimChunk += (interimChunk ? " " : "") + piece.trim();
          }
        }

        if (finalChunk) {
          setUserInput((prev) =>
            prev.trim() ? `${prev.trim()} ${finalChunk}` : finalChunk
          );
        }
        interimTextRef.current = interimChunk;
        setInterimText(interimChunk);
      };

      recognition.onerror = (event: any) => {
        const errCode = event?.error;
        console.warn("[SpeechRecognition Error]:", errCode);

        if (errCode === "aborted") {
          return;
        }

        // Brave & restricted browsers block cloud SpeechRecognition with 'network' or 'service-not-allowed'
        if (errCode === "network" || errCode === "service-not-allowed") {
          try {
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            recognition.abort();
          } catch {
            // Ignore abort errors
          }
          recognitionRef.current = null;
          startAudioRecorderFallback();
          return;
        }

        if (errCode === "not-allowed") {
          setError("Microphone permission denied. Please allow mic access in your browser.");
        } else if (errCode === "audio-capture") {
          setError("No microphone found. Please plug in a mic or type your message.");
        }

        setIsRecording(false);
        isRecordingRef.current = false;
      };

      recognition.onend = () => {
        if (interimTextRef.current.trim()) {
          const leftover = interimTextRef.current.trim();
          setUserInput((prev) => (prev.trim() ? `${prev.trim()} ${leftover}` : leftover));
        }
        interimTextRef.current = "";
        setInterimText("");
        recognitionRef.current = null;
        setIsRecording(false);
        isRecordingRef.current = false;
      };

      recognitionRef.current = recognition;
      setRecordingMode("speech");
      recognition.start();
      setIsRecording(true);
      isRecordingRef.current = true;
    } catch (err) {
      console.warn("Could not start SpeechRecognition, falling back to audio capture:", err);
      startAudioRecorderFallback();
    }
  };

  // Toggle Microphone
  const toggleMicrophone = () => {
    setError("");

    if (isRecordingRef.current) {
      if (recordingMode === "audio" && mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          stopAllMicCapture();
        }
        return;
      }

      if (interimTextRef.current.trim()) {
        const leftover = interimTextRef.current.trim();
        setUserInput((prev) => (prev.trim() ? `${prev.trim()} ${leftover}` : leftover));
      }
      interimTextRef.current = "";
      setInterimText("");
      stopAllMicCapture();
      return;
    }

    // Yield floor first, then pause briefly (80ms) before opening mic so audio drivers never freeze
    stopSpeaking();
    if (micTimerRef.current) clearTimeout(micTimerRef.current);
    micTimerRef.current = setTimeout(() => {
      micTimerRef.current = null;
      startSpeechRecognition();
    }, 80);
  };

  // Send Candidate Message & Trigger AI Turn
  const handleSendMessage = async (textToSend?: string) => {
    const rawDraft =
      textToSend !== undefined
        ? textToSend
        : [userInput, interimTextRef.current].filter((s) => s && s.trim()).join(" ");
    const message = rawDraft.trim();
    if (!message) return;

    clearAutoTurnTimer();
    interimTextRef.current = "";
    setInterimText("");
    if (isRecordingRef.current) {
      stopAllMicCapture();
    }

    setUserInput("");
    userInputRef.current = "";
    setIsAiResponding(true);
    isAiRespondingRef.current = true;

    // Optimistically show user message
    const tempUserMsg = {
      _id: "temp-" + Date.now(),
      sessionId,
      speakerId: currentUser?.id || "user-temp",
      speakerName: currentUser?.fullName || "You",
      speakerType: "user",
      speakerAvatar: (currentUser?.fullName || "User").slice(0, 2).toUpperCase(),
      message: message.trim(),
      sequenceNumber: messages.length + 1,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, tempUserMsg]);
    setActiveSpeakerId("user");

    try {
      const res = await fetch(`/api/gd/sessions/${sessionId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: message.trim(),
          remainingSeconds: remainingSecondsRef.current,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Turn processing failed");
      if (data.aiStatus) setAiStatus(data.aiStatus);

      setIsAiResponding(false);
      isAiRespondingRef.current = false;

      // Replace user message with persisted document and append AI response
      if (data.aiMessage) {
        setMessages((prev) => {
          const updated = [...prev];
          // update last user message if needed
          if (data.userMessage) {
            updated[updated.length - 1] = data.userMessage;
          }
          return [...updated, data.aiMessage];
        });

        // Set active speaker to the responding AI and read out their speech
        speakText(
          data.aiMessage.message,
          data.aiMessage.speakerId,
          data.aiMessage._id || "ai-" + Date.now(),
          true,
          true
        );
      } else {
        setActiveSpeakerId(null);
        scheduleNextAutoTurn(1600);
      }
    } catch (err: any) {
      setError(err.message || "Failed to process turn");
    } finally {
      setIsAiResponding(false);
      isAiRespondingRef.current = false;
    }
  };

  // Let Next AI Speak (e.g. User is listening)
  const handleLetAiSpeak = async () => {
    if (isAiRespondingRef.current || evaluatingRef.current) return;
    clearAutoTurnTimer();
    setIsAiResponding(true);
    isAiRespondingRef.current = true;
    try {
      const res = await fetch(`/api/gd/sessions/${sessionId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: "",
          remainingSeconds: remainingSecondsRef.current,
        }),
      });

      const data = await res.json();
      if (data.aiStatus) setAiStatus(data.aiStatus);
      setIsAiResponding(false);
      isAiRespondingRef.current = false;

      if (res.ok && data.aiMessage) {
        setMessages((prev) => [...prev, data.aiMessage]);
        speakText(
          data.aiMessage.message,
          data.aiMessage.speakerId,
          data.aiMessage._id || "ai-" + Date.now(),
          true,
          true
        );
      } else if (autoFlowRef.current) {
        scheduleNextAutoTurn(2500);
      }
    } catch (err: any) {
      console.warn("AI Turn error:", err);
      setIsAiResponding(false);
      isAiRespondingRef.current = false;
      if (autoFlowRef.current) {
        scheduleNextAutoTurn(3000);
      }
    }
  };

  // Declarative idle Auto-Flow watchdog so peers never get stuck silent
  const isTimeUp = remainingSeconds <= 2;
  useEffect(() => {
    if (
      loading ||
      evaluating ||
      !autoFlow ||
      isSpeaking ||
      activeSpeakerId !== null ||
      speakingMessageKey !== null ||
      isAiResponding ||
      isRecording ||
      isTranscribing ||
      audioBlocked ||
      userInput.trim() !== "" ||
      interimText.trim() !== "" ||
      messages.length === 0 ||
      isTimeUp
    ) {
      return;
    }

    const idleTimer = setTimeout(() => {
      if (
        autoFlowRef.current &&
        !isSpeakingRef.current &&
        !isAiRespondingRef.current &&
        !isRecordingRef.current &&
        !evaluatingRef.current &&
        userInputRef.current.trim() === "" &&
        interimTextRef.current.trim() === "" &&
        remainingSecondsRef.current > 2
      ) {
        handleLetAiSpeak();
      }
    }, isMuted ? 4500 : 1800);

    return () => clearTimeout(idleTimer);
  }, [
    loading,
    evaluating,
    autoFlow,
    isSpeaking,
    activeSpeakerId,
    speakingMessageKey,
    isAiResponding,
    isRecording,
    isTranscribing,
    audioBlocked,
    userInput,
    interimText,
    messages.length,
    isMuted,
    isTimeUp,
  ]);

  // End Discussion & Run Evaluation
  const handleEndDiscussion = async () => {
    setIsTimerRunning(false);
    stopAllMicCapture();
    stopSpeaking();

    setEvaluating(true);

    try {
      const res = await fetch(`/api/gd/sessions/${sessionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Evaluation failed");

      router.push(`/reports/${data.evaluationId}`);
    } catch (err: any) {
      setError(err.message || "Could not complete evaluation");
      setEvaluating(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-24 flex flex-col items-center justify-center space-y-4">
        <div className="w-10 h-10 border-2 border-electric-400 border-t-transparent rounded-full animate-spin" />
        <h2 className="text-base font-bold text-white">Initializing AI GD Room...</h2>
        <p className="text-xs text-slate-400">Loading AI participant personalities & audio channels</p>
      </div>
    );
  }

  if (evaluating) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center px-4 space-y-6 text-center">
        <div className="relative">
          <div className="w-20 h-20 rounded-full border-4 border-electric-500/30 border-t-electric-400 animate-spin" />
          <Brain className="w-8 h-8 text-electric-400 absolute inset-0 m-auto" />
        </div>
        <div className="space-y-2 max-w-md">
          <h2 className="text-2xl font-extrabold text-white">
            AI Assessor Evaluating Your Performance
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Analyzing your spoken transcripts, communication clarity, logical coherence, listening ratio, counterargument quality, and leadership initiative...
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-electric-400 bg-navy-900 border border-slate-800 px-4 py-2 rounded-xl">
          <Sparkles className="w-4 h-4 animate-pulse" />
          <span>Generating Weighted 7-Pillar Report & Alternatives</span>
        </div>
      </div>
    );
  }

  const aiParticipants = session?.aiParticipants || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* GD Header Bar */}
      <div className="rounded-2xl bg-navy-900/90 border border-slate-800 p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 backdrop-blur-xl shadow-lg">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-electric-400 px-2 py-0.5 rounded bg-blue-950 border border-blue-900">
              {session?.topicCategory || "General"}
            </span>
            <span className="text-[10px] font-semibold text-slate-400 px-2 py-0.5 rounded bg-slate-800">
              Difficulty: {session?.difficulty}
            </span>
            <span className="text-[10px] font-semibold text-purple-300 px-2 py-0.5 rounded bg-purple-950/70 border border-purple-900">
              {session?.sessionType || "Placement GD"}
            </span>
            {aiStatus && (
              <span
                title={
                  aiStatus.lastError
                    ? `Gemini fallback active: ${aiStatus.lastError}`
                    : aiStatus.configured
                    ? `Live Gemini AI (${aiStatus.activeModel || "flash"})`
                    : "GEMINI_API_KEY not configured — using adaptive fallback arguments"
                }
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                  aiStatus.configured && !aiStatus.lastError
                    ? "text-emerald-300 bg-emerald-950/50 border-emerald-800/70"
                    : "text-amber-300 bg-amber-950/50 border-amber-800/70"
                }`}
              >
                <Sparkles className="w-2.5 h-2.5" />
                {aiStatus.configured && !aiStatus.lastError
                  ? `Gemini Live (${aiStatus.activeModel || "Flash"})`
                  : aiStatus.configured
                  ? "Gemini Fallback (Check API Key)"
                  : "Adaptive Mode (Add GEMINI_API_KEY)"}
              </span>
            )}
          </div>
          <h1 className="text-base sm:text-lg font-bold text-white line-clamp-1">
            {session?.topicTitle}
          </h1>
        </div>

        {/* Timer & Controls */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full md:w-auto justify-between md:justify-end">
          {/* Audio toggle & volume slider */}
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700">
            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                isMutedRef.current = nextMuted;
                if (nextMuted) {
                  stopSpeaking();
                } else {
                  if (volumeRef.current <= 0) {
                    setVolume(1);
                    volumeRef.current = 1;
                  }
                  setAudioBlocked(false);
                  if (pendingSpeechRef.current) {
                    const p = pendingSpeechRef.current;
                    speakText(
                      p.text,
                      p.speakerId,
                      p.messageKey,
                      true,
                      p.autoAdvanceAfter ?? true
                    );
                  } else if (autoFlowRef.current && !isAiRespondingRef.current) {
                    scheduleNextAutoTurn(800);
                  }
                }
              }}
              title={isMuted ? "Unmute AI Voices" : "Mute AI Voices"}
              className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                isMuted || volume === 0
                  ? "bg-rose-950/60 text-rose-400"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4 text-electric-400" />
              )}
              <span className="hidden sm:inline">
                {isMuted || volume === 0 ? "Muted" : "Voice On"}
              </span>
            </button>

            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={isMuted ? 0 : Math.round(volume * 100)}
              aria-label="AI Voice Volume"
              title={`Volume: ${isMuted ? 0 : Math.round(volume * 100)}%`}
              onChange={(e) => {
                const nextVol = Number(e.target.value) / 100;
                setVolume(nextVol);
                volumeRef.current = nextVol;
                if (nextVol === 0) {
                  setIsMuted(true);
                  isMutedRef.current = true;
                  stopSpeaking();
                } else if (isMutedRef.current) {
                  setIsMuted(false);
                  isMutedRef.current = false;
                }
              }}
              className="w-16 sm:w-20 accent-blue-400 cursor-pointer h-1.5"
            />
            <span className="text-[10px] font-mono text-slate-400 w-8 text-right">
              {isMuted ? "0%" : `${Math.round(volume * 100)}%`}
            </span>
          </div>

          {/* Countdown Clock */}
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-navy-950 border border-slate-800 font-mono text-sm">
            <Clock className={`w-4 h-4 ${remainingSeconds < 60 ? "text-rose-400 animate-pulse" : "text-electric-400"}`} />
            <span className={remainingSeconds < 60 ? "text-rose-400 font-bold" : "text-white font-bold"}>
              {formatTime(remainingSeconds)}
            </span>
          </div>

          {/* End Discussion CTA */}
          <button
            onClick={handleEndDiscussion}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/20 transition-all"
          >
            <StopCircle className="w-4 h-4" />
            <span>End Discussion</span>
          </button>
        </div>
      </div>

      {audioBlocked && !isMuted && ttsSupported && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Your browser paused automatic voice playback until you interact with the room.
            </span>
          </div>
          <button
            type="button"
            onClick={handleEnableAudio}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shrink-0 transition-colors"
          >
            Enable &amp; Play AI Voice
          </button>
        </div>
      )}

      {!ttsSupported && (
        <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700 text-slate-300 text-xs flex items-center gap-2">
          <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
          <span>
            Text-to-Speech voice synthesis is not supported by this browser. You can still follow the live discussion transcript below.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Grid: Participant Cards (Top/Left) + Live Transcript Stream (Center/Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Side: Participant Cards */}
        <div className="lg:col-span-4 space-y-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Participants ({aiParticipants.length + 1})</span>
            <span className="text-[10px] text-electric-400 font-normal">Active Camera & Mic Grid</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
            {/* User Participant Card */}
            <div
              className={`p-4 rounded-2xl border transition-all ${
                activeSpeakerId === "user" || isRecording
                  ? "bg-navy-900 border-electric-400 ring-2 ring-electric-500/30 shadow-lg shadow-electric-500/10"
                  : "bg-navy-900/60 border-slate-800"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-electric-500 text-white flex items-center justify-center font-bold text-xs">
                    {(currentUser?.fullName || "You").slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-1">
                      <span>{currentUser?.fullName || "You (Candidate)"}</span>
                      <span className="text-[10px] text-slate-400 font-normal">(You)</span>
                    </h4>
                    <span className="text-[10px] text-electric-400 font-medium">Candidate</span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {isRecording ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-rose-400 bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                      MIC ON
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-medium">Standby</span>
                  )}
                </div>
              </div>

              {isRecording && (
                <div className="mt-2 flex items-center gap-1 text-electric-400">
                  <span className="w-1 h-3 bg-electric-400 rounded-full animate-bounce" />
                  <span className="w-1 h-5 bg-electric-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1 h-2 bg-electric-400 rounded-full animate-bounce [animation-delay:0.4s]" />
                  <span className="w-1 h-4 bg-electric-400 rounded-full animate-bounce [animation-delay:0.1s]" />
                  <span className="text-[10px] text-slate-300 ml-1.5 font-mono">Listening to your voice...</span>
                </div>
              )}
            </div>

            {/* AI Participant Cards */}
            {aiParticipants.map((p: any) => {
              const isSpeaking = activeSpeakerId === p.id;
              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    isSpeaking
                      ? "bg-navy-900 border-electric-400 ring-2 ring-electric-500/30 shadow-lg shadow-electric-500/10"
                      : "bg-navy-900/60 border-slate-800/80"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs text-white"
                        style={{ backgroundColor: p.color || "#3b82f6" }}
                      >
                        {p.avatar || p.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-white">{p.name}</h4>
                        <span className="text-[10px] text-slate-400">{p.archetype}</span>
                      </div>
                    </div>

                    {isSpeaking ? (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-electric-400 bg-blue-950 px-2 py-0.5 rounded-full border border-blue-800">
                        <span className="w-1.5 h-1.5 rounded-full bg-electric-400 animate-pulse" />
                        SPEAKING
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-medium">Listening</span>
                    )}
                  </div>

                  {isSpeaking && (
                    <div className="mt-2 flex items-center gap-1 text-electric-400">
                      <span className="w-1 h-3 bg-electric-400 rounded-full animate-bounce" />
                      <span className="w-1 h-5 bg-electric-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                      <span className="w-1 h-2 bg-electric-400 rounded-full animate-bounce [animation-delay:0.4s]" />
                      <span className="w-1 h-4 bg-electric-400 rounded-full animate-bounce [animation-delay:0.1s]" />
                      <span className="text-[10px] text-electric-300 ml-1.5 font-mono">
                        Voice Playback Active
                      </span>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-400 mt-2 line-clamp-1 italic">
                    "{p.personality}"
                  </p>
                </div>
              );
            })}
          </div>

          {/* Quick Guidance / Turn Prompt */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-950/40 to-purple-950/40 border border-blue-900/40 text-xs space-y-2">
            <div className="flex items-center gap-1.5 text-electric-400 font-bold">
              <Brain className="w-4 h-4" />
              <span>Placement Tip</span>
            </div>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              Don't wait for a long silence. Use bridging phrases: <em>"Building upon that point..."</em> or <em>"While I understand that perspective..."</em>.
            </p>
          </div>
        </div>

        {/* Right Side: Live Discussion Transcript & Interactive Microphone Console */}
        <div className="lg:col-span-8 flex flex-col h-[650px] rounded-2xl bg-navy-900/90 border border-slate-800 shadow-xl overflow-hidden backdrop-blur-xl">
          {/* Transcript Header */}
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-white">
              <MessageSquare className="w-4 h-4 text-electric-400" />
              <span>Live Discussion Transcript</span>
              <span className="text-slate-500 font-normal">({messages.length} contributions)</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !autoFlow;
                  setAutoFlow(next);
                  autoFlowRef.current = next;
                  if (!next) {
                    clearAutoTurnTimer();
                  } else if (!activeSpeakerId && !isAiRespondingRef.current) {
                    scheduleNextAutoTurn(600);
                  }
                }}
                title={autoFlow ? "Pause automatic peer turns" : "Resume automatic peer turns"}
                className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                  autoFlow
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-slate-800 border-slate-700 text-slate-400 hover:text-white"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    autoFlow ? "bg-emerald-400 animate-pulse" : "bg-slate-500"
                  }`}
                />
                <span>{autoFlow ? "Auto-Flow: ON" : "Auto-Flow: Paused"}</span>
              </button>
              <button
                onClick={handleLetAiSpeak}
                disabled={isAiResponding}
                className="text-xs text-electric-400 hover:text-electric-300 font-medium px-2.5 py-1 rounded-lg bg-electric-500/10 border border-electric-500/20 disabled:opacity-50 transition-colors"
              >
                Let next peer speak &rarr;
              </button>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.map((m, idx) => {
              const isUser = m.speakerType === "user";
              const msgKey = m._id || String(idx);
              const isPlayingThis = speakingMessageKey === msgKey;
              return (
                <div
                  key={msgKey}
                  className={`flex gap-3 max-w-[85%] ${
                    isUser ? "ml-auto flex-row-reverse" : "mr-auto"
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 text-white ${
                      isUser
                        ? "bg-gradient-to-tr from-blue-600 to-electric-500"
                        : "bg-slate-700"
                    }`}
                  >
                    {m.speakerAvatar || m.speakerName?.slice(0, 2).toUpperCase()}
                  </div>

                  <div className="space-y-1">
                    <div
                      className={`flex items-center gap-2 text-[11px] ${
                        isUser ? "justify-end" : "justify-start"
                      }`}
                    >
                      <span className="font-bold text-white">{m.speakerName}</span>
                      <span className="text-slate-500 text-[10px]">
                        {new Date(m.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {!isUser && ttsSupported && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isPlayingThis) {
                              stopSpeaking();
                              return;
                            }
                            if (isMuted) {
                              setIsMuted(false);
                              isMutedRef.current = false;
                            }
                            if (volumeRef.current <= 0) {
                              setVolume(1);
                              volumeRef.current = 1;
                            }
                            setAudioBlocked(false);
                            speakText(m.message, m.speakerId, msgKey, true);
                          }}
                          title={isPlayingThis ? "Stop voice playback" : "Listen to this response"}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                            isPlayingThis
                              ? "bg-electric-500/20 text-electric-300 border border-electric-500/40"
                              : "bg-slate-800/80 text-slate-400 hover:text-white border border-slate-700/70"
                          }`}
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>{isPlayingThis ? "Playing..." : "Listen"}</span>
                        </button>
                      )}
                    </div>

                    <div
                      className={`p-3.5 rounded-2xl text-xs sm:text-sm leading-relaxed ${
                        isUser
                          ? "bg-blue-600 text-white rounded-tr-none shadow-md shadow-blue-600/15"
                          : "bg-slate-800/80 text-slate-200 rounded-tl-none border border-slate-700/60"
                      }`}
                    >
                      {m.message}
                    </div>
                  </div>
                </div>
              );
            })}

            {isAiResponding && (
              <div className="flex items-center gap-2 text-xs text-slate-400 italic py-2">
                <div className="w-2 h-2 rounded-full bg-electric-400 animate-ping" />
                <span>Next participant is formulating their argument...</span>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>

          {/* User Input & Microphone Bar */}
          <div className="p-4 bg-navy-950 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-2">
              {/* Push to talk Microphone Button */}
              <button
                type="button"
                onClick={toggleMicrophone}
                disabled={isTranscribing}
                className={`p-3.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-colors disabled:opacity-60 ${
                  isRecording
                    ? "bg-rose-600 text-white ring-4 ring-rose-500/20"
                    : "bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-500/20"
                }`}
              >
                {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                <span className="hidden sm:inline">
                  {isTranscribing
                    ? "Transcribing..."
                    : isRecording
                    ? "Stop Mic"
                    : "Speak (Mic)"}
                </span>
              </button>

              {/* Text Input fallback / Editor */}
              <div className="relative flex-1">
                <input
                  type="text"
                  value={
                    interimText
                      ? userInput.trim()
                        ? `${userInput.trim()} ${interimText}`
                        : interimText
                      : userInput
                  }
                  onChange={(e) => {
                    interimTextRef.current = "";
                    setInterimText("");
                    setUserInput(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleSendMessage();
                    }
                  }}
                  placeholder={
                    isTranscribing
                      ? "Transcribing your recorded speech..."
                      : isRecording && recordingMode === "audio"
                      ? "Recording voice clip... click 'Stop Mic' when finished"
                      : isRecording
                      ? "Listening... speak now and your words will appear here"
                      : "Type your argument or click 'Speak (Mic)' to talk..."
                  }
                  className="w-full px-4 py-3 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs sm:text-sm placeholder:text-slate-500 focus:outline-none focus:border-electric-400 pr-12"
                />
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={(!userInput.trim() && !interimText.trim()) || isAiResponding || isTranscribing}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-electric-500 hover:bg-electric-400 text-white disabled:opacity-40 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
              <span>
                {isTranscribing
                  ? "Converting speech to text..."
                  : isRecording && recordingMode === "audio"
                  ? "Audio recording active • Click 'Stop Mic' to transcribe"
                  : isRecording
                  ? "Live speech-to-text active • Click 'Stop Mic' or press Enter to send"
                  : speechSupported
                  ? "Speak via mic or type text • Press Enter to submit"
                  : "Speech recognition unavailable in this browser; text input active."}
              </span>
              <span className="font-mono text-slate-400">Turn #{messages.length + 1}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
