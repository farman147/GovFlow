import mongoose from 'mongoose';
import Replacement from '../models/StaffReplacementRequest.js';
import GovernmentService from '../models/GovernmentService.js';
import Attendance from '../models/Attendance.js';
import AbsenceCase from '../models/AbsenceCase.js';
import Counter from '../models/Counter.js';
import User from '../models/User.js';
import TemporaryAssignment from '../models/TemporaryAssignment.js';
import AssignmentReservation from '../models/AssignmentReservation.js';
import { createNotifications } from '../services/notificationService.js';
import { getWorkDate } from '../utils/attendanceDate.js';
import { ApiError } from '../utils/apiError.js';
import { getReplacementResponseDeadline } from '../utils/replacementDeadline.js';

const ok = (res, message, data, status = 200) => res.status(status).json({ success: true, message, data });
const expire = async (request) => {
  if (request.status === 'checking' && request.responseDeadline <= new Date()) {
    const changed = await Replacement.findOneAndUpdate({ _id: request._id, status: 'checking', responseDeadline: mongoose.trusted({ $lte: new Date() }) }, { $set: { status: 'not_available' }, $unset: { activeKey: 1 } }, { new: true });
    if (changed) {
      request.status = 'not_available';
      const admins = await User.find({ role: 'admin' }).distinct('_id');
      await createNotifications(admins, { type: 'replacement_expired', title: 'Replacement request expired', message: `No eligible staff accepted ${request.service?.name || 'the service'} coverage within 10 minutes.`, entityType: 'replacement_request', entityId: request._id });
    }
  }
  return request;
};

export const status = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.serviceId)) throw new ApiError('Invalid service ID', 400);
    let request = await Replacement.findOne({ service: req.params.serviceId, workDate: getWorkDate(), status: mongoose.trusted({ $in: ['checking', 'accepted', 'confirmed', 'not_available'] }) }).sort({ createdAt: -1 }).populate('service', 'name').populate('acceptedStaff', 'name');
    if (request) request = await expire(request);
    ok(res, 'Service availability retrieved', { status: request?.status || 'unknown', request });
  } catch (e) { next(e); }
};

