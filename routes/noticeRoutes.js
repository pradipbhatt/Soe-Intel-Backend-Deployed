const express = require('express');
const {
    getAllNotices,
    getNotice,
    createNotice,
    updateNotice,
    deleteNotice
} = require('../controllers/noticeController');

console.log('🔔 Loading notices routes...');

const router = express.Router();

const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');
const { multerUpload } = require('../config/cloudinary');

router
    .route('/')
    .get(getAllNotices)
    .post(verifyFirebaseToken, isAdmin, multerUpload.single('file'), createNotice);

router
    .route('/:id')
    .get(getNotice)
    .put(verifyFirebaseToken, isAdmin, multerUpload.single('file'), updateNotice)
    .delete(verifyFirebaseToken, isAdmin, deleteNotice);

module.exports = router;
