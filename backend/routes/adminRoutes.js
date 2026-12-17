import { Router } from 'express';
import * as c from '../controllers/adminController.js';
import * as attendance from '../controllers/attendanceController.js';
import * as replacement from '../controllers/replacementController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';

const r = Router();
r.use(protect, authorize('admin'));
r.get('/dashboard', c.dashboard);
r.post('/services-with-staff', c.createServiceWithStaff);
r.get('/services/:id/statistics', c.serviceStatistics);
r.get('/users', c.users);
r.put('/users/:id/password', c.resetStaffPassword);
r.get('/appointments', c.appointments);
r.get('/attendance', attendance.adminAttendance);
r.get('/replacement-requests', replacement.adminList);
r.post('/replacement-requests/:id/confirm', replacement.confirm);
r.post('/replacement-requests/:id/cancel', replacement.cancel);
r.post('/replacement-requests/:id/retry', replacement.retry);
r.get('/absences', attendance.absences);
r.get('/staff', attendance.listStaff);
r.post('/absences/:id/requests', attendance.createAssignmentRequest);
r.post('/absences/:id/alternate', attendance.assignAlternate);
r.post('/absences/:id/actions/:action', attendance.absenceAction);

export default r;
