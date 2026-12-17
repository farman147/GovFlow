const timeZone = process.env.ATTENDANCE_TIME_ZONE || 'UTC';

export const getWorkDate = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

export const parseWorkDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value ? date : null;
};

export const getDateRange = (startDate, endDate) => {
  const start = parseWorkDate(startDate);
  const end = parseWorkDate(endDate);
  if (!start || !end || end < start) return null;
  const dates = [];
  for (let date = start; date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    dates.push(date.toISOString().slice(0, 10));
    if (dates.length > 366) return null;
  }
  return dates;
};
