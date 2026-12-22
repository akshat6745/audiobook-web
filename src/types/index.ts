export interface Novel {
  id: string | null;
  slug: string | null;
  title: string;
  author: string | null;
  chapterCount: number | null;
  source: "supabase" | "epub_upload" | "cloudflare_d1";
  status: string | null;
  genres: string[] | null;
  description: string | null;
  hasImages?: boolean;
  imageCount?: number;
  isPublic?: boolean;
}

export interface Chapter {
  chapterNumber: number;
  chapterTitle: string;
  id: string;
  wordCount?: number;
}


export interface PaginatedChapters {
  chapters: Chapter[];
  total_pages: number;
  current_page: number;
}

export interface ChapterContent {
  content: string[];
  /** Indexes into `content` of wholly italic paragraphs (letters, epigraphs). */
  italic?: number[];
  /** Index into `content` -> who speaks there (AI analysis). None for narration. */
  speakers?: Record<string, string>;
  chapterNumber?: number;
  chapterTitle?: string;
  timestamp?: string;
}

export interface User {
  username: string;
  password: string;
}

export interface ReadingProgress {
  novelName: string;
  lastChapterRead: number;
  /** 0-based into the chapter's content, title not counted; null = start. */
  lastParagraphIndex?: number | null;
  /** Server clock, UTC without a zone suffix. */
  lastReadDate?: string | null;
}

export interface UserProgress {
  progress: ReadingProgress[];
}

export interface AudioPlayerState {
  isPlaying: boolean;
  currentParagraphIndex: number;
  selectedVoice: string;
  playbackSpeed: number;
  isVisible: boolean;
}

export interface VoiceOption {
  label: string;
  value: string;
}

export interface SpeedOption {
  label: string;
  value: number;
}

export interface ApiResponse<T = any> {
  status?: string;
  message?: string;
  detail?: string;
  data?: T;
  // Present on a successful sign-in: the bearer token that authorises every
  // subsequent user-scoped request.
  access_token?: string;
  token_type?: string;
  username?: string;
}

export interface TtsRequest {
  text: string;
  voice: string;
}

export interface DualVoiceTtsRequest {
  text: string;
  paragraphVoice: string;
  dialogueVoice: string;
}

export interface Paragraph {
  text: string;
  index?: number;
  /** Printed in italics in the book (a letter, epigraph or journal). */
  italic?: boolean;
  /** Who speaks in it, when known. */
  speaker?: string;
}

export interface EnhancedParagraph {
  paragraphNumber: number;
  text: string;
  isLoading: boolean;
  audioData: string | null; // URL for the audio blob
  audioBlob: Blob | null; // Store the actual blob data
  errors: string | null;
  audioUrl?: string; // Optional URL for the audio blob
  /** The line's index in the chapter as the API returns it (saved audio file `<i>.opus`). */
  sourceIndex?: number;
}
