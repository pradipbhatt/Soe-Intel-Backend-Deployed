const mongoose = require('mongoose');

const noticeSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Please add a title'],
        trim: true,
        maxlength: [100, 'Title cannot be more than 100 characters']
    },
    description: {
        type: String,
        required: [true, 'Please add a description'],
        maxlength: [5000, 'Description cannot be more than 5000 characters']
    },
    keywords: {
        type: [String],
        default: []
    },
    fileUrl: {
        type: String,
        default: ''
    },
    fileType: {
        type: String,
        enum: ['image', 'pdf', 'none'],
        default: 'none'
    },
    // Optional structured dates for exam notices (e.g. NEC license exam).
    eventDate: {
        type: Date,
        default: null
    },
    deadline: {
        type: Date,
        default: null
    },
    createdBy: {
        type: mongoose.Schema.ObjectId,
        ref: 'User',
        required: true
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

// Update the updatedAt timestamp before saving
noticeSchema.pre('save', function (next) {
    this.updatedAt = Date.now();
    next();
});

module.exports = mongoose.model('Notice', noticeSchema);
