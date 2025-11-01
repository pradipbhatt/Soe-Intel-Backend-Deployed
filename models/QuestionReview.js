const mongoose = require('mongoose');

const questionReviewSchema = new mongoose.Schema({
  questionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'MCQ',
    required: true,
    index: true
  },
  userEmail: {
    type: String,
    required: true
  },
  comment: {
    type: String,
    required: true,
    trim: true
  },
  issueType: {
    type: String,
    enum: ['comment', 'wrong_answer', 'typo', 'unclear', 'wrong_explanation', 'other'],
    default: 'comment'
  },
  likes: {
    type: Number,
    default: 0
  },
  likedBy: [{
    type: String // Store emails or user IDs
  }],
  adminResponse: {
    type: String,
    trim: true
  },
  respondedBy: {
    type: String // Admin email
  },
  respondedAt: {
    type: Date
  },
  status: {
    type: String,
    enum: ['pending', 'reviewed', 'resolved', 'dismissed'],
    default: 'pending'
  },
  createdAt: {
    type: Date,
    default: Date.now,
    index: true
  }
});

// Index for efficient queries
questionReviewSchema.index({ questionId: 1, createdAt: -1 });
questionReviewSchema.index({ status: 1, createdAt: -1 });
questionReviewSchema.index({ issueType: 1 });

const QuestionReview = mongoose.model('QuestionReview', questionReviewSchema);

module.exports = QuestionReview;
