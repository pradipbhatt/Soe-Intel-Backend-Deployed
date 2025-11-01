const mongoose = require('mongoose');

const notificationTokenSchema = new mongoose.Schema({
  user: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true 
  },
  fcmToken: { 
    type: String, 
    required: true,
    unique: true,
    index: true
  },
  deviceId: {
    type: String,
    index: true
  },
  isActive: { 
    type: Boolean, 
    default: true,
    index: true
  },
  lastUsed: { 
    type: Date, 
    default: Date.now
  }
}, { timestamps: true });

// Compound index for efficient active token queries
notificationTokenSchema.index({ user: 1, isActive: 1 });

module.exports = mongoose.model('NotificationToken', notificationTokenSchema);
