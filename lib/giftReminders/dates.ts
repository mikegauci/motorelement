export const PERSONAL_OCCASIONS = ["birthday", "anniversary", "other"] as const;
export const HOLIDAYS = [
  "fathers_day",
  "mothers_day",
  "christmas",
  "valentines_day",
  "st_patricks_day",
  "july_4th",
  "black_friday",
] as const;

type Holiday = (typeof HOLIDAYS)[number];
export type Occasion = (typeof PERSONAL_OCCASIONS)[number] | Holiday;

export interface ReminderDate {
  occasion: Occasion;
  month: number | null;
  day: number | null;
  label: string | null;
}

export const OCCASION_LABELS: Record<Occasion, string> = {
  birthday: "Birthday",
  anniversary: "Anniversary",
  other: "Another date",
  fathers_day: "Father's Day",
  mothers_day: "Mother's Day",
  christmas: "Christmas",
  valentines_day: "Valentine's Day",
  st_patricks_day: "St. Patrick's Day",
  july_4th: "4th of July",
  black_friday: "Black Friday",
};

export const REMINDER_TIMINGS = [
  { daysBefore: 21, latest: 14 },
  { daysBefore: 10, latest: 3 },
] as const;

export const MAX_LABEL_LENGTH = 40;
export const MAX_DATES = 20;
export const MAX_DATES_PER_REQUEST = 10;
export const CONFIRM_WITHIN_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const SUNDAY = 0;
const THURSDAY = 4;

function toDay(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

export function utcDay(at: Date | string | number) {
  return new Date(at).toISOString().slice(0, 10);
}

export function addDays(day: string, days: number) {
  return utcDay(Date.parse(day) + days * DAY_MS);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return toDay(year, month, 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7);
}

export function isLeapYear(year: number) {
  return new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
}

const HOLIDAY_DATES: Record<Holiday, (year: number) => string> = {
  fathers_day: (year) => nthWeekday(year, 6, SUNDAY, 3),
  mothers_day: (year) => nthWeekday(year, 5, SUNDAY, 2),
  christmas: (year) => toDay(year, 12, 25),
  valentines_day: (year) => toDay(year, 2, 14),
  st_patricks_day: (year) => toDay(year, 3, 17),
  july_4th: (year) => toDay(year, 7, 4),
  black_friday: (year) => addDays(nthWeekday(year, 11, THURSDAY, 4), 1),
};

export function isHoliday(occasion: Occasion): occasion is Holiday {
  return (HOLIDAYS as readonly string[]).includes(occasion);
}

function occurrenceIn(date: Omit<ReminderDate, "label">, year: number) {
  if (isHoliday(date.occasion)) return HOLIDAY_DATES[date.occasion](year);
  if (date.month === 2 && date.day === 29 && !isLeapYear(year)) return toDay(year, 2, 28);
  return toDay(year, date.month!, date.day!);
}

export function nextOccurrence(date: Omit<ReminderDate, "label">, today: string) {
  const year = Number(today.slice(0, 4));
  const thisYear = occurrenceIn(date, year);
  return thisYear >= today ? thisYear : occurrenceIn(date, year + 1);
}

export function nextHoliday(occasion: Holiday, today: string) {
  return nextOccurrence({ occasion, month: null, day: null }, today);
}

export function dueReminder(date: Omit<ReminderDate, "label">, confirmedAt: string, today: string) {
  const occursOn = nextOccurrence(date, today);
  const daysLeft = daysBetween(today, occursOn);
  const timing = REMINDER_TIMINGS.find(({ daysBefore, latest }) => daysLeft <= daysBefore && daysLeft >= latest);
  if (!timing || addDays(occursOn, -timing.daysBefore) <= utcDay(confirmedAt)) return null;
  return { occursOn, daysBefore: timing.daysBefore };
}

export function nextReminderDay(date: Omit<ReminderDate, "label">, confirmedAt: string, today: string) {
  const first = nextOccurrence(date, today);
  const second = nextOccurrence(date, addDays(first, 1));
  const days = [first, second].flatMap((occursOn) =>
    REMINDER_TIMINGS.map(({ daysBefore }) => addDays(occursOn, -daysBefore))
  );
  return days.find((day) => day >= today && day > utcDay(confirmedAt)) ?? days[days.length - 1];
}

export function reminderTitle({ occasion, label }: Pick<ReminderDate, "occasion" | "label">) {
  if (label) return label;
  if (occasion === "birthday") return "A birthday";
  if (occasion === "anniversary") return "An anniversary";
  return occasion === "other" ? "Your date" : OCCASION_LABELS[occasion];
}

export function formatReminderDay(day: string, style: "full" | "short" | "yearly" = "full") {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    ...(style === "full" && { weekday: "long" }),
    ...(style !== "yearly" && { year: "numeric" }),
  }).format(new Date(day));
}
