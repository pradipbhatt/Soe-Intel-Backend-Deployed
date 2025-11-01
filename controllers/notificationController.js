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

module.exports = {
  getNotifications: exports.getNotifications,
  getUnreadCount: exports.getUnreadCount,
  markAsRead: exports.markAsRead,
  markAllAsRead: exports.markAllAsRead,
  deleteNotification: exports.deleteNotification,
  clearReadNotifications: exports.clearReadNotifications,
  clearAllNotifications: exports.clearAllNotifications
};
