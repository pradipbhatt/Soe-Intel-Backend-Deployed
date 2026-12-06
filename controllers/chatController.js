const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const { areConnected } = require('./connectionController');

// Create or get 1:1 conversation
exports.getOrCreateDirectConversation = async (req, res) => {
  try {
    const userId = req.user._id;
    const { participantId } = req.body;
    
    if (!participantId) return res.status(400).json({ message: 'participantId required' });

    const existing = await Conversation.findOne({
      isGroup: false,
      members: { $all: [userId, participantId], $size: 2 }
    });

    if (existing) return res.json(existing);

    // Gate direct chat by connection
    const connected = await areConnected(userId, participantId);
    if (!connected) {
      return res.status(403).json({ message: 'Users are not connected' });
    }

    const convo = await Conversation.create({
      isGroup: false,
      members: [userId, participantId],
      createdBy: userId
    });
    
    res.status(201).json(convo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to create conversation' });
  }
};

// Create group
exports.createGroup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { name, memberIds } = req.body;
    
    if (!name) return res.status(400).json({ message: 'name required' });
    
    const uniqueMemberIds = Array.from(new Set([userId.toString(), ...(memberIds || [])]));
    const convo = await Conversation.create({
      name,
      isGroup: true,
      members: uniqueMemberIds,
      createdBy: userId
    });
    
    res.status(201).json(convo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to create group' });
  }
};

// Get a single conversation (with member identities)
exports.getConversation = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId).populate(
      'members',
      'uid displayName photoURL'
    );
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    if (!convo.members.some((m) => m._id.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    res.json(convo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load conversation' });
  }
};

// List conversations with pagination
exports.listConversations = async (req, res) => {
  try {
    const userId = req.user._id;
    const { limit = 20, cursor } = req.query;
    const pageSize = Math.min(parseInt(limit, 10) || 20, 100);

    const filter = { members: userId };
    if (cursor) {
      const [tsStr, id] = cursor.split('_');
      const ts = new Date(Number(tsStr));
      filter.$or = [
        { lastMessageAt: { $lt: ts } },
        { lastMessageAt: ts, _id: { $lt: id } },
      ];
    }

    const items = await Conversation.find(filter)
      .populate('members', 'displayName photoURL uid')
      .populate('createdBy', 'displayName photoURL uid')
      .sort({ lastMessageAt: -1, _id: -1 })
      .limit(pageSize + 1)
      .lean();

    const hasMore = items.length > pageSize;
    const slice = hasMore ? items.slice(0, pageSize) : items;
    
    // Enhance with unread count and last message
    const enhanced = await Promise.all(slice.map(async (convo) => {
      const unreadCount = await Message.countDocuments({
        conversation: convo._id,
        sender: { $ne: userId },
        readBy: { $ne: userId }
      });
      
      const lastMessage = await Message.findOne({ conversation: convo._id })
        .sort({ createdAt: -1 })
        .populate('sender', 'displayName photoURL uid')
        .lean();

      return {
        ...convo,
        unreadCount,
        lastMessage
      };
    }));
    
    const nextCursor = hasMore
      ? `${new Date(slice[slice.length - 1].lastMessageAt).getTime()}_${slice[slice.length - 1]._id}`
      : null;
      
    res.json({ items: enhanced, nextCursor });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to list conversations' });
  }
};

// Send message
exports.sendMessage = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;
    const { body } = req.body;
    
    if (!body) return res.status(400).json({ message: 'body required' });

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    if (!convo.members.some((m) => m.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    // For 1:1 chats, ensure participants are connected
    if (!convo.isGroup) {
      const [a, b] = convo.members;
      const connected = await areConnected(a, b);
      if (!connected) return res.status(403).json({ message: 'Users are not connected' });
    }

    let message = await Message.create({ 
      conversation: conversationId, 
      sender: userId, 
      body 
    });
    
    // Update lastMessageAt
    await Conversation.findByIdAndUpdate(conversationId, { 
      lastMessageAt: message.createdAt 
    });
    
    message = await message.populate({ 
      path: 'sender', 
      select: 'uid displayName photoURL' 
    });

    // Emit socket event
    try {
      const io = req.app.get('io');
      if (io) {
        io.to(conversationId.toString()).emit('chat:new_message', {
          conversationId: conversationId.toString(),
          message
        });
      }
    } catch {}

    // Create notifications for other members
    try {
      const otherMembers = convo.members.filter(memberId => 
        memberId.toString() !== userId.toString()
      );
      
      const io = req.app.get('io');
      
      for (const memberId of otherMembers) {
        const notification = await Notification.create({
          userId: memberId,
          fromUser: userId,
          title: `💬 New Message from ${message.sender.displayName}`,
          body: body.length > 100 ? body.substring(0, 100) + '...' : body,
          type: 'new_message',
          data: {
            conversationId: conversationId.toString(),
            senderId: userId.toString(),
            url: '/chat'
          }
        });
        
        // Emit real-time notification
        if (io) {
          io.to(memberId.toString()).emit('notification:new', {
            notification,
            title: notification.title
          });
        }
      }
    } catch (error) {
      console.error('Failed to create notification:', error);
    }

    res.status(201).json(message);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to send message' });
  }
};

// List messages with pagination
exports.listMessages = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;
    const { limit = 30, cursor } = req.query;
    const pageSize = Math.min(parseInt(limit, 10) || 30, 200);

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    if (!convo.members.some((m) => m.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    const filter = { conversation: conversationId };
    if (cursor) {
      const [tsStr, id] = cursor.split('_');
      const ts = new Date(Number(tsStr));
      filter.$or = [
        { createdAt: { $lt: ts } },
        { createdAt: ts, _id: { $lt: id } },
      ];
    }

    const items = await Message.find(filter)
      .populate('sender', 'displayName photoURL uid')
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageSize + 1)
      .lean();

    const hasMore = items.length > pageSize;
    const slice = hasMore ? items.slice(0, pageSize) : items;
    const nextCursor = hasMore
      ? `${new Date(slice[slice.length - 1].createdAt).getTime()}_${slice[slice.length - 1]._id}`
      : null;
      
    res.json({ items: slice.reverse(), nextCursor });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to list messages' });
  }
};

