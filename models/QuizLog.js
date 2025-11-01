const mongoose = require('mongoose');

const QuizDetailSchema = new mongoose.Schema({
  questionIndex: { type: Number },
  mcqId: { type: String },
  question: { type: String, required: true },
  selectedOptionId: { type: String, default: null },
  selectedOptionText: { type: String, default: null },
  correctOptionId: { type: String, default: null },
  correctOptionText: { type: String, default: null },
  isCorrect: { type: Boolean, default: false },
  explanation: { type: String, default: '' }
}, { _id: false });

const QuizLogSchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  settings: {
    count: Number,
    category: String,
    subcategory: String,
    difficulty: String,
    timeLimit: Number,
    questionCount: String, // 'all' or number as string
  },
  summary: {
    correct: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 }
  },
  details: { type: [QuizDetailSchema], default: [] }
}, { timestamps: true });

module.exports = mongoose.model('QuizLog', QuizLogSchema);
