const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    body: { type: String, required: true },
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Track who read the message
    // Optional future fields: attachments, reactions, etc.
  },
  { timestamps: true }
);

// For cursor pagination by createdAt and efficient scans per conversation
messageSchema.index({ conversation: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('Message', messageSchema);
