import type { Mode, Scope } from "./types";
import catalog from "./data/countries.json";

export const MODES: { id: Mode; title: string; hint: string }[] = [
  { id: "flag-to-name", title: "ما اسم الدولة؟", hint: "نظهر العلم وأربعة أسماء" },
  { id: "name-to-flag", title: "أي علم هذه الدولة؟", hint: "نظهر الاسم وأربعة أعلام" },
  { id: "mixed", title: "تحدٍ مختلط", hint: "أعلام، أسماء، وعواصم" },
];

export const SCOPES: { id: Scope; label: string }[] = [
  { id: "popular", label: "الأشهر" },
  { id: "arab", label: "الدول العربية" },
  { id: "gcc", label: "الخليج" },
  { id: "world", label: "العالم كله" },
  ...catalog.continents.map((c) => ({ id: c.id as Scope, label: c.label })),
];
