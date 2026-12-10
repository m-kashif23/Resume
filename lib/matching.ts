import { candidateMatch, type Candidate } from "./schemas/candidate";

export function normalized(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function words(name: string) {
  return normalized(name).split(" ").filter((word) => word && !["bin", "binti", "bt", "ibn", "bint"].includes(word));
}

function editSimilarity(left: string, right: string) {
  if (left === right) return 1;
  if (!left || !right) return 0;
  const a = Array.from(left);
  const b = Array.from(right);
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  a.forEach((character, i) => {
    let previous = row[0];
    row[0] = i + 1;
    b.forEach((other, j) => {
      const old = row[j + 1];
      row[j + 1] = Math.min(old + 1, row[j] + 1, previous + Number(character !== other));
      previous = old;
    });
  });
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

function nameScore(spoken: string[], recorded: string[]) {
  if (!spoken.length || !recorded.length) return 0;
  const sortedA = [...spoken].sort().join(" ");
  const sortedB = [...recorded].sort().join(" ");
  const whole = Math.max(
    editSimilarity(spoken.join(""), recorded.join("")),
    editSimilarity(sortedA, sortedB),
  );
  const [shorter, longer] = spoken.length <= recorded.length ? [spoken, recorded] : [recorded, spoken];
  const tokenCoverage = shorter.reduce((total, token) => total + Math.max(...longer.map((word) =>
    editSimilarity(token, word))), 0) / shorter.length;
  return Math.max(whole, tokenCoverage * (shorter.length === longer.length ? 0.98 : shorter.length > 1 ? 0.90 : 0.76));
}

export function matchCandidates(name: string, position: string | null, candidates: Candidate[]) {
  const spoken = words(name);
  const role = normalized(position ?? "");
  const reviewable = candidates.filter((candidate) => candidate.status !== "Needs review" || candidate.applicationSubmittedAt);
  const ranked = reviewable.map((candidate) => {
    const similarity = nameScore(spoken, words(candidate.candidateName));
    const recordedRole = normalized(candidate.positionApplying.replace(/\s*\(inferred\)\s*$/i, ""));
    const positionScore = role && recordedRole ? editSimilarity(role, recordedRole) : 0;
    return { candidate: candidateMatch(candidate), similarity, score: similarity + 0.09 * positionScore };
  }).filter((match) => match.similarity >= 0.67).sort((a, b) =>
    b.score - a.score || a.candidate.candidateName.localeCompare(b.candidate.candidateName));
  const best = ranked[0];
  if (!best) return { selected: null, choices: [] };
  const choices = ranked.filter((match) => best.score - match.score <= 0.14).slice(0, 8);
  const clear = best.similarity >= 0.85 && (!ranked[1] || best.score - ranked[1].score > 0.075);
  return { selected: clear ? best.candidate : null, choices: choices.map((entry) => entry.candidate) };
}
