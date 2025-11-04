const Notification = require('../models/Notification');

// Get all notifications for the current user
exports.getNotifications = async (req, res) => {
  try {
    const userId = req.user._id;
    const { limit = 20, cursor, unreadOnly = false } = req.query;
    const pageSize = Math.min(parseInt(limit, 10) || 20, 100);

    const filter = { userId };
    
    if (unreadOnly === 'true') {
      filter.read = false;
    }
    
    if (cursor) {
      filter._id = { $lt: cursor };
    }

    const notifications = await Notification.find(filter)
      .populate('fromUser', 'displayName photoURL email uid')
      .sort({ createdAt: -1 })
      .limit(pageSize + 1)
      .lean();

    const hasMore = notifications.length > pageSize;
    const items = hasMore ? notifications.slice(0, pageSize) : notifications;
    const nextCursor = hasMore ? items[items.length - 1]._id : null;

    // Get unread count
    const unreadCount = await Notification.countDocuments({ 
      userId, 
      read: false 
    });

    res.json({ 
      items, 
      nextCursor, 
      unreadCount,
      hasMore
    });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ message: 'Failed to fetch notifications' });
  }
};

// Get unread notification count
exports.getUnreadCount = async (req, res) => {
  try {
    const userId = req.user._id;
    const count = await Notification.countDocuments({ 
      userId, 
      read: false 
    });
    res.json({ count });
  } catch (error) {
    console.error('Error fetching unread count:', error);
    res.status(500).json({ message: 'Failed to fetch unread count' });
  }
};

// Mark notification as read
exports.markAsRead = async (req, res) => {
  try {
    const userId = req.user._id;
    const { notificationId } = req.params;

    const notification = await Notification.findOneAndUpdate(
      { _id: notificationId, userId },
      { read: true },
      { new: true }
    ).populate('fromUser', 'displayName photoURL email uid');

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json(notification);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ message: 'Failed to mark notification as read' });
  }
};

// Mark all notifications as read
exports.markAllAsRead = async (req, res) => {
  try {
    const userId = req.user._id;

    const result = await Notification.updateMany(
      { userId, read: false },
      { read: true }
    );

    res.json({ 
      success: true, 
      modifiedCount: result.modifiedCount,
      message: 'All notifications marked as read'
    });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ message: 'Failed to mark all notifications as read' });
  }
};

// Delete a notification
exports.deleteNotification = async (req, res) => {
  try {
    const userId = req.user._id;
    const { notificationId } = req.params;

    const notification = await Notification.findOneAndDelete({
      _id: notificationId,
      userId
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    res.json({ 
      success: true, 
      message: 'Notification deleted successfully' 
    });
  } catch (error) {
    console.error('Error deleting notification:', error);
    res.status(500).json({ message: 'Failed to delete notification' });
  }
};

// Clear all read notifications
exports.clearReadNotifications = async (req, res) => {
  try {
    const userId = req.user._id;

    const result = await Notification.deleteMany({
      userId,
      read: true
    });

    res.json({ 
      success: true, 
      deletedCount: result.deletedCount,
      message: 'Read notifications cleared successfully'
    });
  } catch (error) {
    console.error('Error clearing notifications:', error);
    res.status(500).json({ message: 'Failed to clear notifications' });
  }
};

// Clear all notifications (read and unread)
exports.clearAllNotifications = async (req, res) => {
  try {
    const userId = req.user._id;

    const result = await Notification.deleteMany({ userId });

    res.json({ 
      success: true, 
      deletedCount: result.deletedCount,
      message: 'All notifications cleared successfully'
    });
  } catch (error) {
    console.error('Error clearing all notifications:', error);
    res.status(500).json({ message: 'Failed to clear all notifications' });
  }
};

// Admin: Broadcast notification to all students
exports.broadcastNotification = async (req, res) => {
  try {
    const { title, body, type, data } = req.body;
    const adminUser = req.user;

    // Validate required fields
    if (!title || !body || !type) {
      return res.status(400).json({ 
        success: false,
        message: 'Title, body, and type are required' 
      });
    }

    // Validate notification type
    const validTypes = ['new_pdf', 'new_notes', 'new_mcq', 'admin_announcement', 'admin', 'system'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ 
        success: false,
        message: `Invalid notification type. Must be one of: ${validTypes.join(', ')}` 
      });
    }

    // Get all students (users with role 'student')
    const User = require('../models/User');
    const students = await User.find({ 
      role: { $in: ['student', 'user'] }
    }).select('_id uid');

    if (students.length === 0) {
      return res.status(404).json({ 
        success: false,
        message: 'No students found' 
      });
    }

    // Create notifications for all students
    const notifications = students.map(student => ({
      userId: student._id,
      title,
      body,
      type,
      fromUser: adminUser._id,
      data: data || {},
      read: false
    }));

    const createdNotifications = await Notification.insertMany(notifications);

    // Send real-time notifications via Socket.IO
    const io = req.app.get('io');
    if (io) {
      students.forEach(student => {
        io.to(student.uid).emit('notification:new', {
          title,
          body,
          type,
          data: data || {}
        });
      });
      console.log(`Broadcast notification sent to ${students.length} students`);
    }

    res.json({ 
      success: true,
      message: `Notification sent to ${students.length} students`,
      count: createdNotifications.length
    });
  } catch (error) {
    console.error('Error broadcasting notification:', error);
    res.status(500).json({ 
      success: false,
      message: 'Failed to broadcast notification',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

module.exports = {
  getNotifications: exports.getNotifications,
  getUnreadCount: exports.getUnreadCount,
  markAsRead: exports.markAsRead,
  markAllAsRead: exports.markAllAsRead,
  deleteNotification: exports.deleteNotification,
  clearReadNotifications: exports.clearReadNotifications,
  clearAllNotifications: exports.clearAllNotifications,
  broadcastNotification: exports.broadcastNotification
};
