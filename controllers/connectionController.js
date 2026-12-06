const User = require('../models/User');

// Emails are private: only admins receive them from the API.
const canSeeEmails = (user) => ['admin', 'superadmin'].includes(user?.role);
const userPopulateFields = (user) =>
  canSeeEmails(user) ? 'displayName photoURL email uid' : 'displayName photoURL uid';
const Connection = require('../models/Connection');
const Notification = require('../models/Notification');

// List users with pagination and search
exports.listUsers = async (req, res) => {
  try {
    const { q = '', limit = 20, cursor, sortBy = 'recent' } = req.query;
    // ⚠️ SECURITY: Enforce max limit of 100 per request to prevent abuse
    const pageSize = Math.min(parseInt(limit, 10) || 20, 100);
    const filter = {};
    
    console.log(`📄 Fetching users: limit=${pageSize}, cursor=${cursor}, sortBy=${sortBy}`);
    
    if (q) {
      filter.$or = [
        { displayName: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
      ];
    }
    
    if (cursor) {
      // For cursor-based pagination, filter based on sort direction
      if (sortBy === 'recent') {
        filter._id = { $lt: cursor }; // Less than for descending
      } else {
        filter._id = { $gt: cursor }; // Greater than for ascending
      }
    }
    
    // Determine sort order
    let sort;
    if (sortBy === 'recent') {
      sort = { _id: -1 }; // Newest first (descending ObjectId)
    } else if (sortBy === 'name') {
      sort = { displayName: 1, email: 1 }; // Alphabetical
    } else {
      sort = { _id: -1 }; // Default to newest
    }
    
    // Emails are private: only privileged roles receive them.
    const isPrivileged = ['admin', 'superadmin'].includes(req.user?.role);
    const publicFields = 'displayName photoURL uid role department batch semester';
    const items = await User.find(filter)
      .select(isPrivileged ? `${publicFields} email` : publicFields)
      .sort(sort)
      .limit(pageSize + 1) // Fetch one extra to check if more exist
      .lean();

    const hasMore = items.length > pageSize;
    const slice = hasMore ? items.slice(0, pageSize) : items;
    const nextCursor = hasMore ? slice[slice.length - 1]._id : null;
    
    console.log(`✅ Returned ${slice.length} users, hasMore=${hasMore}`);
    res.json({ items: slice, nextCursor, count: slice.length });
  } catch (e) {
    console.error('❌ listUsers error:', e);
    res.status(500).json({ message: 'Failed to list users' });
  }
};

// Send connection request
exports.requestConnection = async (req, res) => {
  try {
    const requester = req.user._id;
    const { userId } = req.body;
    
    if (!userId) return res.status(400).json({ message: 'userId required' });
    if (userId.toString() === requester.toString()) {
      return res.status(400).json({ message: 'Cannot connect to self' });
    }
    
    const conn = await Connection.findOneAndUpdate(
      { requester, recipient: userId },
      { $setOnInsert: { status: 'pending' } },
      { upsert: true, new: true }
    ).populate('requester recipient', userPopulateFields(req.user));
    
    // Emit socket event for real-time updates
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(userId.toString()).emit('connection:request_received', {
          connection: conn,
          requester: conn.requester
        });
        io.to(requester.toString()).emit('connection:request_sent', {
          connection: conn,
          recipient: conn.recipient
        });
      }
    } catch {}
    
    // Create notification
    try {
      const notification = await Notification.create({
        userId,
        fromUser: requester,
        title: '👋 New Friend Request',
        body: `${conn.requester.displayName} wants to connect with you!`,
        type: 'connection_request',
        data: {
          requestId: conn._id.toString(),
          requesterId: requester.toString(),
          url: '/api/connections'
        }
      });
      
      // Emit real-time notification
      const io = req.app.get('io');
      if (io) {
        io.to(userId.toString()).emit('notification:new', {
          notification,
          title: notification.title
        });
      }
    } catch (error) {
      console.error('Failed to create notification:', error);
    }
    
    res.status(201).json(conn);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to send request' });
  }
};

