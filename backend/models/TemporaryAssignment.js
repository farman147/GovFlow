import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  absenceCase: { type: mongoose.Schema.Types.ObjectId, ref: 'AbsenceCase', required: true, index: true },
  absentStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  alternateStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  services: [{ type: mongoose.Schema.Types.ObjectId, ref: 'GovernmentService' }],
  counters: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Counter' }],
  status: { type: String, enum: ['active', 'restored'], default: 'active', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  restoredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  restoredAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ alternateStaff: 1, startDate: 1, endDate: 1, status: 1 });

export default mongoose.model('TemporaryAssignment', schema);
