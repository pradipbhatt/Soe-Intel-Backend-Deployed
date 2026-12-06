const mongoose = require('mongoose');

/**
 * Aggregate log for an anonymous room. No message bodies, no identities:
 * just the lifecycle numbers needed for operations and analytics.
 */
const anonymousRoomLogSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, index: true },
    createdAt: { type: Date },
    endedAt: { type: Date, default: Date.now },
    messageCount: { type: Number, default: 0 },
    peakMembers: { type: Number, default: 0 },
  },
  { timestamps: false }
);

// Operational logs are kept for 90 days, then dropped.
anonymousRoomLogSchema.index({ endedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports =
  mongoose.models.AnonymousRoomLog ||
  mongoose.model('AnonymousRoomLog', anonymousRoomLogSchema);
