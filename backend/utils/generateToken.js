import crypto from 'crypto';
import { getWorkDate } from './attendanceDate.js';

export const generateConfirmationCode = () => crypto.randomBytes(4).toString('hex').toUpperCase();

export const queueDate = (value) => {
  const dateKey = value === undefined
    ? getWorkDate()
    : typeof value === 'string'
      ? value.slice(0, 10)
      : new Date(value).toISOString().slice(0, 10);
  return new Date(`${dateKey}T00:00:00.000Z`);
};
