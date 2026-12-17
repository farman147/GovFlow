import mongoose from 'mongoose';
import Appointment from '../models/Appointment.js';
import GovernmentService from '../models/GovernmentService.js';
import Token from '../models/Token.js';
import { ApiError, assert } from '../utils/apiError.js';
import * as queue from '../services/queueService.js';
import Counter from '../models/Counter.js';
import TemporaryAssignment from '../models/TemporaryAssignment.js';
import { getWorkDate } from '../utils/attendanceDate.js';
import { appointmentDateKey, isAppointmentDay, isValidDateKey } from '../utils/appointmentDate.js';

const ok = (res, message, data, status = 200) =>
  res.status(status).json({ success: true, message, data });

export const create = async (req, res, next) => {
  try {
    const { serviceId, appointmentDate, appointmentTime, applicantName, phone, notes } = req.body;
    assert(serviceId && appointmentDate && appointmentTime, 'serviceId, appointmentDate and appointmentTime are required');

    assert(isValidDateKey(appointmentDate), 'appointmentDate must be a valid YYYY-MM-DD date');
    assert(appointmentDate >= getWorkDate(), 'Appointment date must be today or later');
    const date = new Date(`${appointmentDate}T00:00:00.000Z`);

    const service = await GovernmentService.findById(serviceId);
    assert(service?.isActive, 'Active service not found', 404);

    const appointment = await Appointment.create({
      citizen: req.user._id,
      service: serviceId,
      applicantName: applicantName || req.user.name,
      phone: phone || req.user.phone || '',
      notes: notes || '',
      appointmentDate: date,
      appointmentDateKey: appointmentDate,
      appointmentTime
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('service', 'name code department estimatedProcessingTime averageServiceDuration averageServiceTime fee operatingHours requiredDocuments')
      .populate('citizen', 'name email phone');

    ok(res, 'Appointment scheduled successfully', { appointment: populated }, 201);
  } catch (e) {
    next(e);
  }
};

export const mine = async (req, res, next) => {
  try {
    const appointments = await Appointment.find({ citizen: req.user._id })
      .populate('service', 'name code department estimatedProcessingTime averageServiceDuration averageServiceTime fee operatingHours requiredDocuments')
      .populate('citizen', 'name email phone')
      .populate('token', 'tokenNumber status estimatedWaitTime')
      .sort('-appointmentDate -createdAt');

    ok(res, 'Appointments retrieved', { appointments });
  } catch (e) {
    next(e);
  }
};

export const getOne = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('service')
      .populate('citizen', 'name email phone')
      .populate('token', 'tokenNumber status estimatedWaitTime');

    if (!appointment) throw new ApiError('Appointment not found', 404);
    if (req.user.role === 'staff') await assertStaffAppointmentAccess(req.user, appointment);
    else assert(req.user.role === 'admin' || (req.user.role === 'citizen' && String(appointment.citizen._id || appointment.citizen) === String(req.user._id)), 'Not authorized', 403);

    ok(res, 'Appointment retrieved', { appointment });
  } catch (e) {
    next(e);
  }
};

export const cancel = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    assert(appointment, 'Appointment not found', 404);
    if (req.user.role === 'staff') await assertStaffAppointmentAccess(req.user, appointment);
    else assert(req.user.role === 'admin' || String(appointment.citizen) === String(req.user._id), 'Not authorized', 403);
    assert(appointment.status === 'scheduled', 'Only scheduled appointments can be cancelled', 409);

    appointment.status = 'cancelled';
    await appointment.save();

    ok(res, 'Appointment cancelled', { appointment });
  } catch (e) {
    next(e);
  }
};

export const checkIn = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('service')
      .populate('citizen', 'name email phone');

    assert(appointment, 'Appointment not found', 404);
    if (req.user.role === 'staff') await assertStaffAppointmentAccess(req.user, appointment);
    else assert(req.user.role === 'admin' || String(appointment.citizen._id || appointment.citizen) === String(req.user._id), 'Not authorized', 403);
    assert(appointment.status === 'scheduled', 'Appointment cannot be checked in (status: ' + appointment.status + ')', 409);
    const apptDateStr = appointmentDateKey(appointment);
    assert(isAppointmentDay(appointment), 'Appointment can only be checked in on its scheduled date (' + apptDateStr + ')', 409);
    const claimed = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: 'scheduled', token: null },
      { $set: { status: 'checked_in' } },
      { new: true },
    );
    assert(claimed, 'Appointment is already being checked in or has changed status', 409);
    let token;
    try {
      token = await queue.generateNextTokenNumber(appointment.service, appointment.citizen, {
        appointment: appointment._id,
        priority: req.body?.priority || 'normal',
        notes: appointment.notes,
      });
      claimed.token = token._id;
      await claimed.save();
    } catch (error) {
      await Appointment.updateOne({ _id: appointment._id, status: 'checked_in', token: null }, { $set: { status: 'scheduled' } });
      if (token?._id) await Token.findByIdAndDelete(token._id);
      throw error;
    }
    appointment.status = claimed.status;
    appointment.token = token._id;

    req.app.get('io')?.to(`service:${appointment.service._id}`).emit('queueUpdated', {
      serviceId: String(appointment.service._id)
    });

    ok(res, 'Appointment checked in and token generated', { appointment, token });
  } catch (e) {
    next(e);
  }
};

export const complete = async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id)
      .populate('service', 'name code department estimatedProcessingTime averageServiceDuration averageServiceTime fee operatingHours requiredDocuments')
      .populate('citizen', 'name email phone');

    assert(appointment, 'Appointment not found', 404);
    assert(['admin', 'staff'].includes(req.user.role), 'Only staff or administrators can complete appointments', 403);
    if (req.user.role === 'staff') {
      await assertStaffAppointmentAccess(req.user, appointment);
      assert(isAppointmentDay(appointment), 'Staff can only complete appointments on their scheduled date (' + appointmentDateKey(appointment) + ')', 409);
    }
    assert(appointment.status === 'checked_in' || appointment.status === 'completed', 'Appointment must be checked in before it can be completed', 409);

    if (appointment.status !== 'completed') {
      appointment.status = 'completed';
      assert(appointment.token, 'The appointment must have a queue token before completion', 409);
      const token = await Token.findById(appointment.token);
      assert(token && token.status === 'in_service', 'The appointment token must be in service before completion', 409);
      await queue.completeToken(token);
      await appointment.save();
    }

    req.app.get('io')?.to(`service:${appointment.service?._id || appointment.service}`).emit('queueUpdated', {
      serviceId: String(appointment.service?._id || appointment.service)
    });

    ok(res, 'Appointment completed successfully', { appointment });
  } catch (e) {
    next(e);
  }
};

async function assertStaffAppointmentAccess(staff, appointment) {
  const serviceId = appointment.service?._id || appointment.service;
  const [serviceAssigned, counterAssigned, temporaryAssignment] = await Promise.all([
    GovernmentService.exists({ _id: serviceId, assignedStaff: staff._id, isActive: true }),
    Counter.exists({ services: serviceId, assignedStaff: staff._id, isActive: true }),
    TemporaryAssignment.exists({ alternateStaff: staff._id, services: serviceId, status: 'active', startDate: mongoose.trusted({ $lte: getWorkDate() }), endDate: mongoose.trusted({ $gte: getWorkDate() }) }),
  ]);
  assert(serviceAssigned || counterAssigned || temporaryAssignment, 'This appointment is not assigned to your service roster', 403);
}
