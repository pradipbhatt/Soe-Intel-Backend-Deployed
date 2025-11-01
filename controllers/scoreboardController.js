const User = require('../models/User');
const QuizLog = require('../models/QuizLog');

// 📊 Update user score after completing a quiz
exports.updateUserScore = async (req, res) => {
  const { uid, correctAnswers, totalQuestions } = req.body;

  if (!uid || correctAnswers === undefined || totalQuestions === undefined) {
    return res.status(400).json({ 
      message: 'UID, correctAnswers, and totalQuestions are required',
      received: { uid, correctAnswers, totalQuestions }
    });
  }
  
  // Validate types
  if (typeof correctAnswers !== 'number' || typeof totalQuestions !== 'number') {
    return res.status(400).json({ 
      message: 'correctAnswers and totalQuestions must be numbers',
      received: { 
        correctAnswers: { value: correctAnswers, type: typeof correctAnswers },
        totalQuestions: { value: totalQuestions, type: typeof totalQuestions }
      }
    });
  }
  
  if (correctAnswers < 0 || totalQuestions < 0) {
    return res.status(400).json({ 
      message: 'correctAnswers and totalQuestions must be non-negative',
      received: { correctAnswers, totalQuestions }
    });
  }

  try {
    const user = await User.findOne({ uid });
    
    if (!user) {
      console.error('User not found for uid:', uid);
      return res.status(404).json({ 
        message: 'User not found. Please login first.',
        uid 
      });
    }

    // Initialize fields if they don't exist (for old users)
    if (user.correctAnswers === undefined) user.correctAnswers = 0;
    if (user.totalQuestions === undefined) user.totalQuestions = 0;
    if (user.quizzesPlayed === undefined) user.quizzesPlayed = 0;
    if (user.totalScore === undefined) user.totalScore = 0;

    // Update user's score statistics
    user.correctAnswers = (user.correctAnswers || 0) + correctAnswers;
    user.totalQuestions = (user.totalQuestions || 0) + totalQuestions;
    user.quizzesPlayed = (user.quizzesPlayed || 0) + 1;
    
    // Calculate percentage and cap at 100%
    const rawPercentage = user.totalQuestions > 0 
      ? (user.correctAnswers / user.totalQuestions) * 100
      : 0;
    user.totalScore = Math.min(100, Math.max(0, Math.round(rawPercentage)));
    user.updatedAt = new Date();

    await user.save();
    res.status(200).json({ 
      message: 'Score updated successfully', 
      user: {
        uid: user.uid,
        displayName: user.displayName,
        totalScore: user.totalScore,
        correctAnswers: user.correctAnswers,
        totalQuestions: user.totalQuestions,
        quizzesPlayed: user.quizzesPlayed
      }
    });
  } catch (error) {
    console.error('Error updating user score:', error);
    console.error('Error stack:', error.stack);
    res.status(500).json({ 
      message: 'Failed to update score',
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
};

// 🏆 Get leaderboard data
exports.getLeaderboard = async (req, res) => {
  try {
    const users = await User.find({ 
      totalQuestions: { $gt: 0 } // Only users who have played at least one quiz
    })
      .sort({ totalScore: -1, correctAnswers: -1 }) // Sort by totalScore desc, then by correctAnswers desc
      .limit(100); // Limit to top 100 users

    // Transform data to match frontend expectations
    const leaderboardData = users.map(user => {
      // Recalculate and cap totalScore to ensure it's valid
      let totalScore = user.totalScore || 0;
      if (user.totalQuestions > 0) {
        const rawPercentage = (user.correctAnswers / user.totalQuestions) * 100;
        totalScore = Math.min(100, Math.max(0, Math.round(rawPercentage)));
      }
      
      return {
        uid: user.uid,
        userName: user.displayName || 'Anonymous',
        photoURL: user.photoURL,
        totalScore: totalScore,
        correctAnswers: user.correctAnswers,
        totalQuestions: user.totalQuestions,
        quizzesPlayed: user.quizzesPlayed,
        notesCreated: user.notesCreated || 0,
        publicNotesCreated: user.publicNotesCreated || 0
      };
    });

    res.status(200).json(leaderboardData);
  } catch (error) {
    console.error('Error fetching leaderboard:', error);
    res.status(500).json({ message: 'Failed to fetch leaderboard' });
  }
};

// 👤 Get user's current score
exports.getUserScore = async (req, res) => {
  const { uid } = req.params;

  if (!uid) {
    return res.status(400).json({ message: 'UID is required' });
  }

  try {
    const user = await User.findOne({ uid });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Recalculate and cap totalScore to ensure it's valid (fixes corrupted data)
    let totalScore = user.totalScore || 0;
    if (user.totalQuestions > 0) {
      const rawPercentage = (user.correctAnswers / user.totalQuestions) * 100;
      totalScore = Math.min(100, Math.max(0, Math.round(rawPercentage)));
      
      // Update if it was corrupted
      if (user.totalScore !== totalScore) {
        user.totalScore = totalScore;
        await user.save();
      }
    }

    res.status(200).json({
      uid: user.uid,
      displayName: user.displayName,
      totalScore: totalScore,
      correctAnswers: user.correctAnswers,
      totalQuestions: user.totalQuestions,
      quizzesPlayed: user.quizzesPlayed,
      notesCreated: user.notesCreated || 0,
      publicNotesCreated: user.publicNotesCreated || 0
    });
  } catch (error) {
    console.error('Error fetching user score:', error);
    res.status(500).json({ message: 'Failed to fetch user score' });
  }
};

// 🔄 Reset user score (admin only)
exports.resetUserScore = async (req, res) => {
  const { uid } = req.body;

  if (!uid) {
    return res.status(400).json({ message: 'UID is required' });
  }

  try {
    const user = await User.findOne({ uid });
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Reset score fields
    user.totalScore = 0;
    user.correctAnswers = 0;
    user.totalQuestions = 0;
    user.quizzesPlayed = 0;
    user.updatedAt = new Date();

    await user.save();

    res.status(200).json({ 
      message: 'User score reset successfully',
      user: {
        uid: user.uid,
        displayName: user.displayName,
        totalScore: user.totalScore,
        correctAnswers: user.correctAnswers,
        totalQuestions: user.totalQuestions,
        quizzesPlayed: user.quizzesPlayed
      }
    });
  } catch (error) {
    console.error('Error resetting user score:', error);
    res.status(500).json({ message: 'Failed to reset score' });
  }
};

// 📝 Save quiz log with details (enrich missing correct answer data)
exports.saveQuizLog = async (req, res) => {
  try {
    const { uid, settings, summary, details } = req.body;
    if (!uid || !summary || !Array.isArray(details)) {
      return res.status(400).json({ message: 'Invalid payload' });
    }

    // Enrich any missing correctOptionId/text from MCQ model
    const toEnrich = details.filter(d => d && d.mcqId && (!d.correctOptionId || !d.correctOptionText));
    if (toEnrich.length > 0) {
      const MCQ = require('../models/MCQ');
      const ids = [...new Set(toEnrich.map(d => d.mcqId))];
      const mcqs = await MCQ.find({ _id: { $in: ids } }).lean();
      const idToMcq = Object.fromEntries(mcqs.map(m => [m._id.toString(), m]));
      details.forEach(d => {
        if (!d || !d.mcqId) return;
        const mcq = idToMcq[d.mcqId];
        if (!mcq) return;
        const correctId = mcq.correctOptionId;
        const correctOpt = (mcq.options || []).find(o => o.id === correctId);
        if (!d.correctOptionId) d.correctOptionId = correctId || null;
        if (!d.correctOptionText) d.correctOptionText = correctOpt ? correctOpt.text : null;
        if (!d.explanation && mcq.explanation) d.explanation = mcq.explanation;
        // Normalize correctness (ID first, fallback to text)
        const selId = (d.selectedOptionId ?? '').toString().trim().toLowerCase();
        const corId = (d.correctOptionId ?? '').toString().trim().toLowerCase();
        if (selId && corId) {
          d.isCorrect = selId === corId;
        } else {
          const selText = (d.selectedOptionText || '').trim().toLowerCase();
          const corText = (d.correctOptionText || '').trim().toLowerCase();
          if (selText && corText) d.isCorrect = selText === corText;
        }
      });
    }

    const doc = await QuizLog.create({ uid, settings, summary, details });
    return res.json({ success: true, log: doc });
  } catch (err) {
    console.error('saveQuizLog error', err);
    return res.status(500).json({ message: 'Failed to save quiz log' });
  }
};

// 📄 Get paginated quiz logs for a user
exports.getQuizLogs = async (req, res) => {
  try {
    const { uid } = req.query;
    const page = parseInt(req.query.page || '1', 10);
    const limit = Math.min(parseInt(req.query.limit || '10', 10), 50);
    if (!uid) return res.status(400).json({ message: 'uid required' });

    const filter = { uid };
    const total = await QuizLog.countDocuments(filter);
    const logs = await QuizLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    return res.json({
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      logs
    });
  } catch (err) {
    console.error('getQuizLogs error', err);
    return res.status(500).json({ message: 'Failed to fetch quiz logs' });
  }
};
