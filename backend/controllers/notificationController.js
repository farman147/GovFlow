import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import { ApiError } from '../utils/apiError.js';

const ok = (res, message, data) => res.json({ success: true, message, data });

export const list = async (req, res, next) => {
  try {
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const [notifications, unreadCount, total] = await Promise.all([
      Notification.find({ recipient: req.user._id }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Notification.countDocuments({ recipient: req.user._id, readAt: null }),
      Notification.countDocuments({ recipient: req.user._id }),
    ]);
    ok(res, 'Notifications retrieved', { notifications, unreadCount, page, limit, total, pages: Math.ceil(total / limit) });
  } catch (error) {
    next(error);
  }
};

export const unreadCount = async (req, res, next) => {
  try {
    const count = await Notification.countDocuments({ recipient: req.user._id, readAt: null });
    ok(res, 'Unread notification count retrieved', { unreadCount: count });
  } catch (error) {
    next(error);
  }
};

export const markRead = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError('Invalid notification ID', 400);
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true },
    );
    if (!notification) {
      const owned = await Notification.exists({ _id: req.params.id, recipient: req.user._id });
      if (!owned) throw new ApiError('Notification not found', 404);
      return ok(res, 'Notification already read', { notification: null });
    }
    ok(res, 'Notification marked as read', { notification });
  } catch (error) {
    next(error);
  }
};

export const markAllRead = async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
    );
    ok(res, 'Notifications marked as read', { modifiedCount: result.modifiedCount });
  } catch (error) {
    next(error);
  }
};
