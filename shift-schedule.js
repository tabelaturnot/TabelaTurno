export const MS_PER_DAY = 86_400_000;

export const GROUPS = Object.freeze(["G1", "G2", "G3", "G4", "G5"]);

export const WEEK_DAY_TXT = Object.freeze(["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"]);

export const MONTH_TXT = Object.freeze([
  "JAN", "FEV", "MAR", "ABR", "MAI", "JUN",
  "JUL", "AGO", "SET", "OUT", "NOV", "DEZ",
]);

export const SHIFT_CYCLE = Object.freeze([
  Object.freeze(["19", "7", "F", "F", "F"]), // 0
  Object.freeze(["19", "7", "F", "F", "F"]), // 1
  Object.freeze(["F", "19", "7", "F", "F"]), // 2
  Object.freeze(["F", "19", "7", "F", "F"]), // 3
  Object.freeze(["F", "F", "7", "19", "F"]), // 4
  Object.freeze(["F", "F", "F", "19", "7"]), // 5
  Object.freeze(["F", "F", "F", "19", "7"]), // 6
  Object.freeze(["7", "F", "F", "F", "19"]), // 7
  Object.freeze(["7", "F", "F", "F", "19"]), // 8
  Object.freeze(["19", "7", "F", "F", "F"]), // 9
  Object.freeze(["19", "7", "F", "F", "F"]), // 10
  Object.freeze(["F", "7", "19", "F", "F"]), // 11
  Object.freeze(["F", "F", "19", "7", "F"]), // 12
  Object.freeze(["F", "F", "19", "7", "F"]), // 13
  Object.freeze(["F", "F", "F", "19", "7"]), // 14 -> 2026-12-07
  Object.freeze(["F", "F", "F", "19", "7"]), // 15 -> 2026-12-08
  Object.freeze(["7", "F", "F", "F", "19"]), // 16 -> 2026-12-09
  Object.freeze(["7", "F", "F", "F", "19"]), // 17
  Object.freeze(["7", "19", "F", "F", "F"]), // 18
  Object.freeze(["F", "19", "7", "F", "F"]), // 19
  Object.freeze(["F", "19", "7", "F", "F"]), // 20
  Object.freeze(["F", "F", "19", "7", "F"]), // 21
  Object.freeze(["F", "F", "19", "7", "F"]), // 22
  Object.freeze(["F", "F", "F", "19", "7"]), // 23
  Object.freeze(["F", "F", "F", "19", "7"]), // 24
  Object.freeze(["19", "F", "F", "F", "7"]), // 25
  Object.freeze(["19", "7", "F", "F", "F"]), // 26
  Object.freeze(["19", "7", "F", "F", "F"]), // 27
  Object.freeze(["F", "19", "7", "F", "F"]), // 28
  Object.freeze(["F", "19", "7", "F", "F"]), // 29
  Object.freeze(["F", "F", "19", "7", "F"]), // 30
  Object.freeze(["F", "F", "19", "7", "F"]), // 31
  Object.freeze(["F", "F", "F", "7", "19"]), // 32
  Object.freeze(["7", "F", "F", "F", "19"]), // 33
  Object.freeze(["7", "F", "F", "F", "19"]), // 34
]);

export const CYCLE_LENGTH = SHIFT_CYCLE.length; // 35

// Reference calendar day confirmed by user: 2026-12-07 is cycle index 14 ("F F F 19 7").
export const REF_DAY_NUMBER = toDayNumber(2026, 12, 7);
export const REF_CYCLE_INDEX = 14;

/**
 * Converts a Gregorian calendar date (year, month 1..12, day 1..31) into an integer UTC day number.
 * All shift arithmetic operates on this integer so time-of-day and DST never affect schedules.
 */
export function toDayNumber(year, month, day) {
  return Math.trunc(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/**
 * Converts an integer UTC day number back into calendar components (month 1..12, weekday 0..6).
 */
export function fromDayNumber(dayNumber) {
  const date = new Date(dayNumber * MS_PER_DAY);
  return {
    dayNumber,
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

/**
 * Returns today's integer day number using the device's local calendar clock.
 */
export function getLocalTodayDayNumber(now = new Date()) {
  return toDayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Returns milliseconds remaining until the next local calendar midnight (+50ms buffer).
 */
export function msUntilNextLocalMidnight(now = new Date()) {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    50,
  );
  return Math.max(50, nextMidnight.getTime() - now.getTime());
}

/**
 * Returns the 0..34 cycle index for any integer day number (works before and after reference).
 */
export function getCycleIndex(dayNumber) {
  const offset = dayNumber - REF_DAY_NUMBER + REF_CYCLE_INDEX;
  return ((offset % CYCLE_LENGTH) + CYCLE_LENGTH) % CYCLE_LENGTH;
}

/**
 * Returns the 5-group shift array for an integer day number.
 */
export function getShiftsForDayNumber(dayNumber) {
  return SHIFT_CYCLE[getCycleIndex(dayNumber)];
}

/**
 * Computes Easter Sunday dayNumber for a Gregorian year (Anonymous Gregorian algorithm).
 */
function getEasterDayNumber(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toDayNumber(year, month, day);
}

const FIXED_NATIONAL_HOLIDAYS = Object.freeze([
  [1, 1],   // Confraternização Universal
  [4, 21],  // Tiradentes
  [5, 1],   // Dia do Trabalho
  [9, 7],   // Independência do Brasil
  [10, 12], // Nossa Senhora Aparecida
  [11, 2],  // Finados
  [11, 15], // Proclamação da República
  [12, 25], // Natal
]);

const holidayCache = new Map();

/**
 * Returns the cached Set of Brazilian national holiday dayNumbers for a given year.
 */
export function getNationalHolidaysForYear(year) {
  let set = holidayCache.get(year);
  if (set) return set;

  set = new Set();
  for (const [month, day] of FIXED_NATIONAL_HOLIDAYS) {
    set.add(toDayNumber(year, month, day));
  }
  if (year >= 2024) {
    set.add(toDayNumber(year, 11, 20)); // Dia Nacional de Zumbi e da Consciência Negra
  }

  const easter = getEasterDayNumber(year);
  set.add(easter - 47); // Terça-feira de Carnaval
  set.add(easter - 2);  // Sexta-feira Santa
  set.add(easter + 60); // Corpus Christi

  holidayCache.set(year, set);
  return set;
}

/**
 * Checks if an integer dayNumber is a Brazilian national holiday.
 */
export function isNationalHoliday(dayNumber, year = fromDayNumber(dayNumber).year) {
  return getNationalHolidaysForYear(year).has(dayNumber);
}

/**
 * Formats YYYY-MM-DD from an integer dayNumber.
 */
export function formatIsoDate(dayNumber) {
  const { year, month, day } = fromDayNumber(dayNumber);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Parses a YYYY-MM-DD string strictly into an integer dayNumber, or returns null if invalid.
 */
export function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dayNumber = toDayNumber(year, month, day);
  const roundTrip = fromDayNumber(dayNumber);
  if (roundTrip.year !== year || roundTrip.month !== month || roundTrip.day !== day) {
    return null;
  }
  return dayNumber;
}