// Mark messages as read
exports.markAsRead = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    if (!convo.members.some((m) => m.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    const result = await Message.updateMany(
      {
        conversation: conversationId,
        sender: { $ne: userId },
        readBy: { $ne: userId }
      },
      {
        $addToSet: { readBy: userId }
      }
    );

    res.json({ 
      success: true, 
      markedCount: result.modifiedCount,
      message: 'Messages marked as read'
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to mark messages as read' });
  }
};

// Group management: add/remove members (creator only)
exports.updateGroupMembers = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;
    const { add = [], remove = [] } = req.body;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    if (!convo.isGroup) return res.status(400).json({ message: 'Not a group' });
    if (convo.createdBy.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Only creator can manage members' });
    }

    const current = new Set(convo.members.map((m) => m.toString()));
    for (const id of add) current.add(id.toString());
    for (const id of remove) current.delete(id.toString());
    current.add(userId.toString()); // Ensure creator stays

    convo.members = Array.from(current);
    await convo.save();
    
    res.json(convo);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update group members' });
  }
};

// Leave group
exports.leaveGroup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Group not found' });
    if (!convo.isGroup) return res.status(400).json({ message: 'Not a group' });
    if (!convo.members.some((m) => m.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    // Creator cannot leave if others remain
    if (convo.createdBy.toString() === userId.toString() && convo.members.length > 1) {
      return res.status(400).json({ message: 'Group creator cannot leave while others remain' });
    }

    convo.members = convo.members.filter((m) => m.toString() !== userId.toString());

    if (convo.members.length === 0) {
      try { await Message.deleteMany({ conversation: conversationId }); } catch {}
      await convo.deleteOne();
      return res.json({ success: true, removed: 'conversation' });
    }

    await convo.save();
    return res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to leave group' });
  }
};

// Join group via URL
exports.joinGroup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Group not found' });
    if (!convo.isGroup) return res.status(400).json({ message: 'Not a group' });

    if (convo.members.some((m) => m.toString() === userId.toString())) {
      return res.json({ message: 'Already a member', conversation: convo });
    }

    convo.members.push(userId);
    await convo.save();

    res.json({ message: 'Successfully joined group', conversation: convo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to join group' });
  }
};

// Delete group (creator only)
exports.deleteGroup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Group not found' });
    if (!convo.isGroup) return res.status(400).json({ message: 'Not a group' });
    if (convo.createdBy.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Only creator can delete group' });
    }

    try { await Message.deleteMany({ conversation: conversationId }); } catch {}
    await convo.deleteOne();

    return res.json({ success: true, removed: 'conversation', conversationId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete group' });
  }
};

