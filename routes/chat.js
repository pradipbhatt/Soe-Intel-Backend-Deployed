const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chatController');
const { verifyFirebaseToken } = require('../middleware/auth');

// Create or get direct conversation (1:1)
router.post('/conversations/direct', verifyFirebaseToken, chatController.getOrCreateDirectConversation);

// Create group conversation
router.post('/conversations/group', verifyFirebaseToken, chatController.createGroup);

// Get a single conversation by id
router.get('/conversations/:conversationId', verifyFirebaseToken, chatController.getConversation);

// List all conversations (with pagination)
router.get('/conversations', verifyFirebaseToken, chatController.listConversations);

// Send message to a conversation
router.post('/conversations/:conversationId/messages', verifyFirebaseToken, chatController.sendMessage);

// List messages in a conversation (with pagination)
router.get('/conversations/:conversationId/messages', verifyFirebaseToken, chatController.listMessages);

// Mark messages as read in a conversation
router.put('/conversations/:conversationId/read', verifyFirebaseToken, chatController.markAsRead);

// Update group members (add/remove)
router.put('/conversations/:conversationId/members', verifyFirebaseToken, chatController.updateGroupMembers);

// Leave a group
router.post('/conversations/:conversationId/leave', verifyFirebaseToken, chatController.leaveGroup);

// Join a group via URL
router.post('/conversations/:conversationId/join', verifyFirebaseToken, chatController.joinGroup);

// Delete group (creator only)
router.delete('/conversations/:conversationId/group', verifyFirebaseToken, chatController.deleteGroup);

// Delete conversation (DM only)
router.delete('/conversations/:conversationId', verifyFirebaseToken, chatController.deleteConversation);

// Delete/Unsend a specific message
router.delete('/conversations/:conversationId/messages/:messageId', verifyFirebaseToken, chatController.deleteMessage);

// Search messages in a conversation
router.get('/conversations/:conversationId/search', verifyFirebaseToken, chatController.searchMessages);

// Get friends list for chat sidebar
router.get('/friends', verifyFirebaseToken, chatController.getFriendsList);

module.exports = router;
