const Notice = require('../models/Notice');
const ErrorResponse = require('../utils/errorResponse');
const asyncHandler = require('../middleware/async');

// @desc    Get all notices
// @route   GET /api/notices
// @access  Public
exports.getAllNotices = asyncHandler(async (req, res, next) => {
    console.log('📋 GET /api/notices - Fetching all notices');
    const notices = await Notice.find().sort({ createdAt: -1 }).populate('createdBy', 'displayName photoURL');

    res.status(200).json({
        success: true,
        count: notices.length,
        data: notices
    });
});

// @desc    Get single notice
// @route   GET /api/notices/:id
// @access  Public
exports.getNotice = asyncHandler(async (req, res, next) => {
    const notice = await Notice.findById(req.params.id).populate('createdBy', 'displayName photoURL');

    if (!notice) {
        return next(new ErrorResponse(`Notice not found with id of ${req.params.id}`, 404));
    }

    res.status(200).json({
        success: true,
        data: notice
    });
});

// @desc    Create new notice
// @route   POST /api/notices
// @access  Private (Admin only)
function sanitizeDates(body) {
    for (const field of ['eventDate', 'deadline']) {
        if (body[field] === '' || body[field] === 'null' || body[field] === 'undefined') {
            delete body[field];
        }
    }
}

exports.createNotice = asyncHandler(async (req, res, next) => {
    sanitizeDates(req.body);
    console.log('✏️ POST /api/notices - Creating notice:', req.body);
    console.log('📁 File:', req.file);

    // Add user to req.body
    req.body.createdBy = req.user._id;

    // Handle file upload from Cloudinary
    if (req.file) {
        req.body.fileUrl = req.file.path;
        req.body.fileType = req.file.mimetype.startsWith('image') ? 'image' : 'pdf';
    }

    const notice = await Notice.create(req.body);

    res.status(201).json({
        success: true,
        data: notice
    });
});

// @desc    Update notice
// @route   PUT /api/notices/:id
// @access  Private (Admin only)
exports.updateNotice = asyncHandler(async (req, res, next) => {
    sanitizeDates(req.body);
    let notice = await Notice.findById(req.params.id);

    if (!notice) {
        return next(new ErrorResponse(`Notice not found with id of ${req.params.id}`, 404));
    }

    // Handle file upload from Cloudinary
    if (req.file) {
        req.body.fileUrl = req.file.path;
        req.body.fileType = req.file.mimetype.startsWith('image') ? 'image' : 'pdf';
    }

    notice = await Notice.findByIdAndUpdate(req.params.id, req.body, {
        new: true,
        runValidators: true
    });

    res.status(200).json({
        success: true,
        data: notice
    });
});

// @desc    Delete notice
// @route   DELETE /api/notices/:id
// @access  Private (Admin only)
exports.deleteNotice = asyncHandler(async (req, res, next) => {
    const notice = await Notice.findById(req.params.id);

    if (!notice) {
        return next(new ErrorResponse(`Notice not found with id of ${req.params.id}`, 404));
    }

    await notice.deleteOne();

    res.status(200).json({
        success: true,
        data: {}
    });
});
