const express = require('express');
const router = express.Router();
const connectionController = require('../controllers/connectionController');
const { verifyFirebaseToken } = require('../middleware/auth');

// List users with search and pagination
router.get('/users', verifyFirebaseToken, connectionController.listUsers);

// Send connection request
router.post('/request', verifyFirebaseToken, connectionController.requestConnection);

// List pending requests (incoming and outgoing)
router.get('/requests', verifyFirebaseToken, connectionController.listRequests);

// Respond to a connection request (accept/decline)
router.put('/requests/:requestId', verifyFirebaseToken, connectionController.respondRequest);

// Withdraw a pending request
router.delete('/requests/:requestId', verifyFirebaseToken, connectionController.withdrawRequest);

// List all accepted connections
router.get('/', verifyFirebaseToken, connectionController.listConnections);

// Get user profile by ID
router.get('/users/:userId', verifyFirebaseToken, connectionController.getUserProfile);

// Unfriend (remove connection)
router.delete('/:connectionId', verifyFirebaseToken, connectionController.unfriend);

module.exports = router;
