import mongoose from 'mongoose';

const { Schema } = mongoose;

export const STATUSES = ['todo', 'doing', 'done'];
export const PRIORITIES = ['low', 'medium', 'high'];

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, default: '', trim: true, maxlength: 60 },
  },
  { timestamps: true },
);

const taskSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, default: '', maxlength: 2000 },
    status: { type: String, enum: STATUSES, default: 'todo' },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    dueDate: { type: Date, default: null },
  },
  { timestamps: true },
);
taskSchema.index({ owner: 1, status: 1, createdAt: -1 }); // the list query filters by owner and status, newest first

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);