// List pending connection requests
exports.listRequests = async (req, res) => {
  try {
    const userId = req.user._id;
    const incoming = await Connection.find({ 
      recipient: userId, 
      status: 'pending' 
    }).populate('requester', userPopulateFields(req.user));
    
    const outgoing = await Connection.find({ 
      requester: userId, 
      status: 'pending' 
    }).populate('recipient', userPopulateFields(req.user));
    
    // Filter out requests with null users (deleted accounts)
    const validIncoming = incoming.filter(req => req.requester);
    const validOutgoing = outgoing.filter(req => req.recipient);
    
    res.json({ incoming: validIncoming, outgoing: validOutgoing });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to list requests' });
  }
};

// Respond to connection request (accept/decline)
exports.respondRequest = async (req, res) => {
  try {
    const userId = req.user._id;
    const { requestId } = req.params;
    const { action } = req.body;
    const queryAction = req.query.action;
    const finalAction = action || queryAction;
    
    const conn = await Connection.findById(requestId)
      .populate('requester recipient', userPopulateFields(req.user));
    
    if (!conn) return res.status(404).json({ message: 'Request not found' });
    
    if (conn.recipient._id.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    
    if (finalAction === 'accept') conn.status = 'accepted';
    else if (finalAction === 'decline') conn.status = 'declined';
    else return res.status(400).json({ message: 'Invalid action' });
    
    await conn.save();
    
    // Delete the original connection request notification for the recipient
    try {
      console.log('🗑️  Deleting connection request notification...');
      const deletedNotification = await Notification.findOneAndDelete({
        userId: userId,
        type: 'connection_request',
        'data.requestId': requestId
      });
      
      if (deletedNotification) {
        console.log('✅ Connection request notification deleted:', deletedNotification._id);
        
        // Emit socket event to remove notification from UI in real-time
        const io = req.app.get('io');
        if (io) {
          io.to(userId.toString()).emit('notification:deleted', {
            notificationId: deletedNotification._id.toString()
          });
        }
      } else {
        console.log('ℹ️  No matching notification found to delete');
      }
    } catch (error) {
      console.error('❌ Failed to delete notification:', error);
    }
    
    // Emit socket event
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(conn.requester._id.toString()).emit('connection:request_responded', {
          connection: conn,
          action: finalAction,
          responder: conn.recipient
        });
        io.to(userId.toString()).emit('connection:response_sent', {
          connection: conn,
          action: finalAction,
          requester: conn.requester
        });
      }
    } catch {}
    
    // Create notification
    try {
      let notification;
      if (finalAction === 'accept') {
        notification = await Notification.create({
          userId: conn.requester._id,
          fromUser: conn.recipient._id,
          title: '🎉 Friend Request Accepted',
          body: `${conn.recipient.displayName} accepted your friend request!`,
          type: 'connection_accepted',
          data: {
            connectionId: conn._id.toString(),
            userId: conn.recipient._id.toString(),
            url: '/api/connections'
          }
        });
      } else if (finalAction === 'decline') {
        notification = await Notification.create({
          userId: conn.requester._id,
          fromUser: conn.recipient._id,
          title: '❌ Friend Request Declined',
          body: `${conn.recipient.displayName} declined your friend request`,
          type: 'connection_declined',
          data: {
            requestId: conn._id.toString(),
            url: '/api/connections'
          }
        });
      }
      
      // Emit real-time notification
      if (notification) {
        const io = req.app.get('io');
        if (io) {
          io.to(conn.requester._id.toString()).emit('notification:new', {
            notification,
            title: notification.title
          });
        }
      }
    } catch (error) {
      console.error('Failed to create notification:', error);
    }
    
    res.json(conn);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to respond' });
  }
};

// List all accepted connections
exports.listConnections = async (req, res) => {
  try {
    const userId = req.user._id;
    const { limit, cursor } = req.query;
    const hasPaging = !!limit;
    
    if (hasPaging) {
      const pageSize = Math.min(parseInt(limit, 10) || 10, 100);
      const filter = {
        status: 'accepted',
        $or: [{ requester: userId }, { recipient: userId }]
      };
      
      if (cursor) {
        filter._id = { $lt: cursor };
      }
      
      const items = await Connection.find(filter)
        .populate('requester recipient', userPopulateFields(req.user))
        .sort({ _id: -1 })
        .limit(pageSize + 1)
        .lean();

      // Filter out connections with null requester or recipient (deleted users)
      const validItems = items.filter(item => item.requester && item.recipient);
      
      const hasMore = validItems.length > pageSize;
      const slice = hasMore ? validItems.slice(0, pageSize) : validItems;
      const nextCursor = hasMore && slice.length > 0 ? slice[slice.length - 1]._id : null;
      return res.json({ items: slice, nextCursor });
    }

    // Non-paginated
    const conns = await Connection.find({
      status: 'accepted',
      $or: [{ requester: userId }, { recipient: userId }]
    }).populate('requester recipient', userPopulateFields(req.user));
    
    // Filter out connections where requester or recipient is null (deleted users)
    const validConns = conns.filter(conn => conn.requester && conn.recipient);
    
    res.json(validConns);
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to list connections' });
  }
};

