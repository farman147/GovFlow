import { getWorkDate } from './attendanceDate.js';

export const isValidDateKey = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const appointmentDateKey = (appointment) =>
  appointment?.appointmentDateKey || new Date(appointment?.appointmentDate).toISOString().slice(0, 10);

export const isAppointmentDay = (appointment, now = new Date()) =>
  appointmentDateKey(appointment) === getWorkDate(now);
