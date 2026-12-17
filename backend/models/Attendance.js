import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  staff: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  workDate: { type: String, required: true },
  checkInAt: { type: Date, required: true },
  checkOutAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ staff: 1, workDate: 1 }, { unique: true });

export default mongoose.model('Attendance', schema);
