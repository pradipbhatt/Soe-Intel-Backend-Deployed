const express = require('express');
const router = express.Router();
const User = require('../models/User');
const verifyToken = require('../middleware/verifyToken');

/**
 * @route   PUT /api/encryption/public-key
 * @desc    Store user's public key for E2E encryption
 * @access  Private
 */
router.put('/public-key', verifyToken, async (req, res) => {
  try {
    const { publicKey } = req.body;
    
    if (!publicKey) {
      return res.status(400).json({ message: 'Public key is required' });
    }

    // Update user's public key
    const user = await User.findOneAndUpdate(
      { uid: req.user.uid },
      { publicKey, updatedAt: Date.now() },
      { new: true, select: 'uid displayName email publicKey' }
    );

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    console.log(`🔑 Public key stored for user: ${user.uid}`);
    res.json({
      message: 'Public key stored successfully',
      publicKey: user.publicKey
    });
  } catch (error) {
    console.error('Error storing public key:', error);
    res.status(500).json({ message: 'Failed to store public key' });
  }
});

/**
 * @route   GET /api/encryption/public-key/:userId
 * @desc    Get a user's public key
 * @access  Private
 */
router.get('/public-key/:userId', verifyToken, async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findOne(
      { uid: userId },
      'uid displayName publicKey'
    );

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!user.publicKey) {
      return res.status(404).json({ message: 'User has not set up encryption yet' });
    }

    res.json({
      userId: user.uid,
      displayName: user.displayName,
      publicKey: user.publicKey
    });
  } catch (error) {
    console.error('Error fetching public key:', error);
    res.status(500).json({ message: 'Failed to fetch public key' });
  }
});

/**
 * @route   POST /api/encryption/public-keys
 * @desc    Get public keys for multiple users (for group chats)
 * @access  Private
 */
router.post('/public-keys', verifyToken, async (req, res) => {
  try {
    const { userIds } = req.body;

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ message: 'User IDs array is required' });
    }

    const users = await User.find(
      { uid: { $in: userIds } },
      'uid displayName publicKey'
    );

    const publicKeys = users.map(user => ({
      userId: user.uid,
      displayName: user.displayName,
      publicKey: user.publicKey || null
    }));

    res.json({ publicKeys });
  } catch (error) {
    console.error('Error fetching public keys:', error);
    res.status(500).json({ message: 'Failed to fetch public keys' });
  }
});

module.exports = router;
