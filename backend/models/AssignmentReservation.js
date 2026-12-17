import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'TemporaryAssignment', required: true, index: true },
  staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  workDate: { type: String, required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

schema.index({ staff: 1, workDate: 1 }, { unique: true, partialFilterExpression: { active: true } });

export default mongoose.model('AssignmentReservation', schema);
