import mongoose from 'mongoose';
import AbsenceCase from '../models/AbsenceCase.js';
import Attendance from '../models/Attendance.js';
import GovernmentService from '../models/GovernmentService.js';
import TemporaryAssignment from '../models/TemporaryAssignment.js';
import { isValidObjectId } from '../utils/isValidObjectId.js';

export const getOnDutyCounterStaff = async (counters, workDate, now = new Date()) => {
  const counterIds = counters.map(({ _id }) => String(_id)).filter(isValidObjectId);
  const serviceIds = [...new Set(counters.flatMap((counter) =>
    (counter.services || [])
      .map((service) => String(service?._id || service))
      .filter(isValidObjectId)
  ))];

  const [assignments, reportedAbsences, serviceRosters] = await Promise.all([
    TemporaryAssignment.find({
      status: 'active',
      startDate: mongoose.trusted({ $lte: workDate }),
      endDate: mongoose.trusted({ $gte: workDate }),
      $or: [
        { counters: mongoose.trusted({ $in: counterIds }) },
        { services: mongoose.trusted({ $in: serviceIds }) },
      ],
    }).select('alternateStaff counters services'),
    AbsenceCase.find({ workDate, status: mongoose.trusted({ $in: ['pending', 'confirmed'] }) }).distinct('staff'),
    GovernmentService.find({ _id: mongoose.trusted({ $in: serviceIds }) }).select('assignedStaff'),
  ]);

  const serviceStaff = new Map(serviceRosters.map((service) => [
    String(service._id),
    (service.assignedStaff || []).map(String),
  ]));

  const candidateStaff = new Map(counters.map((counter) => {
    const regularStaff = (counter.assignedStaff || [])
      .map((staff) => String(staff?._id || staff))
      .filter(Boolean);
    const counterServices = (counter.services || [])
      .map((service) => String(service?._id || service))
      .filter(isValidObjectId);
    const serviceAssignedStaff = counterServices.flatMap((id) => serviceStaff.get(id) || []);
    const temporaryStaff = assignments
      .filter((assignment) =>
        assignment.counters.some((id) => String(id) === String(counter._id)) ||
        assignment.services.some((id) => counterServices.includes(String(id)))
      )
      .map(({ alternateStaff }) => String(alternateStaff));
    const candidateIds = [...new Set([...regularStaff, ...serviceAssignedStaff, ...temporaryStaff]
      .filter((id) => !reportedAbsences.some((absent) => String(absent) === id)))];
    return [String(counter._id), candidateIds];
  }));

  const allStaffIds = [...new Set([...candidateStaff.values()].flat())];
  if (!allStaffIds.length) return counters.map((counter) => ({ counter, staff: [] }));

  const attendance = await Attendance.find({
    staff: mongoose.trusted({ $in: allStaffIds }),
    workDate,
    checkInAt: mongoose.trusted({ $lte: now }),
    checkOutAt: null,
  }).populate('staff', 'name email role department');

  const onDuty = new Map(attendance.map(({ staff }) => [String(staff._id), staff]));
  return counters.map((counter) => {
    const candidateIds = candidateStaff.get(String(counter._id)) || [];
    const onDutyStaff = candidateIds
      .filter((id) => onDuty.has(String(id)))
      .map((id) => onDuty.get(String(id)))
      .filter(Boolean);

    return {
      counter,
      staff: counter.status === 'offline' ? [] : onDutyStaff,
    };
  });
};
