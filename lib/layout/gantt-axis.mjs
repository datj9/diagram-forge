const DAY_MS = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_FROM_MONDAY_TO_EPOCH = 3;
const MAX_WEEK_TICKS = 15;
const MAX_MONTH_TICKS = 20;
const MAX_QUARTER_TICKS = 20;

const partsOf = day => {
  const date = new Date(day * DAY_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), date: date.getUTCDate() };
};
const firstOfMonth = (year, month) => Date.UTC(year, month, 1) / DAY_MS;

export function dayLabel(day) {
  const { month, date } = partsOf(day);
  return `${date} ${MONTHS[month]}`;
}

const weekUnit = weeks => ({
  floor: day => day - ((day + DAYS_FROM_MONDAY_TO_EPOCH) % 7 + 7) % 7,
  next: day => day + 7 * weeks,
  label: dayLabel
});
const monthUnit = (months, label) => ({
  floor: day => {
    const { year, month } = partsOf(day);
    return firstOfMonth(year, month - (month % months));
  },
  next: day => {
    const { year, month } = partsOf(day);
    return firstOfMonth(year, month + months);
  },
  label
});

const UNITS = [
  { floor: day => day, next: day => day + 1, label: dayLabel, limit: MAX_WEEK_TICKS },
  { ...weekUnit(1), limit: MAX_WEEK_TICKS },
  { ...weekUnit(2), limit: MAX_WEEK_TICKS },
  { ...monthUnit(1, day => MONTHS[partsOf(day).month]), limit: MAX_MONTH_TICKS },
  { ...monthUnit(3, day => `Q${partsOf(day).month / 3 + 1}`), limit: MAX_QUARTER_TICKS },
  { ...monthUnit(12, day => String(partsOf(day).year)), limit: Infinity, hasYearLabel: true }
];

function ticksOf({ floor, next, limit }, first, last) {
  const ticks = [floor(first)];
  while (ticks.at(-1) < last && ticks.length <= limit + 1) ticks.push(next(ticks.at(-1)));
  return ticks;
}

/**
 * Chooses the finest unit whose ticks fit: days, weeks, fortnights, months, quarters, then years.
 * Returns the padded range and ticks { day, label, year }, where year is set on the first tick and when it changes.
 */
export function ganttAxis(first, last) {
  const { unit, ticks } = UNITS.map(candidate => ({ unit: candidate, ticks: ticksOf(candidate, first, last) }))
    .find(({ unit: { limit }, ticks: marks }) => marks.length - 1 <= limit);
  const years = ticks.map(day => partsOf(day).year);
  return {
    start: ticks[0],
    end: ticks.at(-1),
    ticks: ticks.slice(0, -1).map((day, index) => ({
      day,
      label: unit.label(day),
      year: !unit.hasYearLabel && years[index] !== years[index - 1] ? String(years[index]) : null
    }))
  };
}
