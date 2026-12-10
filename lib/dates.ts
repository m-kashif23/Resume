const formatter = (timeZone: string) => new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
});

export function localDate(timeZone: string, now = new Date()) {
  const parts = formatter(timeZone).formatToParts(now);
  const part = (key: string) => parts.find((entry) => entry.type === key)?.value;
  return [part("year"), part("month"), part("day")].join("-");
}

export function filenameTime(timeZone: string, now = new Date()) {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now).replace(":", "-");
  return localDate(timeZone, now) + "_" + time;
}

export function showDate(value: string) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? value + "T00:00:00Z" : value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
  }).format(date);
}

const numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

export function endFromDuration(start: string, note: string) {
  const match = note.toLowerCase().match(/\b(?:for|during|lasting)\s+(a|an|\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(day|week|month|year)s?\b/);
  if (!start || !match) return null;
  const count = match[1] === "a" || match[1] === "an" ? 1 : numbers.includes(match[1])
    ? numbers.indexOf(match[1]) : Number(match[1]);
  if (!count || count > 180) return null;
  const date = new Date(start + "T00:00:00Z");
  const unit = match[2];
  if (unit === "month" || unit === "year") {
    const day = date.getUTCDate();
    const months = count * (unit === "year" ? 12 : 1);
    date.setUTCMonth(date.getUTCMonth() + months, 1);
    const monthEnd = new Date(date);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, monthEnd.getUTCDate()));
  } else {
    date.setUTCDate(date.getUTCDate() + count * (unit === "week" ? 7 : 1));
  }
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
