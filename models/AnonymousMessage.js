const mongoose = require('mongoose');

/**
 * Messages live in their own collection (not embedded in the room) so a room
 * document never grows unbounded and history can be paginated with an index.
 */
const anonymousMessageSchema = new mongoose.Schema(
  {
    room: { type: String, required: true },
    anonId: { type: String, required: true },
    body: { type: String, required: true, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

// Newest-first pagination per room.
anonymousMessageSchema.index({ room: 1, _id: -1 });
// Messages disappear after 24h even if their room doc is gone.
anonymousMessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports =
  mongoose.models.AnonymousMessage ||
  mongoose.model('AnonymousMessage', anonymousMessageSchema);
