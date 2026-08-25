import catalog from "../src/data/countries.json" with { type: "json" };

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function filterCountries(scope) {
  const countries = catalog.countries;
  if (scope === "world") return countries;
  if (scope === "popular") return countries.filter((c) => c.popular);
  if (scope === "arab" || scope === "gcc") {
    return countries.filter((c) => c.groups.includes(scope));
  }
  return countries.filter((c) => c.continent === scope);
}

function pickKind(mode) {
  if (mode === "flag-to-name") return "flag-to-name";
  if (mode === "name-to-flag") return "name-to-flag";
  const roll = Math.random();
  if (roll < 0.45) return "flag-to-name";
  if (roll < 0.8) return "name-to-flag";
  return "capital";
}

function promptFor(kind, country) {
  if (kind === "flag-to-name") return "ما اسم هذه الدولة؟";
  if (kind === "name-to-flag") return `أي علم يخص ${country.nameAr}؟`;
  return `ما عاصمة ${country.nameAr}؟`;
}

function slim(country) {
  return {
    code: country.code,
    nameAr: country.nameAr,
    capitalAr: country.capitalAr,
    currency: country.currency,
    iso: country.iso,
    description: country.description,
    flag: country.flag,
    flagCdn: country.flagCdn,
  };
}

export function buildRound(mode, scope, length = 10) {
  const pool = filterCountries(scope).filter((c) => c.nameAr);
  const answers = shuffle(pool).slice(0, Math.min(length, pool.length));
  return answers.map((country) => {
    let kind = pickKind(mode);
    if (kind === "capital" && !country.capitalAr) kind = "flag-to-name";
    const optionPool =
      kind === "capital"
        ? pool.filter((c) => c.capitalAr && c.capitalAr !== country.capitalAr)
        : pool;
    const sameRegion = optionPool.filter(
      (c) =>
        c.code !== country.code &&
        (c.continent === country.continent ||
          c.groups.some((g) => country.groups.includes(g)))
    );
    const source =
      sameRegion.length >= 3 ? sameRegion : optionPool.filter((c) => c.code !== country.code);
    const options = shuffle([country, ...shuffle(source).slice(0, 3)]);
    return {
      kind,
      country: slim(country),
      options: options.map(slim),
      prompt: promptFor(kind, country),
    };
  });
}

export function publicQuestion(question, revealed) {
  const hideNames = question.kind === "name-to-flag" && !revealed;
  return {
    kind: question.kind,
    prompt: question.prompt,
    country: {
      flag: question.country.flag,
      flagCdn: question.country.flagCdn,
      nameAr: revealed || question.kind !== "flag-to-name" ? question.country.nameAr : undefined,
      capitalAr: revealed ? question.country.capitalAr : undefined,
      description: revealed ? question.country.description : undefined,
      currency: revealed ? question.country.currency : undefined,
      iso: revealed ? question.country.iso : undefined,
    },
    options: question.options.map((option) => ({
      code: option.code,
      nameAr: hideNames ? "" : option.nameAr,
      capitalAr: question.kind === "capital" ? option.capitalAr : revealed ? option.capitalAr : undefined,
      flag: option.flag,
      flagCdn: option.flagCdn,
    })),
    correctCode: revealed ? question.country.code : undefined,
  };
}

export function factLine(country) {
  if (country.description) return country.description;
  return [
    country.currency ? `العملة: ${country.currency}` : "",
    country.iso ? `رمز الأيزو: ${country.iso}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
