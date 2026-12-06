const mongoose = require('mongoose');

const pdfSchema = new mongoose.Schema({
  title: { 
    type: String, 
    default: 'Untitled PDF' 
  },
  fileUrl: { 
    type: String, 
    required: true 
  },
  previewImage: { 
    type: String 
  },
  user: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true 
  },
  semester: { 
    type: String, 
    required: true 
  },
  batch: { 
    type: String, 
    required: true 
  },
  label: { 
    type: String, 
    required: true,
    enum: ['Theory', 'Practical', 'Reference', 'Assignment', 'Project', 'Research', 'Mid', 'Final', 'Quiz', 'Tutorial', 'Other']
  },
  type: { 
    type: String, 
    required: true,
    enum: ['Notes', 'PYQs', 'Syllabus', 'Lab Manual', 'Textbook', 'Question Bank', 'Study Guide', 'Question Paper', 'Exam', 'Assignment', 'Project Report']
  },
  faculty: {
    type: String,
    default: '',
    trim: true
  },
  category: { 
    type: String, 
    default: '',
    enum: ['', 'Engineering', 'Science', 'Mathematics', 'Programming', 'Management', 'Other']
  },
  subject: { 
    type: String, 
    default: '' 
  },
  description: { 
    type: String, 
    default: '' 
  },
  uploadedAt: { 
    type: Date, 
    default: Date.now 
  },
  
  // Upload type tracking
  uploadType: {
    type: String,
    enum: ['file', 'url'],
    required: true,
    default: 'file'
  },
  
  // Google Drive specific fields
  googleDriveId: {
    type: String,
    default: null
  },
  googleDriveUrl: {
    type: String,
    default: null
  },
  isGoogleDrive: {
    type: Boolean,
    default: false
  },
  
  // Analytics fields
  viewCount: {
    type: Number,
    default: 0
  },
  downloadCount: {
    type: Number,
    default: 0
  },
  uniqueViewers: {
    type: Number,
    default: 0
  },
  lastViewed: {
    type: Date,
    default: null
  },
  
  // Popularity metrics
  popularityScore: {
    type: Number,
    default: 0
  },
  
  // Review aggregates
  ratingAverage: {
    type: Number,
    default: 0
  },
  ratingCount: {
    type: Number,
    default: 0
  },
  
  // Tags for better analytics
  tags: [{
    type: String
  }]
}, {
  timestamps: true
});

// Indexes for better query performance
pdfSchema.index({ semester: 1, batch: 1 });
pdfSchema.index({ user: 1 });
pdfSchema.index({ uploadedAt: -1 });
pdfSchema.index({ ratingAverage: -1 });
pdfSchema.index({ popularityScore: -1 });

module.exports = mongoose.model('Pdf', pdfSchema);
