const mongoose = require('mongoose');

const anonymousRoomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    lastActiveAt: { type: Date, default: Date.now },
    messageCount: { type: Number, default: 0 },
    peakMembers: { type: Number, default: 0 },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true }
);

// Rooms self-destruct 24h after creation.
anonymousRoomSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
  mongoose.models.AnonymousRoom ||
  mongoose.model('AnonymousRoom', anonymousRoomSchema);