export const check = async (req, res, next) => {
  try {
    const { serviceId } = req.params;
    if (!mongoose.isValidObjectId(serviceId)) throw new ApiError('Invalid service ID', 400);
    const service = await GovernmentService.findOne({ _id: serviceId, isActive: true }).populate('assignedStaff', 'name department role');
    if (!service) throw new ApiError('Service not found', 404);
    const workDate = getWorkDate();
    const activeRequest = await Replacement.findOne({ service: service._id, workDate, status: mongoose.trusted({ $in: ['checking', 'accepted', 'confirmed'] }) }).sort({ createdAt: -1 }).populate('service', 'name').populate('acceptedStaff', 'name');
    if (activeRequest) { await expire(activeRequest); return ok(res, 'Availability workflow retrieved', { status: activeRequest.status, request: activeRequest }); }
    const [counters, temporaryCoverage] = await Promise.all([
      Counter.find({ services: service._id, isActive: true }).populate('assignedStaff', 'name department role'),
      TemporaryAssignment.find({ services: service._id, status: 'active', startDate: mongoose.trusted({ $lte: workDate }), endDate: mongoose.trusted({ $gte: workDate }) }).populate('alternateStaff', 'name department role'),
    ]);
    const roster = new Map();
    service.assignedStaff.forEach((staff) => roster.set(String(staff._id), staff));
    counters.flatMap((counter) => counter.assignedStaff || []).forEach((staff) => roster.set(String(staff._id), staff));
    temporaryCoverage.forEach(({ alternateStaff }) => { if (alternateStaff) roster.set(String(alternateStaff._id), alternateStaff); });
    const rosterIds = [...roster.keys()];
    const attendance = rosterIds.length ? await Attendance.find({ staff: mongoose.trusted({ $in: rosterIds }), workDate, checkOutAt: null }) : [];
    if (attendance.length) return ok(res, 'Staff available', { status: 'available' });
    if (!rosterIds.length) return ok(res, 'No staff is assigned to this service', { status: 'not_available' });
    const absences = await AbsenceCase.find({ staff: mongoose.trusted({ $in: rosterIds }), workDate, status: mongoose.trusted({ $in: ['pending', 'confirmed'] }) });
    // Missing check-in is not absence unless a configured attendance deadline has passed.
    const deadline = process.env.ATTENDANCE_CHECKIN_DEADLINE;
    if (!absences.length && (!deadline || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadline))) return ok(res, 'Attendance is not yet conclusive', { status: 'unknown' });
    if (!absences.length) {
      const tz = process.env.ATTENDANCE_TIME_ZONE || 'UTC';
      const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
      const workingDays = (process.env.ATTENDANCE_WORKDAYS || '').split(',').map((day) => Number(day.trim())).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
      const weekdayNumber = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 })[parts.weekday];
      if (!workingDays.includes(weekdayNumber)) return ok(res, 'Attendance is not yet conclusive for a non-working day', { status: 'unknown' });
      if (`${parts.hour}:${parts.minute}` < deadline) return ok(res, 'Attendance is not yet conclusive', { status: 'unknown' });
    }
    const absentStaff = absences[0]?.staff || rosterIds[0];
    if (!absentStaff) return ok(res, 'No assigned staff', { status: 'not_available' });
    let request = await Replacement.findOne({ service: service._id, originalStaff: absentStaff, workDate, status: 'checking' });
    if (!request) {
      const [counter, adminIds, candidates] = await Promise.all([
        Counter.findOne({ services: service._id, isActive: true }).select('_id counterNumber'),
        User.find({ role: 'admin' }).distinct('_id'),
        User.find({ role: 'staff', _id: mongoose.trusted({ $nin: rosterIds }), ...(service.department ? { department: service.department } : {}) }).select('_id'),
      ]);
      const now = new Date();
      const recipients = candidates.map(({ _id }) => _id);
      request = await Replacement.create({ service: service._id, originalStaff: absentStaff, counter: counter?._id || null, reason: absences[0]?.reason || 'Assigned staff member is absent or has not checked in by the configured deadline.', workDate, createdBy: req.user._id, contactedStaff: recipients, activeKey: `${service._id}:${workDate}`, createdAt: now, responseDeadline: getReplacementResponseDeadline(now) });
      await createNotifications([...adminIds, ...recipients], { type: 'replacement_request', title: 'Staff replacement request', message: `Coverage is needed for ${service.name}${counter ? ` at counter ${counter.counterNumber}` : ''}. Respond by ${request.responseDeadline.toISOString()}.`, entityType: 'replacement_request', entityId: request._id });
    }
    ok(res, 'Replacement request started', { status: request.status, request }, 201);
  } catch (e) {
    if (e.code === 11000) {
      const active = await Replacement.findOne({ service: req.params.serviceId, workDate: getWorkDate(), status: mongoose.trusted({ $in: ['checking', 'accepted', 'confirmed'] }) }).populate('service', 'name').populate('acceptedStaff', 'name');
      if (active) return ok(res, 'Existing replacement request retrieved', { status: active.status, request: active });
      return next(new ApiError('A replacement request is already active', 409));
    }
    next(e);
  }
};

export const staffList = async (req, res, next) => {
  try {
    const requests = await Replacement.find({ status: 'checking', responseDeadline: mongoose.trusted({ $gt: new Date() }), contactedStaff: req.user._id, 'responses.staff': mongoose.trusted({ $ne: req.user._id }) }).populate('service', 'name department').populate('counter', 'counterNumber name').populate('originalStaff', 'name').sort({ createdAt: -1 });
    ok(res, 'Open replacement requests retrieved', { requests });
  } catch (e) { next(e); }
};