// Delete conversation (DM only)
exports.deleteConversation = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;

    const convo = await Conversation.findById(conversationId);
    if (!convo) return res.status(404).json({ message: 'Conversation not found' });
    
    if (!convo.members.some((m) => m.toString() === userId.toString())) {
      return res.status(403).json({ message: 'Not a member' });
    }

    if (convo.isGroup) {
      return res.status(400).json({ message: 'Use deleteGroup endpoint for groups' });
    }

    try {
      await Message.deleteMany({ conversation: conversationId });
    } catch (err) {
      console.error('Failed to delete messages:', err);
    }

    await convo.deleteOne();

    res.json({ 
      success: true, 
      removed: 'conversation', 
      conversationId,
      message: 'Conversation deleted successfully'
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to delete conversation' });
  }
};

// Delete/Unsend a message
exports.deleteMessage = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId, messageId } = req.params;

    // Find the message
    const message = await Message.findById(messageId);
    
    if (!message) {
      return res.status(404).json({ message: 'Message not found' });
    }

    // Check if user is the sender
    if (message.sender.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only delete your own messages' });
    }

    // Check if message belongs to this conversation
    if (message.conversation.toString() !== conversationId) {
      return res.status(400).json({ message: 'Message does not belong to this conversation' });
    }

    // Delete the message
    await Message.findByIdAndDelete(messageId);

    // Emit socket event to all users in conversation
    const io = req.app.get('io');
    if (io) {
      io.to(conversationId).emit('chat:message_deleted', {
        conversationId,
        messageId,
        deletedBy: userId
      });
    }

    res.json({ 
      success: true,
      message: 'Message deleted successfully',
      messageId 
    });
  } catch (err) {
    console.error('Delete message error:', err);
    res.status(500).json({ message: 'Failed to delete message' });
  }
};

// Search messages in a conversation
exports.searchMessages = async (req, res) => {
  try {
    const userId = req.user._id;
    const { conversationId } = req.params;
    const { query, limit = 50 } = req.query;

    if (!query || !query.trim()) {
      return res.status(400).json({ message: 'Search query is required' });
    }

    // Check if user is member of conversation
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    const isMember = conversation.members.some(m => m.toString() === userId.toString());
    if (!isMember) {
      return res.status(403).json({ message: 'Not authorized to search this conversation' });
    }

    // Search messages using regex (case-insensitive)
    const messages = await Message.find({
      conversation: conversationId,
      body: { $regex: query, $options: 'i' }
    })
    .sort({ createdAt: -1 })
    .limit(parseInt(limit))
    .populate('sender', 'uid displayName photoURL');

    res.json({
      success: true,
      count: messages.length,
      query: query,
      messages: messages
    });
  } catch (err) {
    console.error('Search messages error:', err);
    res.status(500).json({ message: 'Failed to search messages' });
  }
};

// Get friends list for chat sidebar
exports.getFriendsList = async (req, res) => {
  try {
    const userId = req.user._id;
    const Connection = require('../models/Connection');
    
    // Get all accepted connections
    const connections = await Connection.find({
      status: 'accepted',
      $or: [{ requester: userId }, { recipient: userId }]
    })
    .populate('requester', 'uid displayName photoURL')
    .populate('recipient', 'uid displayName photoURL')
    .lean();
    
    // Filter out null users and extract the friend (other user)
    const friends = connections
      .filter(conn => conn.requester && conn.recipient)
      .map(conn => {
        // Return the other user (not the current user)
        const friend = conn.requester._id.toString() === userId.toString() 
          ? conn.recipient 
          : conn.requester;
        
        return {
          _id: friend._id,
          uid: friend.uid,
          displayName: friend.displayName,
          email: friend.email,
          photoURL: friend.photoURL,
          connectionId: conn._id
        };
      });
    
    res.json({
      success: true,
      count: friends.length,
      friends: friends
    });
  } catch (err) {
    console.error('Get friends list error:', err);
    res.status(500).json({ message: 'Failed to get friends list' });
  }
};

module.exports = {
  getOrCreateDirectConversation: exports.getOrCreateDirectConversation,
  getConversation: exports.getConversation,
  createGroup: exports.createGroup,
  listConversations: exports.listConversations,
  sendMessage: exports.sendMessage,
  listMessages: exports.listMessages,
  markAsRead: exports.markAsRead,
  updateGroupMembers: exports.updateGroupMembers,
  leaveGroup: exports.leaveGroup,
  joinGroup: exports.joinGroup,
  deleteGroup: exports.deleteGroup,
  deleteConversation: exports.deleteConversation,
  deleteMessage: exports.deleteMessage,
  searchMessages: exports.searchMessages,
  getFriendsList: exports.getFriendsList
};
