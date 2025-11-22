const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  // Firebase UID (primary identifier) - using 'uid' to match reference
  uid: {
    type: String,
    required: true,
    unique: true
  },

  displayName: String,
  email: String,
  photoURL: String,
  bio: { type: String, default: '' },
  phone: { type: String, default: '' },

  // Student-specific fields
  batch: { type: String, default: '' },
  semester: { type: String, default: '' },
  registrationCardNumber: { type: String, default: '' },
  studentId: { type: String, default: '' },
  department: { type: String, default: '' },

  // Additional KYC fields
  dateOfBirth: { type: Date },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  zipCode: { type: String, default: '' },
  country: { type: String, default: '' },
  emergencyContact: {
    name: { type: String, default: '' },
    phone: { type: String, default: '' },
    relationship: { type: String, default: '' }
  },
  academicYear: { type: String, default: '' },
  enrollmentDate: { type: Date },
  guardianName: { type: String, default: '' },
  guardianPhone: { type: String, default: '' },

  // Interests/Hobbies
  interests: { type: [String], default: [] },

  // User Role & Status
  role: {
    type: String,
    enum: ['user', 'student', 'teacher', 'admin', 'moderator', 'superadmin'],
    default: 'student'
  },

  // Score tracking fields
  totalScore: {
    type: Number,
    default: 0
  },
  correctAnswers: {
    type: Number,
    default: 0
  },
  totalQuestions: {
    type: Number,
    default: 0
  },
  quizzesPlayed: {
    type: Number,
    default: 0
  },

  // Notes tracking fields
  notesCreated: {
    type: Number,
    default: 0
  },
  publicNotesCreated: {
    type: Number,
    default: 0
  },

  // End-to-End Encryption: Public key for E2E encrypted messaging
  publicKey: {
    type: String,
    default: null,
    select: true // Always include in queries for encryption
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

module.exports = mongoose.model('User', userSchema);
