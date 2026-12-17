import { Router } from 'express';
import * as staffController from '../controllers/staffController.js';
import * as replacement from '../controllers/replacementController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorize } from '../middleware/roleMiddleware.js';

const router = Router();

router.use(protect);
router.use(authorize('staff'));

router.get('/dashboard', staffController.dashboard);
router.get('/queue', staffController.queue);
router.get('/appointments', staffController.appointments);
router.get('/statistics', staffController.statistics);
router.get('/profile', staffController.profile);
router.get('/attendance', staffController.attendance);
router.post('/attendance/check-in', staffController.checkIn);
router.post('/attendance/check-out', staffController.checkOut);
router.post('/attendance/absence', staffController.reportAbsence);
router.get('/assignment-requests', staffController.assignmentRequests);
router.patch('/assignment-requests/:id/respond', staffController.respondToAssignmentRequest);
router.get('/replacement-requests', replacement.staffList);
router.patch('/replacement-requests/:id/respond', replacement.respond);

export default router;
