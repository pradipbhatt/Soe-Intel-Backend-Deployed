const express = require('express');
const router = express.Router();
const {
  updateUserScore,
  getLeaderboard,
  getUserScore,
  resetUserScore,
  saveQuizLog,
  getQuizLogs
} = require('../controllers/scoreboardController');

// 📊 Update user score after completing a quiz
router.post('/update-score', updateUserScore);

// 🏆 Get leaderboard data
router.get('/leaderboard', getLeaderboard);

// 👤 Get user's current score
router.get('/user-score/:uid', getUserScore);

// 🔄 Reset user score (admin only)
router.post('/reset-score', resetUserScore);

// 📝 Quiz logs persistence and retrieval
router.post('/logs', saveQuizLog);
router.get('/logs', getQuizLogs);

module.exports = router;
