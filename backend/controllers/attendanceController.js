import mongoose from 'mongoose';
import AbsenceCase from '../models/AbsenceCase.js';
import AssignmentRequest from '../models/AssignmentRequest.js';
import Attendance from '../models/Attendance.js';
import AssignmentReservation from '../models/AssignmentReservation.js';
import Counter from '../models/Counter.js';
import GovernmentService from '../models/GovernmentService.js';
import Notification from '../models/Notification.js';
import TemporaryAssignment from '../models/TemporaryAssignment.js';
import User from '../models/User.js';
import { createNotifications } from '../services/notificationService.js';
import { getDateRange, getWorkDate, parseWorkDate } from '../utils/attendanceDate.js';
import { ApiError } from '../utils/apiError.js';

const ok = (res, message, data, status = 200) =>
  res.status(status).json({ success: true, message, data });

const pageOptions = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  return { page, limit, skip: (page - 1) * limit };
};

const createMissedCheckInCases = async () => {
  const deadline = process.env.ATTENDANCE_CHECKIN_DEADLINE;
  const workingDays = (process.env.ATTENDANCE_WORKDAYS || '')
    .split(',')
    .map((day) => Number(day.trim()))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  if (!deadline || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadline) || !workingDays.length) return;

  const timeZone = process.env.ATTENDANCE_TIME_ZONE || 'UTC';
  const currentTime = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(new Date());
  const weekdayNumber = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[weekday];
  const localTime = `${currentTime.hour}:${currentTime.minute}`;
  if (!workingDays.includes(weekdayNumber) || localTime < deadline) return;

  const workDate = getWorkDate();
  const [serviceStaff, counterStaff, temporaryStaff, administrator, attendanceStaff, caseStaff] = await Promise.all([
    GovernmentService.distinct('assignedStaff', { isActive: true }),
    Counter.distinct('assignedStaff', { isActive: true }),
    TemporaryAssignment.distinct('alternateStaff', {
      status: 'active',
      startDate: mongoose.trusted({ $lte: workDate }),
      endDate: mongoose.trusted({ $gte: workDate }),
    }),
    User.findOne({ role: 'admin' }).select('_id'),
    Attendance.distinct('staff', { workDate }),
    AbsenceCase.distinct('staff', { workDate }),
  ]);
  if (!administrator) return;

  const alreadyHandled = new Set([...attendanceStaff, ...caseStaff].map(String));
  const assignedStaffIds = [...new Set([...serviceStaff, ...counterStaff, ...temporaryStaff].map(String))]
    .filter((staffId) => !alreadyHandled.has(staffId));
  const assignedStaff = await User.find({
    _id: mongoose.trusted({ $in: assignedStaffIds }),
    role: 'staff',
  }).select('name');
  const administrators = await User.find({ role: 'admin' }).distinct('_id');
  const insertedCases = await Promise.all(assignedStaff.map(async (staffMember) => {
    try {
      const result = await AbsenceCase.updateOne(
        { staff: staffMember._id, workDate },
        {
          $setOnInsert: {
            staff: staffMember._id,
            workDate,
            caseType: 'missed_check_in',
            reason: 'No check-in was recorded by the configured attendance deadline.',
            status: 'pending',
            history: [{ action: 'missed_check_in_detected', actor: administrator._id }],
          },
        },
        { upsert: true },
      );
      return result.upsertedCount ? { staffMember, absenceId: result.upsertedId } : null;
    } catch (error) {
      if (error.code === 11000) return null;
      throw error;
    }
  }));
  const notifications = insertedCases.filter(Boolean).flatMap(({ staffMember, absenceId }) =>
    administrators.map((recipient) => ({
      recipient,
      type: 'missed_check_in',
      title: 'Missed staff check-in',
      message: `${staffMember.name || 'A staff member'} has no attendance record for ${workDate}.`,
      entityType: 'absence',
      entityId: absenceId,
    }))
  );
  if (notifications.length) await Notification.insertMany(notifications);
};

