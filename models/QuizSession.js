const mongoose = require('mongoose');

const quizSessionSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  userId: {
    type: String,
    required: false // Optional for anonymous users
  },
  category: {
    type: String,
    required: true
  },
  subcategory: {
    type: String,
    default: ''
  },
  difficulty: {
    type: String,
    enum: ['Easy', 'Medium', 'Hard', 'all'],
    default: 'all'
  },
  questionIds: [{
    type: mongoose.Schema.Types.Mixed // Support both ObjectId and String
  }],
  encryptedAnswers: {
    type: String, // Encrypted correct answers
    required: true
  },
  questionCount: {
    type: Number,
    required: true
  },
  currentQuestionIndex: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isCompleted: {
    type: Boolean,
    default: false
  },
  expiresAt: {
    type: Date,
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Auto-delete expired sessions after 24 hours
quizSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const QuizSession = mongoose.model('QuizSession', quizSessionSchema);

module.exports = QuizSession;
