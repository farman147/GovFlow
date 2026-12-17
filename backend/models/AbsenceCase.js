import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  workDate: { type: String, required: true },
  caseType: { type: String, enum: ['reported', 'missed_check_in'], default: 'reported', index: true },
  reason: { type: String, required: true, trim: true, maxlength: 1000, select: false },
  status: { type: String, enum: ['pending', 'confirmed', 'dismissed', 'resolved'], default: 'pending', index: true },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'TemporaryAssignment', default: null },
  history: [{
    action: { type: String, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    note: { type: String, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

schema.index({ staff: 1, workDate: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });

export default mongoose.model('AbsenceCase', schema);
