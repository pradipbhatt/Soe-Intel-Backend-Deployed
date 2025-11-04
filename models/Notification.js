const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  userId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true,
    index: true 
  },
  title: { 
    type: String, 
    required: true,
    maxlength: 200 
  },
  body: { 
    type: String, 
    required: true,
    maxlength: 500 
  },
  type: { 
    type: String, 
    enum: ['connection_request', 'connection_accepted', 'connection_declined', 'new_message', 'new_pdf', 'new_notes', 'new_mcq', 'admin', 'admin_announcement', 'milestone', 'system', 'study_reminder'],
    required: true,
    index: true
  },
  fromUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  data: { 
    type: mongoose.Schema.Types.Mixed, 
    default: {} 
  },
  read: { 
    type: Boolean, 
    default: false,
    index: true 
  },
  createdAt: { 
    type: Date, 
    default: Date.now
  }
});

// Compound index for efficient queries
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, createdAt: -1 });

// Auto-delete old notifications after 30 days
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2592000 });

module.exports = mongoose.model('Notification', notificationSchema);
