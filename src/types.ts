export type Mode = "flag-to-name" | "name-to-flag" | "mixed";
export type Scope =
  | "popular"
  | "world"
  | "gcc"
  | "arab"
  | "africa"
  | "asia"
  | "europe"
  | "north-america"
  | "south-america"
  | "oceania"
  | "other";

export type QuestionKind = "flag-to-name" | "name-to-flag" | "capital";

export type PublicOption = {
  code: string;
  nameAr?: string;
  capitalAr?: string;
  flag: string;
  flagCdn: string;
};

export type PublicQuestion = {
  id: number;
  ord: number;
  total: number;
  revealed: boolean;
  kind: QuestionKind;
  prompt: string;
  country: {
    flag: string;
    flagCdn: string;
    nameAr?: string;
    capitalAr?: string;
    description?: string;
    currency?: string;
    iso?: string;
  };
  options: PublicOption[];
  correctCode?: string;
  fact?: string;
};

export type PlayerState = {
  id: number;
  name: string;
  totalScore: number;
  roundScore: number;
  answered: boolean;
  lastCorrect: boolean;
  pickedCode: string | null;
};

export type RoomState = {
  code: string;
  status: "lobby" | "question" | "reveal" | "round_end" | "finished";
  mode: Mode;
  scope: Scope;
  roundNumber: number;
  totalQuestions: number;
  questionIndex: number;
  answeredCount: number;
  playerCount: number;
  players: PlayerState[];
  question: PublicQuestion | null;
  winner: { name: string; totalScore: number } | null;
  firstPlaceTied: boolean;
};
