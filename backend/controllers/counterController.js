import Counter from '../models/Counter.js';
import { ApiError, assert } from '../utils/apiError.js';
import Attendance from '../models/Attendance.js';
import TemporaryAssignment from '../models/TemporaryAssignment.js';
import mongoose from 'mongoose';
import { getWorkDate } from '../utils/attendanceDate.js';

const staffCounterIds = async (user) => {
  const workDate = getWorkDate();
  const checkedIn = await Attendance.exists({ staff: user._id, workDate, checkOutAt: null });
  if (!checkedIn) return [];
  const assignments = await TemporaryAssignment.find({
    alternateStaff: user._id,
    status: 'active',
    startDate: mongoose.trusted({ $lte: workDate }),
    endDate: mongoose.trusted({ $gte: workDate }),
  }).select('counters');
  return assignments.flatMap(({ counters }) => counters);
};

const ok = (res, message, data, status = 200) =>
  res.status(status).json({ success: true, message, data });

export const list = async (req, res, next) => {
  try {
    let query = req.user?.role === 'admin'
      ? (req.query.includeInactive === 'true' ? {} : { isActive: true })
      : { isActive: true, assignedStaff: req.user._id };
    if (req.user.role === 'staff') {
      const temporaryIds = await staffCounterIds(req.user);
      query = { isActive: true, $or: [{ assignedStaff: req.user._id }, { _id: mongoose.trusted({ $in: temporaryIds }) }] };
    }
    const counters = await Counter.find(query)
      .populate('services', 'name code department averageServiceTime')
      .populate('assignedStaff', 'name email role department')
      .populate('currentToken', 'tokenNumber status service');
    ok(res, 'Counters retrieved', { counters });
  } catch (e) {
    next(e);
  }
};

export const getOne = async (req, res, next) => {
  try {
    const counter = await Counter.findById(req.params.id)
      .populate('services', 'name code department averageServiceTime')
      .populate('assignedStaff', 'name email role department')
      .populate('currentToken', 'tokenNumber status service');
    if (!counter) throw new ApiError('Counter not found', 404);
    if (req.user.role === 'staff') {
      const direct = counter.isActive && counter.assignedStaff.some((id) => String(id._id || id) === String(req.user._id));
      const temporaryIds = await staffCounterIds(req.user);
      assert(direct || temporaryIds.some((id) => String(id) === String(counter._id)), 'Counter is not assigned to you', 403);
    }
    ok(res, 'Counter retrieved', { counter });
  } catch (e) {
    next(e);
  }
};

export const create = async (req, res, next) => {
  try {
    const counter = await Counter.create(req.body);
    ok(res, 'Counter created', { counter }, 201);
  } catch (e) {
    next(e);
  }
};

export const update = async (req, res, next) => {
  try {
    const counter = await Counter.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });
    if (!counter) throw new ApiError('Counter not found', 404);
    ok(res, 'Counter updated', { counter });
  } catch (e) {
    next(e);
  }
};

export const assign = async (req, res, next) => {
  try {
    const counter = await Counter.findById(req.params.id);
    assert(counter, 'Counter not found', 404);
    assert(Array.isArray(req.body.assignedStaff), 'assignedStaff must be an array');
    counter.assignedStaff = req.body.assignedStaff;
    await counter.save();
    ok(res, 'Staff assigned', { counter });
  } catch (e) {
    next(e);
  }
};

export const changeStatus = async (req, res, next) => {
  try {
    const counter = await Counter.findById(req.params.id);
    assert(counter, 'Counter not found', 404);

    const staffIds = (counter.assignedStaff || []).map((id) => String(id._id || id));
    const temporaryIds = req.user.role === 'staff' ? await staffCounterIds(req.user) : [];
    const isAuthorized = req.user.role === 'admin' || staffIds.includes(String(req.user._id)) || temporaryIds.some((id) => String(id) === String(counter._id));

    assert(isAuthorized, 'Counter is not assigned to you', 403);
    assert(['available', 'busy', 'offline'].includes(req.body.status), 'Invalid counter status');

    counter.status = req.body.status;
    await counter.save();
    ok(res, 'Counter status updated', { counter });
  } catch (e) {
    next(e);
  }
};
