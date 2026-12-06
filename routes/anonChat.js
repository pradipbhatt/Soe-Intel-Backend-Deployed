const express = require('express');
const crypto = require('crypto');
const AnonymousRoom = require('../models/AnonymousRoom');

const router = express.Router();

const makeCode = () => crypto.randomBytes(4).toString('hex');
const PAGE_SIZE = 30;
const MAX_PAGE_SIZE = 50;

// Create a public anonymous room
router.post('/rooms', async (req, res) => {
  try {
    const room = await AnonymousRoom.create({ code: makeCode() });
    res.status(201).json({ code: room.code, expiresAt: room.expiresAt });
  } catch (error) {
    console.error('anon room create failed:', error.message);
    res.status(500).json({ message: 'Could not create room' });
  }
});

// Room metadata
router.get('/rooms/:code', async (req, res) => {
  try {
    const room = await AnonymousRoom.findOne({ code: req.params.code }).lean();
    if (!room) return res.status(404).json({ message: 'Room not found or expired' });
    res.json({
      code: room.code,
      createdAt: room.createdAt,
      messageCount: room.messageCount ?? 0,
      peakMembers: room.peakMembers ?? 0,
    });
  } catch {
    res.status(500).json({ message: 'Could not load room' });
  }
});

/**
 * Message content is never stored. This endpoint stays for older clients and
 * always returns an empty page; the room log keeps aggregate counts only.
 */
router.get('/rooms/:code/messages', async (req, res) => {
  const room = await AnonymousRoom.exists({ code: req.params.code });
  if (!room) return res.status(404).json({ message: 'Room not found or expired' });
  res.json({ items: [], hasMore: false, nextCursor: null, stored: false });
});

module.exports = router;
