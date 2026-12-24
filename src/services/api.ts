import axios from "axios";
import {
  Novel,
  PaginatedChapters,
  ChapterContent,
  UserProgress,
  ReadingProgress,
  TtsRequest,
  DualVoiceTtsRequest,
  ApiResponse,
} from "../types";
import { clearUserSession, getToken, SESSION_EXPIRED } from "../utils/config";

// Python backend (a GCP e2 instance) — the only server the web app talks to.
// REACT_APP_API_BASE_URL overrides it for local development
// (e.g. http://127.0.0.1:8000); never set it in a production build.
export const API_BASE_URL =
  process.env.REACT_APP_API_BASE_URL || "https://34.3.108.45.sslip.io";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach the access token to every request. User-scoped endpoints identify
// the caller from this header — nothing else proves who is asking.
api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Helper to get the correct identifier for a novel
// cloudflare novels use slug, EPUB novels use title
export const getNovelIdentifier = (novel: Novel): string => {
  return novel.slug || novel.title;
};


export type FeedbackKind = "bug" | "idea" | "other";

/** Send the owner a message; `page` is the path it was written on. */
export const sendFeedback = async (
  kind: FeedbackKind,
  message: string,
  page: string
): Promise<void> => {
  await api.post("/user/feedback", { kind, message, page: page.slice(0, 300) });
};

// Health check
export const checkHealth = async (): Promise<{ status: string }> => {
  const response = await api.get("/health");
  return response.data;
};

// Novel Management
// The library is scoped to the access token, not to a username we send.
export const fetchNovels = async (): Promise<Novel[]> => {
  const response = await api.get("/novels");
  return response.data;
};