export const respond = async (req, res, next) => {
  try {
    if (!['accept', 'decline'].includes(req.body.decision)) throw new ApiError('Decision must be accept or decline', 400);
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError('Invalid request ID', 400);
    const request = await Replacement.findOne({ _id: req.params.id, status: 'checking', responseDeadline: mongoose.trusted({ $gt: new Date() }) }).populate('service');
    if (!request) throw new ApiError('Request is no longer accepting responses', 409);
    if (!request.contactedStaff.some((staffId) => String(staffId) === String(req.user._id))) throw new ApiError('You were not contacted for this request', 403);
    if (request.responses.some((r) => String(r.staff) === String(req.user._id))) throw new ApiError('You already responded to this request', 409);
    const decision = req.body.decision === 'accept' ? 'accepted' : 'declined';
    if (decision === 'declined') {
      const declined = await Replacement.findOneAndUpdate(
        { _id: request._id, status: 'checking', responseDeadline: mongoose.trusted({ $gt: new Date() }), 'responses.staff': mongoose.trusted({ $ne: req.user._id }) },
        { $push: { responses: { staff: req.user._id, decision, respondedAt: new Date() } } },
        { new: true },
      );
      if (!declined) throw new ApiError('Request was answered or expired', 409);
      const admins = await User.find({ role: 'admin' }).distinct('_id');
      await createNotifications(admins, { type: 'replacement_declined', title: 'Staff declined coverage', message: `${req.user.name} declined coverage for ${request.service.name}.`, entityType: 'replacement_request', entityId: request._id });
      return ok(res, 'Response recorded', { request: declined });
    }
    if (request.service.assignedStaff.some((id) => String(id) === String(req.user._id)) || (request.service.department && req.user.department !== request.service.department)) throw new ApiError('You are not eligible for this service', 403);
    const [attendance, conflict, replacementActive, regularService, regularCounter] = await Promise.all([
      Attendance.findOne({ staff: req.user._id, workDate: request.workDate, checkOutAt: null }),
      AssignmentReservation.exists({ staff: req.user._id, workDate: request.workDate, active: true }),
      TemporaryAssignment.exists({ alternateStaff: req.user._id, status: 'active', startDate: mongoose.trusted({ $lte: request.workDate }), endDate: mongoose.trusted({ $gte: request.workDate }) }),
      GovernmentService.exists({ _id: request.service._id, assignedStaff: req.user._id }),
      request.counter ? Counter.exists({ _id: request.counter, assignedStaff: req.user._id }) : Promise.resolve(false),
    ]);
    if (!attendance || conflict || replacementActive || regularService || regularCounter) throw new ApiError('You must be checked in and free of conflicting assignments', 409);
    const update = { $push: { responses: { staff: req.user._id, decision, respondedAt: new Date() } } };
    if (decision === 'accepted') { update.$set = { status: 'accepted', acceptedStaff: req.user._id }; }
    const saved = await Replacement.findOneAndUpdate({ _id: request._id, status: 'checking', responseDeadline: mongoose.trusted({ $gt: new Date() }), 'responses.staff': mongoose.trusted({ $ne: req.user._id }) }, update, { new: true }).populate('service', 'name').populate('acceptedStaff', 'name');
    if (!saved) throw new ApiError('Request was answered or expired', 409);
    if (decision === 'accepted') {
      const admins = await User.find({ role: 'admin' }).distinct('_id');
      await createNotifications(admins, { type: 'replacement_accepted', title: 'Staff accepted coverage', message: `${req.user.name} accepted coverage for ${saved.service.name}; admin confirmation is required.`, entityType: 'replacement_request', entityId: saved._id });
    }
    ok(res, 'Response recorded', { request: saved });
  } catch (e) { next(e); }
};

