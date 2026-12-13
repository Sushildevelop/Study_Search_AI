export type CheckStatus = "queued" | "reading" | "checking" | "reviewing" | "ready" | "failed";
export type CheckLanguage = "en" | "hi" | "hinglish";
/** [x0, y0, x1, y1] on a 0–1000 scale of the page. */
export type Box = [number, number, number, number];

export type CheckAllowance = {
  used: number;
  limit: number;
  remaining: number;
  reset_at: string;
  unlimited: boolean;
};

export type CheckSummary = {
  id: string;
  status: CheckStatus;
  title: string | null;
  subject: string | null;
  class_level: number | null;
  score: number | null;
  finding_count: number;
  page_count: number;
  created_at: string;
};

export type SourceRef = { index: number; book_name: string; chapter_name: string | null; page_number: number | null; excerpt: string };

export type Finding = {
  id: string;
  question_id: string;
  step_id: string | null;
  diagram_id: string | null;
  page: number;
  box: Box | null;
  category: string;
  severity: "major" | "minor";
  title: string;
  explanation: string;
  correction: string;
  hint: string;
  confidence: number;
  verified_by: "calculation" | "algebra" | "chemistry" | null;
  first_error: boolean;
  source: SourceRef | null;
  disputed: boolean;
};

export type StudentStep = { id: string; page: number; text: string; box: Box | null; ok: boolean | null };

export type QuestionResult = {
  id: string;
  number: string | null;
  page: number;
  box: Box | null;
  question_text: string | null;
  topic: string;
  verdict: "correct" | "partially_correct" | "incorrect" | "unanswered";
  marks_awarded: number | null;
  marks_total: number | null;
  steps: StudentStep[];
  diagrams: { id: string; page: number; title: string; box: Box | null }[];
  final_answer: string | null;
  reference_steps: string[];
  reference_answer: string;
  strengths: string[];
};

export type Report = {
  subject: string;
  class_level: number | null;
  score: number | null;
  summary: string;
  focus_tips: string[];
  practice: { question: string; answer: string }[];
  questions: QuestionResult[];
  findings: Finding[];
  sources: SourceRef[];
  unreadable: { page: number; box: Box | null }[];
  counts: Record<string, number>;
  stats: { lines_checked: number; verified: number; overruled: number };
};

export type CheckDetail = CheckSummary & {
  language: CheckLanguage;
  page_sizes: { width: number; height: number }[];
  report: Report | null;
  error: string | null;
  cached: boolean;
  allowance: CheckAllowance | null;
};

export type CheckList = { items: CheckSummary[]; page: number; page_size: number; total: number };

export type NewCheck = {
  files: File[];
  subject?: string;
  classLevel?: number;
  note?: string;
  language: CheckLanguage;
};
