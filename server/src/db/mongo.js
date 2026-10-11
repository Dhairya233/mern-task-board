import mongoose from 'mongoose';
import { DuplicateError } from '../errors.js';
import { Task, User } from './models.js';

const toPlain = (doc) => {
  if (!doc) return null;
  const o = doc.toObject({ versionKey: false });
  const { _id, ...rest } = o;
  return { id: String(_id), ...rest, ...(o.owner ? { owner: String(o.owner) } : {}) };
};
const validId = (id) => mongoose.isValidObjectId(id);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function connect(uri) {
  await mongoose.connect(uri);
}

export function createMongoRepos() {
  return {
    users: {
      async create({ email, passwordHash, name }) {
        try {
          return toPlain(await User.create({ email, passwordHash, name }));
        } catch (err) {
          if (err?.code === 11000) throw new DuplicateError('email taken'); // unique index violation
          throw err;
        }
      },
      async findByEmail(email) {
        return toPlain(await User.findOne({ email: email.toLowerCase() }));
      },
      async findById(id) {
        return validId(id) ? toPlain(await User.findById(id)) : null;
      },
    },
    tasks: {
      async list(ownerId, { status, search } = {}) {
        const query = { owner: ownerId };
        if (status) query.status = status;
        if (search) query.title = { $regex: escapeRegex(search), $options: 'i' }; // escaped: user text is never a regex
        return (await Task.find(query).sort({ createdAt: -1 })).map(toPlain);
      },
      async create(ownerId, data) {
        return toPlain(await Task.create({ ...data, owner: ownerId }));
      },
      async update(ownerId, id, patch) {
        if (!validId(id)) return null;
        // the owner is part of the filter, so one user can never touch another user's task
        return toPlain(await Task.findOneAndUpdate({ _id: id, owner: ownerId }, patch, { new: true, runValidators: true }));
      },
      async remove(ownerId, id) {
        if (!validId(id)) return false;
        return (await Task.deleteOne({ _id: id, owner: ownerId })).deletedCount === 1;
      },
    },
  };
}