export const adminList = async (req, res, next) => {
  try {
    const requests = await Replacement.find().populate('service', 'name department').populate('originalStaff', 'name').populate('counter', 'counterNumber name').populate('acceptedStaff', 'name department').populate('confirmedBy', 'name').populate('contactedStaff', 'name').populate('responses.staff', 'name').sort({ createdAt: -1 }).limit(100);
    for (const item of requests) await expire(item);
    ok(res, 'Replacement requests retrieved', { requests });
  } catch (e) { next(e); }
};

export const confirm = async (req, res, next) => {
  let assignmentId;
  let absenceId;
  let reserved = false;
  let claimed = false;
  let request;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError('Invalid request ID', 400);
    request = await Replacement.findOne({ _id: req.params.id, status: 'accepted' }).populate('service');
    if (!request) throw new ApiError('Only an accepted replacement can be confirmed', 409);
    const [available, conflict, replacementActive, serviceActive, regularServiceConflict, regularCounterConflict, alternate] = await Promise.all([
      Attendance.exists({ staff: request.acceptedStaff, workDate: request.workDate, checkOutAt: null }),
      AssignmentReservation.exists({ staff: request.acceptedStaff, workDate: request.workDate, active: true }),
      TemporaryAssignment.exists({ alternateStaff: request.acceptedStaff, status: 'active', startDate: mongoose.trusted({ $lte: request.workDate }), endDate: mongoose.trusted({ $gte: request.workDate }) }),
      GovernmentService.exists({ _id: request.service._id, isActive: true }),
      GovernmentService.exists({ _id: request.service._id, assignedStaff: request.acceptedStaff }),
      request.counter ? Counter.exists({ _id: request.counter, assignedStaff: request.acceptedStaff }) : Promise.resolve(false),
      User.findOne({ _id: request.acceptedStaff, role: 'staff' }).select('department'),
    ]);
    if (!available || conflict || replacementActive || !serviceActive || regularServiceConflict || regularCounterConflict || !alternate || (request.service.department && request.service.department !== alternate.department)) throw new ApiError('Replacement staff is no longer eligible or available', 409);
    assignmentId = new mongoose.Types.ObjectId();
    const claim = await Replacement.findOneAndUpdate(
      { _id: request._id, status: 'accepted' },
      { $set: { status: 'confirmed', assignment: assignmentId, confirmedBy: req.user._id, confirmedAt: new Date() } },
      { new: true },
    );
    if (!claim) throw new ApiError('Another administrator already confirmed or changed this request', 409);
    claimed = true;
    request.status = claim.status;
    request.assignment = claim.assignment;
    request.confirmedBy = claim.confirmedBy;
    request.confirmedAt = claim.confirmedAt;
    const counterIds = request.counter ? [request.counter] : [];
    const serviceIds = [request.service._id];
    let absence = await AbsenceCase.findOne({ staff: request.originalStaff, workDate: request.workDate });
    if (!absence) {
      absence = await AbsenceCase.create({ staff: request.originalStaff, workDate: request.workDate, reason: request.reason, status: 'confirmed', history: [{ action: 'replacement_confirmed', actor: req.user._id }] });
      absenceId = absence._id;
    }
    const assignment = await TemporaryAssignment.create({ _id: assignmentId, absenceCase: absence._id, absentStaff: request.originalStaff, alternateStaff: request.acceptedStaff, startDate: request.workDate, endDate: request.workDate, services: serviceIds, counters: counterIds, createdBy: req.user._id });
    absence.assignment = assignment._id;
    absence.status = 'confirmed';
    absence.history.push({ action: 'replacement_confirmed', actor: req.user._id });
    await absence.save();
    await AssignmentReservation.create({ assignment: assignmentId, staff: request.acceptedStaff, workDate: request.workDate, active: true });
    reserved = true;
    request.status = 'confirmed'; request.assignment = assignment._id; request.confirmedBy = req.user._id;
    await createNotifications([request.acceptedStaff, request.createdBy], { type: 'replacement_confirmed', title: 'Replacement assignment confirmed', message: `Coverage for ${request.service.name} is confirmed.`, entityType: 'assignment', entityId: assignment._id });
    ok(res, 'Replacement assignment confirmed', { request, assignment });
  } catch (e) {
    if (claimed) {
      if (reserved) await AssignmentReservation.updateMany({ assignment: assignmentId }, { $set: { active: false } });
      await TemporaryAssignment.findByIdAndDelete(assignmentId);
      await AbsenceCase.updateOne({ assignment: assignmentId }, { $set: { assignment: null }, $pull: { history: { action: 'replacement_confirmed', actor: req.user._id } } });
      if (absenceId) await AbsenceCase.findByIdAndDelete(absenceId);
      await Replacement.updateOne({ _id: req.params.id, status: 'confirmed', assignment: assignmentId }, { $set: { status: 'accepted', assignment: null, confirmedBy: null, confirmedAt: null } });
    }
    next(e.code === 11000 ? new ApiError('The staff member already has a conflicting assignment', 409) : e);
  }
};

