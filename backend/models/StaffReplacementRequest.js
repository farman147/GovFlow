import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'GovernmentService', required: true, index: true },
  originalStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  counter: { type: mongoose.Schema.Types.ObjectId, ref: 'Counter', default: null },
  reason: { type: String, required: true },
  workDate: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  responseDeadline: { type: Date, required: true },
  activeKey: { type: String, unique: true, sparse: true },
  contactedStaff: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  status: { type: String, enum: ['checking', 'accepted', 'confirmed', 'not_available', 'cancelled'], default: 'checking', index: true },
  responses: [{ staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, decision: { type: String, enum: ['accepted', 'declined'], required: true }, respondedAt: { type: Date, required: true } }],
  acceptedStaff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'TemporaryAssignment', default: null },
  confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  confirmedAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ service: 1, originalStaff: 1, workDate: 1, status: 1 });
export default mongoose.model('StaffReplacementRequest', schema);
