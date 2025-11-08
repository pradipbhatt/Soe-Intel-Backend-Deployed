const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    body: { type: String, required: true }, // Will store encrypted data or plaintext for legacy messages
    readBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Track who read the message
    
    // End-to-End Encryption fields
    encrypted: { type: Boolean, default: false }, // Flag to indicate if message is E2E encrypted
    encryptionData: {
      ciphertext: { type: String }, // Encrypted message content
      iv: { type: String }, // Initialization vector
      ephemeralPublicKey: { type: String }, // Ephemeral public key for this message
      recipientKeys: [{ // For group chats - encrypted copy for each recipient
        recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        encryptedKey: { type: String }
      }]
    },
    
    // Optional future fields: attachments, reactions, etc.
  },
  { timestamps: true }
);

// For cursor pagination by createdAt and efficient scans per conversation
messageSchema.index({ conversation: 1, createdAt: -1, _id: -1 });

module.exports = mongoose.model('Message', messageSchema);
