import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  absenceCase: { type: mongoose.Schema.Types.ObjectId, ref: 'AbsenceCase', required: true, index: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  absentStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requestedStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined', 'cancelled'], default: 'pending', index: true },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'TemporaryAssignment', default: null },
  respondedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index(
  { absenceCase: 1, requestedStaff: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);
schema.index({ requestedStaff: 1, status: 1, createdAt: -1 });

export default mongoose.model('AssignmentRequest', schema);
