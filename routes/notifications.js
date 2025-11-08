const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { verifyFirebaseToken, isAdmin } = require('../middleware/auth');

// Admin: Broadcast notification to all students
router.post('/broadcast', verifyFirebaseToken, isAdmin, notificationController.broadcastNotification);

// Get all notifications (with pagination)
router.get('/', verifyFirebaseToken, notificationController.getNotifications);

// Get unread notification count
router.get('/unread-count', verifyFirebaseToken, notificationController.getUnreadCount);

// Mark notification as read
router.put('/:notificationId/read', verifyFirebaseToken, notificationController.markAsRead);

// Mark all notifications as read
router.put('/mark-all-read', verifyFirebaseToken, notificationController.markAllAsRead);

// Clear all read notifications (must be before /:notificationId)
router.delete('/clear-read', verifyFirebaseToken, notificationController.clearReadNotifications);

// Clear all notifications (must be before /:notificationId)
router.delete('/clear-all', verifyFirebaseToken, notificationController.clearAllNotifications);

// Delete a notification
router.delete('/:notificationId', verifyFirebaseToken, notificationController.deleteNotification);

module.exports = router;