export const cancel = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError('Invalid request ID', 400);
    const request = await Replacement.findOneAndUpdate(
      { _id: req.params.id, status: mongoose.trusted({ $in: ['checking', 'accepted'] }) },
      { $set: { status: 'cancelled' }, $unset: { activeKey: 1 } },
      { new: true },
    );
    if (!request) throw new ApiError('Only an active, unconfirmed request can be cancelled', 409);
    await createNotifications([...request.contactedStaff, request.createdBy], { type: 'replacement_cancelled', title: 'Replacement request cancelled', message: 'The staff replacement request has been cancelled by an administrator.', entityType: 'replacement_request', entityId: request._id });
    ok(res, 'Replacement request cancelled', { request });
  } catch (e) { next(e); }
};

export const retry = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError('Invalid request ID', 400);
    const previous = await Replacement.findOne({ _id: req.params.id, status: 'not_available' }).populate('service', 'name department isActive');
    if (!previous) throw new ApiError('Only a timed-out request can be retried', 409);
    if (!previous.service?.isActive || previous.workDate !== getWorkDate()) throw new ApiError('The service is inactive or the request is for a prior workday', 409);
    const active = await Replacement.findOne({ service: previous.service._id, workDate: previous.workDate, status: mongoose.trusted({ $in: ['checking', 'accepted', 'confirmed'] }) });
    if (active) throw new ApiError('An active replacement request already exists for this service', 409);
    const [counter, admins, candidates] = await Promise.all([
      Counter.findOne({ services: previous.service._id, isActive: true }).select('_id counterNumber'),
      User.find({ role: 'admin' }).distinct('_id'),
      User.find({ role: 'staff', _id: mongoose.trusted({ $nin: await GovernmentService.distinct('assignedStaff', { _id: previous.service._id }) }), ...(previous.service.department ? { department: previous.service.department } : {}) }).select('_id'),
    ]);
    const createdAt = new Date();
    const contactedStaff = candidates.map(({ _id }) => _id);
    const request = await Replacement.create({
      service: previous.service._id,
      originalStaff: previous.originalStaff,
      counter: counter?._id || null,
      reason: previous.reason,
      workDate: previous.workDate,
      createdBy: req.user._id,
      contactedStaff,
      activeKey: `${previous.service._id}:${previous.workDate}`,
      createdAt,
      responseDeadline: getReplacementResponseDeadline(createdAt),
    });
    await createNotifications([...admins, ...contactedStaff], {
      type: 'replacement_request',
      title: 'Staff replacement request',
      message: `Another response is requested for ${previous.service.name}. Please respond by ${request.responseDeadline.toISOString()}.`,
      entityType: 'replacement_request',
      entityId: request._id,
    });
    ok(res, 'Another replacement request was started', { request }, 201);
  } catch (e) {
    next(e.code === 11000 ? new ApiError('An active replacement request already exists for this service', 409) : e);
  }
};