export const uploadEpub = async (file: File): Promise<ApiResponse> => {
  const formData = new FormData();
  formData.append("file", file);

  const response = await api.post("/upload-epub", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return response.data;
};

// Chapter Management
export const fetchChapters = async (
  novelName: string,
  page: number = 1
): Promise<PaginatedChapters> => {
  const encodedNovelName = encodeURIComponent(novelName);
  const response = await api.get(
    `/chapters-with-pages/${encodedNovelName}?page=${page}`
  );
  return response.data;
};

export const fetchChapterContent = async (
  novelName: string,
  chapterNumber: number
): Promise<ChapterContent> => {
  // Errors propagate deliberately. This used to swallow every failure and
  // return hardcoded placeholder prose, which disguised real problems —
  // including an expired session — as a chapter that simply loaded.
  const encodedNovelName = encodeURIComponent(novelName);
  const response = await api.get(
    `/chapter?chapterNumber=${chapterNumber}&novelName=${encodedNovelName}`
  );
  return response.data;
};

// Text-to-Speech
export const generateTts = async (ttsRequest: TtsRequest): Promise<Blob> => {
  // The server has only the dual-voice route: one voice is the same voice twice.
  return generateDualVoiceTts({
    text: ttsRequest.text,
    paragraphVoice: ttsRequest.voice,
    dialogueVoice: ttsRequest.voice,
  });
};

/** A whole chapter as one MP3. Can take minutes, so no timeout. */
export const downloadChapterMp3 = async (
  novelName: string,
  chapterNumber: number,
  voice: string,
  dialogueVoice: string
): Promise<Blob> => {
  const response = await api.get("/novel-with-tts", {
    params: { novelName, chapterNumber, voice, dialogueVoice },
    responseType: "blob",
  });
  if (!response.data?.size) throw new Error("Empty chapter audio");
  return response.data;
};

// Text-to-Speech with Dual Voices
export const generateDualVoiceTts = async (
  ttsRequest: DualVoiceTtsRequest
): Promise<Blob> => {
  try {
    const response = await api.post("/tts-dual-voice", ttsRequest, {
      responseType: "blob",
      timeout: 60000, // 60 second timeout for audio generation
    });

    // Verify we received a valid blob
    if (!response.data || response.data.size === 0) {
      throw new Error("Received empty response from TTS service");
    }

    console.log(
      "Received TTS blob:",
      response.data.size,
      "bytes, type:",
      response.data.type
    );
    return response.data;
  } catch (error) {
    console.error("TTS API error:", error);
    throw error;
  }
};

// Generate TTS for Novel Chapter with Dual Voices
export const generateChapterAudio = async (
  novelName: string,
  chapterNumber: number,
  narratorVoice: string,
  dialogueVoice: string
): Promise<Blob> => {
  const params = new URLSearchParams({
    novelName,
    chapterNumber: chapterNumber.toString(),
    voice: narratorVoice,
    dialogueVoice,
  });

  const response = await api.get(`/novel-with-tts?${params}`, {
    responseType: "blob",
  });
  return response.data;
};

// User Management
export const loginUser = async (
  username: string,
  password: string
): Promise<ApiResponse> => {
  const response = await api.post("/userLogin", { username, password });
  return response.data;
};

/**
 * Exchange a Google ID token for a session. The backend verifies the token
 * and returns the account it maps to — an existing account if this Google
 * identity was linked to one, otherwise a new Gmail-named account.
 */
export const googleSignIn = async (idToken: string): Promise<ApiResponse> => {
  const response = await api.post("/auth/google", { idToken });
  return response.data;
};

/**
 * Attach a Google identity to the signed-in account (identified by the
 * access token the request interceptor attaches), so Google sign-in reaches
 * this account afterwards. The password keeps working.
 */
export const linkGoogleAccount = async (
  idToken: string
): Promise<ApiResponse & { linked?: boolean; email?: string }> => {
  const response = await api.post("/auth/google/link", { idToken });
  return response.data;
};

/** The signed-in account. `googleLinked` hides the "Link Google" action. */
export const fetchMe = async (): Promise<{ username: string; googleLinked: boolean }> => {
  const response = await api.get("/user/me");
  return response.data;
};

export const registerUser = async (
  username: string,
  password: string
): Promise<ApiResponse> => {
  const response = await api.post("/register", { username, password });
  return response.data;
};

/**
 * Save the reading position. `paragraphIndex` is 0-based into the chapter's
 * `content` (title not counted). Omit it when only the chapter is known: the
 * server then keeps its stored paragraph for the same chapter.
 * Resolves to the stored row (server clock in `lastReadDate`).
 */
export const saveUserProgress = async (
  novelName: string,
  lastChapterRead: number,
  paragraphIndex?: number
): Promise<ReadingProgress> => {
  const response = await api.post("/user/progress", {
    novelName,
    lastChapterRead,
    ...(paragraphIndex != null ? { paragraphIndex } : {}),
  });
  return response.data;
};

export const fetchAllUserProgress = async (): Promise<UserProgress> => {
  const response = await api.get("/user/progress");
  return response.data;
};

export const fetchUserProgressForNovel = async (
  novelName: string
): Promise<ReadingProgress> => {
  const encodedNovelName = encodeURIComponent(novelName);
  const response = await api.get(`/user/progress/${encodedNovelName}`);
  return response.data;
};

// ── AI features (backend docs: AI_FEATURES_PLAN.md) ──────────────────────────

export interface AiStatus {
  features: string[]; // AI features the server has switched on
  plan: "free" | "pro";
  askDailyLimit: number | null; // questions a day on this plan; 0 = Ask is Pro-only; null = old server
  freeAsksLeft?: number | null; // free accounts: free questions left today; null on Pro or an old server
}

/** What the server offers this account; no features when AI is off. Throws when the call fails. */
export const fetchAiStatus = async (): Promise<AiStatus> => {
  const { data } = await api.get("/ai/status");
  return {
    features: data?.features ?? [],
    plan: data?.plan === "pro" ? "pro" : "free",
    askDailyLimit: typeof data?.ask_daily_limit === "number" ? data.ask_daily_limit : null,
    freeAsksLeft: typeof data?.free_asks_left === "number" ? data.free_asks_left : null,
  };
};

export interface AiAnalysisEntry {
  analysed: number; // chapters with stored analysis
  active: number; // chapters being analysed right now
}

/** Analysis progress per book id; empty when AI is off or the call fails. */
export const fetchAiAnalysis = async (): Promise<Record<string, AiAnalysisEntry>> => {
  try {
    const response = await api.get("/ai/analysis");
    return response.data?.novels ?? {};
  } catch {
    return {};
  }
};

export interface RecapChapter {
  chapterNumber: number;
  title?: string | null;
  summary: string;
}

export interface Recap {
  novel: string;
  currentChapter: number;
  lastReadDate?: string | null;
  chapters: RecapChapter[];
  /** The current chapter's sections that ended before the saved paragraph. */
  soFar?: {
    chapterNumber: number;
    title?: string | null;
    paragraphIndex: number;
    sections: string[];
  } | null;
}

/**
 * "Previously…": summaries of up to 3 chapters before the reader's current
 * one. The server limits it by the reader's saved progress (spoiler-safe).
 * null when there's nothing to recap yet (204) or recaps are off (404).
 */
export const fetchRecap = async (novel: string): Promise<Recap | null> => {
  try {
    const response = await api.get("/ai/recap", { params: { novel } });
    const d = response.data;
    return response.status === 200 && (d?.chapters?.length || d?.soFar?.sections?.length)
      ? d
      : null;
  } catch {
    return null;
  }
};

export interface CastMember {
  name: string;
  role: string;
  aliases: string[];
  /** What the story has said about them before the reader's chapter. */
  facts: string[];
  /** Chapters they appear in so far. */
  appearances: number;
  firstChapter?: number | null;
  firstChapterLabel?: string | null;
}

/**
 * Characters met before the reader's current chapter (server-limited, so
 * spoiler-safe), most present first. null when nothing is known yet (204)
 * or the feature is off (404).
 */
export const fetchCast = async (novel: string): Promise<CastMember[] | null> => {
  try {
    const response = await api.get("/ai/cast", { params: { novel } });
    const list = response.data?.characters;
    return response.status === 200 && Array.isArray(list) && list.length ? list : null;
  } catch {
    return null;
  }
};

export interface AskTurn {
  question: string;
  answer: string;
}

export interface AskAnswer {
  answer: string;
  /** glossary: from stored character notes; cache: asked before; model: new answer. */
  source: "glossary" | "cache" | "model";
  chapters: number[];
  /** The book's own names for those chapters ("Chapter 3", "Prologue"). */
  chapterLabels?: string[];
  position: { chapter: number; paragraph: number };
  /** True when this answer could use the whole book, not just the story so far. */
  spoilers?: boolean;
}

/**
 * Ask the book. The server answers only from the story before the reader's
 * saved position, unless `spoilers` is on (the reader's explicit choice).
 * Errors carry the server's message (quota, model offline).
 */
export const askBook = async (
  novel: string,
  question: string,
  history: AskTurn[] = [],
  spoilers = false
): Promise<AskAnswer> => {
  const response = await api.post(
    "/ai/ask",
    { novel, question, history, spoilers },
    { timeout: 120_000 }
  );
  return response.data;
};

// Error handling interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 401 means our token is missing, expired, or no longer trusted. Drop the
    // session and send the user to sign in, rather than leaving them on a
    // page where every request fails. The backend uses 401 (never 403) for
    // all of those cases so this single branch catches them.
    if (error.response?.status === 401) {
      // progressSync keeps the unsaved reading place for the next sign-in.
      window.dispatchEvent(new Event(SESSION_EXPIRED));
      clearUserSession();
      if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }
    if (error.response?.data?.detail) {
      // Keep the status: callers tell "needs Pro" (402) from other failures.
      throw Object.assign(new Error(error.response.data.detail), { status: error.response.status });
    }
    throw error;
  }
);

export default api;
