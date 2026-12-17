import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, required: true, maxlength: 60 },
  title: { type: String, required: true, maxlength: 160 },
  message: { type: String, required: true, maxlength: 500 },
  entityType: { type: String, maxlength: 60, default: null },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  counter: { type: mongoose.Schema.Types.ObjectId, ref: 'Counter', default: null },
  readAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ recipient: 1, readAt: 1, createdAt: -1 });

export default mongoose.model('Notification', schema);
