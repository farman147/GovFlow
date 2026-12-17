import Notification from '../models/Notification.js';

export const createNotifications = async (recipients, notification) => {
  const recipientIds = [...new Set(recipients.map((recipient) => String(recipient)).filter(Boolean))];
  if (!recipientIds.length) return [];
  return Notification.insertMany(recipientIds.map((recipient) => ({ ...notification, recipient })));
};
