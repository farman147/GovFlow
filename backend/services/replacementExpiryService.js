import Replacement from '../models/StaffReplacementRequest.js';
import User from '../models/User.js';
import mongoose from 'mongoose';
import { createNotifications } from './notificationService.js';

// Atomic state transition makes this safe to run repeatedly or on multiple app instances.
export const processOverdueReplacementRequests = async (now = new Date()) => {
  const due = await Replacement.find({ status: 'checking', responseDeadline: mongoose.trusted({ $lte: now }) })
    .select('_id service contactedStaff createdBy');
  if (!due.length) return 0;
  const admins = await User.find({ role: 'admin' }).distinct('_id');
  let expiredCount = 0;
  for (const request of due) {
    const transitioned = await Replacement.findOneAndUpdate(
      { _id: request._id, status: 'checking', responseDeadline: mongoose.trusted({ $lte: now }) },
      { $set: { status: 'not_available' }, $unset: { activeKey: 1 } },
      { new: true },
    );
    if (!transitioned) continue;
    expiredCount += 1;
    await createNotifications(admins, {
      type: 'replacement_expired',
      title: 'Replacement request expired',
      message: 'No eligible staff accepted the replacement request within 10 minutes.',
      entityType: 'replacement_request',
      entityId: request._id,
    });
    await createNotifications([...request.contactedStaff, request.createdBy], {
      type: 'replacement_expired',
      title: 'Replacement request closed',
      message: 'The ten-minute response window has ended.',
      entityType: 'replacement_request',
      entityId: request._id,
    });
  }
  return expiredCount;
};
