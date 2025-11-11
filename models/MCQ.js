const mongoose = require('mongoose');

const mcqSchema = new mongoose.Schema({
  _id: {
    type: mongoose.Schema.Types.Mixed, // Support both ObjectId and String
    required: true
  },
  question: {
    type: String,
    required: true,
    trim: true
  },
  options: [{
    id: {
      type: String,
      required: true
    },
    text: {
      type: String,
      required: true,
      trim: true
    }
  }],
  correctOptionId: {
    type: String,
    required: true
  },
  explanation: {
    type: String,
    trim: true,
    default: ''
  },
  category: {
    type: String,
    required: true,
    trim: true,
    default: 'General'
  },
  subcategory: {
    type: String,
    trim: true,
    default: ''
  },
  difficulty: {
    type: String,
    enum: ['Easy', 'Medium', 'Hard'],
    default: 'Medium'
  },
  tags: [{
    type: String,
    trim: true
  }],
  createdBy: {
    type: String, // User UID
    required: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  timesPlayed: {
    type: Number,
    default: 0
  },
  correctAnswers: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Update the updatedAt field before saving
mcqSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Index for better query performance
mcqSchema.index({ category: 1, subcategory: 1, difficulty: 1, isActive: 1 });
mcqSchema.index({ createdBy: 1 });
mcqSchema.index({ createdAt: -1 });

module.exports = mongoose.model('MCQ', mcqSchema);