// Check if two users are connected
exports.areConnected = async (userA, userB) => {
  const match = await Connection.findOne({
    status: 'accepted',
    $or: [
      { requester: userA, recipient: userB },
      { requester: userB, recipient: userA },
    ]
  });
  return !!match;
};

// Get user profile
exports.getUserProfile = async (req, res) => {
  try {
    const { userId } = req.params;
    let user;
    
    const isPrivileged = ['admin', 'superadmin'].includes(req.user?.role);
    const isSelf = req.user?.uid === userId || String(req.user?._id) === userId;
    const publicFields = 'uid displayName photoURL role batch semester registrationCardNumber studentId department bio phone';
    const fields = isPrivileged || isSelf ? `${publicFields} email` : publicFields;

    if (userId.length > 24) {
      user = await User.findOne({ uid: userId }).select(fields);
    } else {
      user = await User.findById(userId).select(fields);
    }
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    res.json(user);
  } catch (e) {
    console.error('Error getting user profile:', e);
    res.status(500).json({ message: 'Failed to get user profile', error: e.message });
  }
};

// Withdraw pending connection request
exports.withdrawRequest = async (req, res) => {
  try {
    const userId = req.user._id;
    const { requestId } = req.params;
    
    const conn = await Connection.findById(requestId);
    if (!conn) return res.status(404).json({ message: 'Request not found' });
    if (conn.status !== 'pending') {
      return res.status(400).json({ message: 'Only pending requests can be withdrawn' });
    }
    if (conn.requester.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await conn.deleteOne();
    
    // Delete the connection request notification for the recipient
    try {
      console.log('🗑️  Deleting connection request notification after withdrawal...');
      const deletedNotification = await Notification.findOneAndDelete({
        userId: conn.recipient,
        type: 'connection_request',
        'data.requestId': requestId
      });
      
      if (deletedNotification) {
        console.log('✅ Notification deleted after request withdrawal:', deletedNotification._id);
        
        // Emit socket event to remove notification from recipient's UI
        const io = req.app.get('io');
        if (io) {
          io.to(conn.recipient.toString()).emit('notification:deleted', {
            notificationId: deletedNotification._id.toString()
          });
        }
      }
    } catch (error) {
      console.error('❌ Failed to delete notification on withdrawal:', error);
    }

    try {
      const io = req.app.get('io');
      if (io) {
        io.to(conn.recipient.toString()).emit('connection:request_withdrawn', {
          requestId,
          requester: userId
        });
      }
    } catch {}

    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to withdraw request' });
  }
};

// Unfriend (remove connection)
exports.unfriend = async (req, res) => {
  try {
    const userId = req.user._id;
    const { connectionId } = req.params;
    
    const conn = await Connection.findById(connectionId);
    if (!conn) return res.status(404).json({ message: 'Connection not found' });
    if (conn.status !== 'accepted') {
      return res.status(400).json({ message: 'Only accepted connections can be removed' });
    }
    if (
      conn.requester.toString() !== userId.toString() &&
      conn.recipient.toString() !== userId.toString()
    ) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    await conn.deleteOne();

    try {
      const io = req.app.get('io');
      if (io) {
        io.to(conn.requester.toString()).emit('connection:unfriended', { 
          connectionId, 
          by: userId 
        });
        io.to(conn.recipient.toString()).emit('connection:unfriended', { 
          connectionId, 
          by: userId 
        });
      }
    } catch {}

    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Failed to unfriend' });
  }
};

module.exports = {
  listUsers: exports.listUsers,
  requestConnection: exports.requestConnection,
  listRequests: exports.listRequests,
  respondRequest: exports.respondRequest,
  listConnections: exports.listConnections,
  areConnected: exports.areConnected,
  getUserProfile: exports.getUserProfile,
  withdrawRequest: exports.withdrawRequest,
  unfriend: exports.unfriend
};