export const staffAttendance = async (req, res, next) => {
  try {
    const workDate = getWorkDate();
    const { page, limit, skip } = pageOptions(req.query);
    const [today, records, total] = await Promise.all([
      Attendance.findOne({ staff: req.user._id, workDate }),
      Attendance.find({ staff: req.user._id }).sort({ workDate: -1 }).skip(skip).limit(limit),
      Attendance.countDocuments({ staff: req.user._id }),
    ]);
    const absence = await AbsenceCase.findOne({ staff: req.user._id, workDate })
      .select('workDate status createdAt');
    const coverage = await TemporaryAssignment.findOne({
      absentStaff: req.user._id,
      status: 'active',
      startDate: mongoose.trusted({ $lte: workDate }),
      endDate: mongoose.trusted({ $gte: workDate }),
    }).populate('alternateStaff', 'name department');
    ok(res, 'Attendance retrieved', {
      workDate,
      today,
      absence,
      coverage,
      history: { records, page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
};

export const checkIn = async (req, res, next) => {
  try {
    const workDate = getWorkDate();
    const [existing, absence] = await Promise.all([
      Attendance.exists({ staff: req.user._id, workDate }),
      AbsenceCase.exists({ staff: req.user._id, workDate, status: mongoose.trusted({ $in: ['pending', 'confirmed'] }) }),
    ]);
    if (existing) throw new ApiError('You have already checked in for today', 409);
    if (absence) throw new ApiError('An absence case is already under review for today', 409);

    const attendance = await Attendance.create({
      staff: req.user._id,
      workDate,
      checkInAt: new Date(),
    });
    ok(res, 'Check-in recorded', { attendance }, 201);
  } catch (error) {
    next(error.code === 11000 ? new ApiError('You have already checked in for today', 409) : error);
  }
};

export const checkOut = async (req, res, next) => {
  try {
    const workDate = getWorkDate();
    const attendance = await Attendance.findOne({ staff: req.user._id, workDate });
    if (!attendance) throw new ApiError('Check in before checking out', 409);
    if (attendance.checkOutAt) throw new ApiError('You have already checked out for today', 409);
    attendance.checkOutAt = new Date();
    await attendance.save();
    ok(res, 'Check-out recorded', { attendance });
  } catch (error) {
    next(error);
  }
};

export const reportAbsence = async (req, res, next) => {
  try {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 1 || reason.length > 1000) {
      throw new ApiError('Absence reason is required and must not exceed 1000 characters', 400);
    }
    const workDate = getWorkDate();
    if (await Attendance.exists({ staff: req.user._id, workDate })) {
      throw new ApiError('An attendance record already exists for today', 409);
    }
    const existingCase = await AbsenceCase.findOne({ staff: req.user._id, workDate }).select('+reason');
    if (existingCase?.caseType === 'missed_check_in' && existingCase.status === 'pending') {
      existingCase.caseType = 'reported';
      existingCase.reason = reason;
      existingCase.history.push({ action: 'reported', actor: req.user._id });
      await existingCase.save();
      ok(res, 'Absence details added to the pending case', { absence: existingCase });
      return;
    }
    if (existingCase) throw new ApiError('An absence case already exists for today', 409);

    const absence = await AbsenceCase.create({
      staff: req.user._id,
      workDate,
      reason,
      history: [{ action: 'reported', actor: req.user._id }],
    });
    const administrators = await User.find({ role: 'admin' }).select('_id');
    await createNotifications(administrators.map(({ _id }) => _id), {
      type: 'absence_reported',
      title: 'Staff absence reported',
      message: `${req.user.name} reported an absence for ${workDate}.`,
      entityType: 'absence',
      entityId: absence._id,
    });
    ok(res, 'Absence reported for administrator review', { absence }, 201);
  } catch (error) {
    next(error.code === 11000 ? new ApiError('An absence case already exists for today', 409) : error);
  }
};

export const adminAttendance = async (req, res, next) => {
  try {
    const requestedDate = typeof req.query.workDate === 'string' ? parseWorkDate(req.query.workDate) : null;
    if (req.query.workDate && !requestedDate) throw new ApiError('workDate must be a valid YYYY-MM-DD date', 400);
    await createMissedCheckInCases();
    const { page, limit, skip } = pageOptions(req.query);
    const workDate = requestedDate ? req.query.workDate : getWorkDate();
    const [records, total] = await Promise.all([
      Attendance.find({ workDate }).populate('staff', 'name email department').sort({ checkInAt: -1 }).skip(skip).limit(limit),
      Attendance.countDocuments({ workDate }),
    ]);
    ok(res, 'Attendance records retrieved', {
      workDate,
      records,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    next(error);
  }
};

export const absences = async (req, res, next) => {
  try {
    const { page, limit, skip } = pageOptions(req.query);
    const query = {};
    if (req.query.status && !['pending', 'confirmed', 'dismissed', 'resolved'].includes(req.query.status)) {
      throw new ApiError('Unsupported absence status filter', 400);
    }
    if (req.query.status) {
      query.status = req.query.status;
    }
    await createMissedCheckInCases();
    const [cases, total] = await Promise.all([
      AbsenceCase.find(query).select('+reason').populate('staff', 'name email department')
        .populate({ path: 'assignment', populate: { path: 'alternateStaff', select: 'name email department' } })
        .sort({ createdAt: -1 }).skip(skip).limit(limit),
      AbsenceCase.countDocuments(query),
    ]);
    const requests = cases.length
      ? await AssignmentRequest.find({ absenceCase: mongoose.trusted({ $in: cases.map(({ _id }) => _id) }) })
        .populate('requestedStaff', 'name email department')
        .sort({ createdAt: -1 })
      : [];
    const requestsByCase = new Map();
    requests.forEach((request) => {
      const caseId = String(request.absenceCase);
      requestsByCase.set(caseId, [...(requestsByCase.get(caseId) || []), request]);
    });
    ok(res, 'Absence cases retrieved', {
      cases: cases.map((absence) => ({
        ...absence.toObject(),
        assignmentRequests: requestsByCase.get(String(absence._id)) || [],
      })),
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    next(error);
  }
};

export const createAssignmentRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.body.staffId)) throw new ApiError('Select a valid staff member', 400);
    const absence = await AbsenceCase.findById(req.params.id);
    if (!absence) throw new ApiError('Absence case not found', 404);
    if (absence.status !== 'confirmed' || absence.assignment) {
      throw new ApiError('Confirm the absence case and ensure it has no accepted coverage first', 409);
    }
    const dates = getDateRange(req.body.startDate || absence.workDate, req.body.endDate || absence.workDate);
    if (!dates || dates[0] < absence.workDate) {
      throw new ApiError('Request dates must be valid, ordered, and no earlier than the absence date (maximum 366 days)', 400);
    }

    const [absentStaff, requestedStaff, services] = await Promise.all([
      User.findOne({ _id: absence.staff, role: 'staff' }),
      User.findOne({ _id: req.body.staffId, role: 'staff' }),
      GovernmentService.find({ assignedStaff: absence.staff, isActive: true }).select('_id'),
    ]);
    if (!absentStaff || !requestedStaff) throw new ApiError('Staff accounts must exist and have the staff role', 400);
    if (String(absentStaff._id) === String(requestedStaff._id)) throw new ApiError('The absent staff member cannot cover themselves', 400);
    if (!absentStaff.department || absentStaff.department !== requestedStaff.department) {
      throw new ApiError('Coverage requests can only be sent to staff in the same department', 400);
    }

    const serviceIds = services.map(({ _id }) => _id);
    const counterScopes = [{ assignedStaff: absentStaff._id }];
    if (serviceIds.length) counterScopes.push({ services: mongoose.trusted({ $in: serviceIds }) });
    const counters = await Counter.find({ isActive: true, $or: counterScopes })
      .select('_id counterNumber assignedStaff');
    if (!services.length && !counters.length) {
      throw new ApiError('The absent staff member has no active service or counter assignment to cover', 409);
    }

    const [regularServiceConflict, regularCounterConflict, dateConflict] = await Promise.all([
      GovernmentService.exists({
        _id: mongoose.trusted({ $in: services.map(({ _id }) => _id) }),
        assignedStaff: requestedStaff._id,
      }),
      Counter.exists({
        _id: mongoose.trusted({ $in: counters.map(({ _id }) => _id) }),
        assignedStaff: requestedStaff._id,
      }),
      AssignmentReservation.exists({
        staff: requestedStaff._id,
        workDate: mongoose.trusted({ $in: dates }),
        active: true,
      }),
    ]);
    if (regularServiceConflict || regularCounterConflict || dateConflict) {
      throw new ApiError('This staff member is already assigned to the service, counter, or another temporary assignment', 409);
    }

    const request = await AssignmentRequest.create({
      absenceCase: absence._id,
      requestedBy: req.user._id,
      absentStaff: absentStaff._id,
      requestedStaff: requestedStaff._id,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
    });
    await createNotifications([requestedStaff._id], {
      type: 'coverage_request',
      title: 'Temporary coverage request',
      message: `${req.user.name} asks you to cover ${absentStaff.name} from ${dates[0]} through ${dates[dates.length - 1]}. Please accept or decline in your staff dashboard.`,
      entityType: 'assignment_request',
      entityId: request._id,
    });
    absence.history.push({ action: 'coverage_requested', actor: req.user._id, note: `Request sent to ${requestedStaff.name}` });
    await absence.save();
    ok(res, 'Coverage request sent to staff member', { request }, 201);
  } catch (error) {
    next(error.code === 11000 ? new ApiError('A pending request already exists for this staff member', 409) : error);
  }
};

export const staffAssignmentRequests = async (req, res, next) => {
  try {
    const { page, limit, skip } = pageOptions(req.query);
    const query = { requestedStaff: req.user._id };
    if (req.query.status && !['pending', 'accepted', 'declined', 'cancelled'].includes(req.query.status)) {
      throw new ApiError('Unsupported assignment request status', 400);
    }
    if (req.query.status) query.status = req.query.status;
    const [requests, total] = await Promise.all([
      AssignmentRequest.find(query)
        .populate('absentStaff', 'name department')
        .populate('absenceCase', 'workDate')
        .sort({ createdAt: -1 }).skip(skip).limit(limit),
      AssignmentRequest.countDocuments(query),
    ]);
    ok(res, 'Coverage requests retrieved', {
      requests,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    next(error);
  }
};

export const respondToAssignmentRequest = async (req, res, next) => {
  let assignment;
  let reservationAssignmentId;
  let committed = false;
  let request;
  try {
    if (!['accept', 'decline'].includes(req.body.decision)) {
      throw new ApiError('Decision must be accept or decline', 400);
    }
    request = await AssignmentRequest.findOne({
      _id: req.params.id,
      requestedStaff: req.user._id,
      status: 'pending',
    });
    if (!request) throw new ApiError('Pending coverage request not found', 404);
    if (req.body.decision === 'decline') {
      const declined = await AssignmentRequest.findOneAndUpdate(
        { _id: request._id, requestedStaff: req.user._id, status: 'pending' },
        { $set: { status: 'declined', respondedAt: new Date() } },
        { new: true },
      );
      if (!declined) throw new ApiError('This coverage request has already been answered', 409);
      await AbsenceCase.updateOne(
        { _id: request.absenceCase },
        { $push: { history: { action: 'coverage_declined', actor: req.user._id, note: `${req.user.name} declined the coverage request` } } },
      );
      await createNotifications([request.requestedBy], {
        type: 'coverage_response',
        title: 'Coverage request declined',
        message: `${req.user.name} declined the temporary coverage request.`,
        entityType: 'assignment_request',
        entityId: request._id,
      });
      ok(res, 'Coverage request declined', { request: declined });
      return;
    }

    const absence = await AbsenceCase.findOne({ _id: request.absenceCase, status: 'confirmed', assignment: null });
    if (!absence) throw new ApiError('This absence case already has an accepted alternate or is no longer open', 409);
    const dates = getDateRange(request.startDate, request.endDate);
    if (!dates) throw new ApiError('Coverage request has an invalid date range', 409);
    const [absentStaff, alternateStaff, services] = await Promise.all([
      User.findOne({ _id: absence.staff, role: 'staff' }),
      User.findOne({ _id: request.requestedStaff, role: 'staff' }),
      GovernmentService.find({ assignedStaff: absence.staff, isActive: true }).select('_id'),
    ]);
    if (!absentStaff || !alternateStaff || absentStaff.department !== alternateStaff.department) {
      throw new ApiError('You are not eligible for this coverage assignment', 403);
    }

    const serviceIds = services.map(({ _id }) => _id);
    const counterScopes = [{ assignedStaff: absentStaff._id }];
    if (serviceIds.length) counterScopes.push({ services: mongoose.trusted({ $in: serviceIds }) });
    const counters = await Counter.find({ isActive: true, $or: counterScopes })
      .select('_id counterNumber assignedStaff');
    if (!services.length && !counters.length) {
      throw new ApiError('The absent staff member no longer has an active assignment to cover', 409);
    }
    const [regularServiceConflict, regularCounterConflict] = await Promise.all([
      GovernmentService.exists({
        _id: mongoose.trusted({ $in: serviceIds }),
        assignedStaff: alternateStaff._id,
      }),
      Counter.exists({
        _id: mongoose.trusted({ $in: counters.map(({ _id }) => _id) }),
        assignedStaff: alternateStaff._id,
      }),
    ]);
    if (regularServiceConflict || regularCounterConflict) {
      throw new ApiError('You are no longer available because you have a regular assignment to this service or counter', 409);
    }
    const reservationRows = dates.map((workDate) => ({
      assignment: new mongoose.Types.ObjectId(),
      staff: alternateStaff._id,
      workDate,
      active: true,
    }));
    const assignmentId = reservationRows[0].assignment;
    reservationAssignmentId = assignmentId;
    await AssignmentReservation.insertMany(reservationRows, { ordered: false });

    assignment = await TemporaryAssignment.create({
      _id: assignmentId,
      absenceCase: absence._id,
      absentStaff: absentStaff._id,
      alternateStaff: alternateStaff._id,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      services: serviceIds,
      counters: counters.map(({ _id }) => _id),
      createdBy: request.requestedBy,
    });
    const claimedAbsence = await AbsenceCase.findOneAndUpdate(
      { _id: absence._id, status: 'confirmed', assignment: null },
      {
        $set: { assignment: assignment._id },
        $push: { history: { action: 'coverage_accepted', actor: alternateStaff._id, note: `${alternateStaff.name} accepted the coverage request` } },
      },
      { new: true },
    );
    if (!claimedAbsence) throw new ApiError('Another staff member accepted coverage first', 409);

    const accepted = await AssignmentRequest.findOneAndUpdate(
      { _id: request._id, requestedStaff: req.user._id, status: 'pending' },
      { $set: { status: 'accepted', assignment: assignment._id, respondedAt: new Date() } },
      { new: true },
    );
    if (!accepted) throw new ApiError('This coverage request has already been answered', 409);
    committed = true;

    await AssignmentRequest.updateMany(
      { absenceCase: absence._id, _id: mongoose.trusted({ $ne: request._id }), status: 'pending' },
      { $set: { status: 'cancelled', respondedAt: new Date() } },
    );
    await Promise.all(counters.map((counter) => createNotifications(counter.assignedStaff, {
      type: 'counter_staffing',
      title: 'Counter staffing updated',
      message: `${alternateStaff.name} accepted coverage at counter ${counter.counterNumber} from ${dates[0]} through ${dates[dates.length - 1]}.`,
      entityType: 'assignment',
      entityId: assignment._id,
      counter: counter._id,
    })));
    await createNotifications([request.requestedBy, absentStaff._id], {
      type: 'coverage_accepted',
      title: 'Temporary coverage confirmed',
      message: `${alternateStaff.name} will cover ${absentStaff.name} from ${dates[0]} through ${dates[dates.length - 1]}.`,
      entityType: 'assignment',
      entityId: assignment._id,
    });
    ok(res, 'Coverage request accepted', { request: accepted, assignment }, 201);
  } catch (error) {
    if (reservationAssignmentId && !committed) {
      await AssignmentReservation.updateMany(
        { assignment: reservationAssignmentId, active: true },
        { $set: { active: false } },
      );
      if (!request?.assignment || String(request.assignment) !== String(reservationAssignmentId)) {
        await TemporaryAssignment.findByIdAndDelete(reservationAssignmentId);
        await AbsenceCase.updateOne(
          { _id: request?.absenceCase, assignment: reservationAssignmentId },
          { $set: { assignment: null } },
        );
      }
    }
    if (error.code === 11000 || error.writeErrors?.some((writeError) => writeError.code === 11000)) {
      next(new ApiError('You are no longer available for these dates or another staff member already accepted', 409));
      return;
    }
    next(error);
  }
};

export const absenceAction = async (req, res, next) => {
  try {
    const { action } = req.params;
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const absence = await AbsenceCase.findById(req.params.id).select('+reason');
    if (!absence) throw new ApiError('Absence case not found', 404);

    if (action === 'confirm') {
      if (absence.status !== 'pending') throw new ApiError('Only pending cases can be confirmed', 409);
      absence.status = 'confirmed';
    } else if (action === 'dismiss') {
      if (!['pending', 'confirmed'].includes(absence.status)) throw new ApiError('This case cannot be dismissed', 409);
      absence.status = 'dismissed';
      if (absence.assignment) await restoreAssignment(absence.assignment, req.user._id);
    } else if (action === 'notify') {
      const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
      if (message.length < 1 || message.length > 500) throw new ApiError('Notification message is required and must not exceed 500 characters', 400);
      if (!['pending', 'confirmed'].includes(absence.status)) throw new ApiError('Only open cases can be used to notify staff', 409);
      await createNotifications([absence.staff], {
        type: 'absence_update',
        title: 'Absence case update',
        message,
        entityType: 'absence',
        entityId: absence._id,
      });
    } else if (action === 'resolve') {
      if (!['pending', 'confirmed'].includes(absence.status)) throw new ApiError('This case is already closed', 409);
      if (absence.assignment && await TemporaryAssignment.exists({ _id: absence.assignment, status: 'active' })) {
        throw new ApiError('Restore the active temporary assignment before resolving this case', 409);
      }
      absence.status = 'resolved';
    } else if (action === 'restore') {
      if (!absence.assignment) throw new ApiError('This case has no temporary assignment to restore', 409);
      const restored = await restoreAssignment(absence.assignment, req.user._id);
      if (!restored) throw new ApiError('This temporary assignment is already restored', 409);
      absence.status = 'resolved';
    } else {
      throw new ApiError('Unsupported absence action', 400);
    }

    if (['dismiss', 'resolve', 'restore'].includes(action)) {
      await AssignmentRequest.updateMany(
        { absenceCase: absence._id, status: 'pending' },
        { $set: { status: 'cancelled', respondedAt: new Date() } },
      );
    }
    const historyNote = action === 'notify' && typeof req.body.message === 'string'
      ? req.body.message.trim().slice(0, 500)
      : note;
    absence.history.push({ action, actor: req.user._id, note: historyNote });
    await absence.save();
    ok(res, `Absence case ${action}d`, { absence });
  } catch (error) {
    next(error);
  }
};

const restoreAssignment = async (assignmentId, actorId) => {
  const assignment = await TemporaryAssignment.findOneAndUpdate(
    { _id: assignmentId, status: 'active' },
    { $set: { status: 'restored', restoredBy: actorId, restoredAt: new Date() } },
    { new: true },
  );
  if (!assignment) return null;
  try {
    await AssignmentReservation.updateMany({ assignment: assignment._id, active: true }, { $set: { active: false } });
  } catch (error) {
    await TemporaryAssignment.updateOne(
      { _id: assignment._id, status: 'restored' },
      { $set: { status: 'active', restoredBy: null, restoredAt: null } },
    );
    throw error;
  }
  return assignment;
};

export const assignAlternate = async (req, res, next) => {
  let assignment;
  try {
    if (!mongoose.isValidObjectId(req.body.alternateStaffId)) throw new ApiError('A valid alternate staff member is required', 400);
    const absence = await AbsenceCase.findById(req.params.id);
    if (!absence) throw new ApiError('Absence case not found', 404);
    if (absence.status !== 'confirmed') throw new ApiError('Confirm the absence case before assigning alternate staff', 409);
    if (absence.assignment) throw new ApiError('An alternate is already assigned to this case', 409);

    const dates = getDateRange(req.body.startDate || absence.workDate, req.body.endDate || absence.workDate);
    if (!dates || dates[0] < absence.workDate) {
      throw new ApiError('Assignment dates must be valid, ordered, and no earlier than the absence date (maximum 366 days)', 400);
    }
    const [absentStaff, alternateStaff, services] = await Promise.all([
      User.findOne({ _id: absence.staff, role: 'staff' }),
      User.findOne({ _id: req.body.alternateStaffId, role: 'staff' }),
      GovernmentService.find({ assignedStaff: absence.staff, isActive: true }).select('_id'),
    ]);
    if (!absentStaff || !alternateStaff) throw new ApiError('Both accounts must be active staff accounts', 400);
    if (String(absentStaff._id) === String(alternateStaff._id)) throw new ApiError('The absent staff member cannot be their own alternate', 400);
    if (!absentStaff.department || absentStaff.department !== alternateStaff.department) {
      throw new ApiError('Alternate staff must belong to the same department', 400);
    }
    const serviceIds = services.map(({ _id }) => _id);
    const counterScopes = [{ assignedStaff: absence.staff }];
    if (serviceIds.length) counterScopes.push({ services: mongoose.trusted({ $in: serviceIds }) });
    const counters = await Counter.find({ isActive: true, $or: counterScopes })
      .select('_id counterNumber assignedStaff');
    if (!services.length && !counters.length) {
      throw new ApiError('The absent staff member has no explicit service or counter assignment to cover', 409);
    }
    const [serviceConflict, counterConflict] = await Promise.all([
      GovernmentService.exists({
        _id: mongoose.trusted({ $in: services.map(({ _id }) => _id) }),
        assignedStaff: alternateStaff._id,
      }),
      Counter.exists({
        _id: mongoose.trusted({ $in: counters.map(({ _id }) => _id) }),
        assignedStaff: alternateStaff._id,
      }),
    ]);
    if (serviceConflict || counterConflict) {
      throw new ApiError('Alternate staff already has a regular assignment to this service or counter', 409);
    }

    assignment = await TemporaryAssignment.create({
      absenceCase: absence._id,
      absentStaff: absentStaff._id,
      alternateStaff: alternateStaff._id,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      services: services.map(({ _id }) => _id),
      counters: counters.map(({ _id }) => _id),
      createdBy: req.user._id,
    });
    try {
      await AssignmentReservation.insertMany(dates.map((workDate) => ({
        assignment: assignment._id,
        staff: alternateStaff._id,
        workDate,
        active: true,
      })), { ordered: false });
    } catch (error) {
      await AssignmentReservation.deleteMany({ assignment: assignment._id });
      await TemporaryAssignment.findByIdAndDelete(assignment._id);
      assignment = null;
      if (error.code === 11000 || error.writeErrors?.some((writeError) => writeError.code === 11000)) {
        throw new ApiError('Alternate staff already has a conflicting temporary assignment during this period', 409);
      }
      throw error;
    }

    try {
      absence.assignment = assignment._id;
      absence.history.push({ action: 'assigned', actor: req.user._id });
      await absence.save();
    } catch (error) {
      await AssignmentReservation.deleteMany({ assignment: assignment._id });
      await TemporaryAssignment.findByIdAndDelete(assignment._id);
      assignment = null;
      throw error;
    }

    await createNotifications([alternateStaff._id], {
      type: 'temporary_assignment',
      title: 'Temporary service assignment',
      message: `You have been assigned to cover ${absentStaff.name} from ${dates[0]} through ${dates[dates.length - 1]}.`,
      entityType: 'assignment',
      entityId: assignment._id,
    });
    await Promise.all(counters.map((counter) => createNotifications(counter.assignedStaff, {
      type: 'counter_staffing',
      title: 'Counter staffing updated',
      message: `Temporary coverage is assigned for ${counter.counterNumber} from ${dates[0]} through ${dates[dates.length - 1]}.`,
      entityType: 'assignment',
      entityId: assignment._id,
      counter: counter._id,
    })));

    ok(res, 'Alternate staff assigned', { assignment }, 201);
  } catch (error) {
    next(error);
  }
};

export const listStaff = async (req, res, next) => {
  try {
    const department = typeof req.query.department === 'string' ? req.query.department : undefined;
    const staff = await User.find({ role: 'staff', ...(department ? { department } : {}) })
      .select('name email department').sort({ name: 1 });
    ok(res, 'Staff list retrieved', { staff });
  } catch (error) {
    next(error);
  }
};
