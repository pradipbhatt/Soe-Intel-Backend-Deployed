const mongoose = require('mongoose');
const Review = require('../models/Review');
const Pdf = require('../models/Pdf');

async function recalcPdfRating(pdfId) {
  const agg = await Review.aggregate([
    { $match: { pdf: new mongoose.Types.ObjectId(pdfId) } },
    {
      $group: {
        _id: '$pdf',
        count: { $sum: 1 },
        avg: { $avg: '$rating' }
      }
    },
  ]);
  const ratingCount = agg[0]?.count || 0;
  const ratingAverage = agg[0]?.avg || 0;
  await Pdf.findByIdAndUpdate(pdfId, { ratingAverage, ratingCount });
}

exports.listReviews = async (req, res) => {
  try {
    const { pdf: pdfId, page = 1, limit = 10, sort = 'helpful' } = req.query;
    const query = {};
    if (pdfId) query.pdf = pdfId;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortObj =
      sort === 'new'
        ? { createdAt: -1 }
        : sort === 'old'
        ? { createdAt: 1 }
        : { upvotes: -1, downvotes: 1, createdAt: -1 }; // helpful default

    const [items, total] = await Promise.all([
      Review.find(query)
        .sort(sortObj)
        .skip(skip)
        .limit(parseInt(limit))
        .populate({
          path: 'user',
          select: 'displayName photoURL _id uid email'
        })
        .populate({
          path: 'replies.user',
          select: 'displayName photoURL _id uid email'
        }),
      Review.countDocuments(query),
    ]);

    res.json({
      items,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit)),
        totalItems: total,
        hasNext: skip + items.length < total,
        hasPrev: parseInt(page) > 1
      }
    });
  } catch (err) {
    console.error('listReviews error:', err);
    res.status(500).json({ message: 'Failed to list reviews' });
  }
};

exports.getReviewById = async (req, res) => {
  try {
    const review = await Review.findById(req.params.id)
      .populate({
        path: 'user',
        select: 'displayName photoURL _id uid email'
      })
      .populate({
        path: 'replies.user',
        select: 'displayName photoURL _id uid email'
      });
    
    if (!review) return res.status(404).json({ message: 'Review not found' });
    res.json({ review });
  } catch (err) {
    console.error('getReviewById error:', err);
    res.status(500).json({ message: 'Failed to get review' });
  }
};

exports.createReview = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { pdfId, rating, text } = req.body;
    if (!pdfId || !rating) {
      return res.status(400).json({ message: 'pdfId and rating are required' });
    }

    const pdf = await Pdf.findById(pdfId);
    if (!pdf) return res.status(404).json({ message: 'PDF not found' });

    const review = await Review.create({
      pdf: pdfId,
      user: userId,
      rating: Math.max(1, Math.min(5, Number(rating))),
      text: text || ''
    });

    await recalcPdfRating(pdfId);

    const populatedReview = await Review.findById(review._id)
      .populate({
        path: 'user',
        select: 'displayName photoURL _id uid email'
      })
      .populate({
        path: 'replies.user',
        select: 'displayName photoURL _id uid email'
      });

    res.status(201).json({ message: 'Review created', review: populatedReview });
  } catch (err) {
    console.error('createReview error:', err);
    res.status(500).json({ message: 'Failed to create review' });
  }
};

exports.updateReview = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { id } = req.params;
    const { rating, text } = req.body;

    const review = await Review.findById(id);
    if (!review) return res.status(404).json({ message: 'Review not found' });

    const isOwner = review.user.toString() === userId.toString();
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'superadmin';
    if (!isOwner && !isAdmin) return res.status(403).json({ message: 'Forbidden' });

    if (rating != null) review.rating = Math.max(1, Math.min(5, Number(rating)));
    if (typeof text === 'string') review.text = text;
    review.updatedAt = new Date();
    await review.save();

    await recalcPdfRating(review.pdf);

    res.json({ message: 'Review updated', review });
  } catch (err) {
    console.error('updateReview error:', err);
    res.status(500).json({ message: 'Failed to update review' });
  }
};

exports.deleteReview = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { id } = req.params;
    const review = await Review.findById(id);
    if (!review) return res.status(404).json({ message: 'Review not found' });

    const isOwner = review.user.toString() === userId.toString();
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'superadmin';
    if (!isOwner && !isAdmin) return res.status(403).json({ message: 'Forbidden' });

    const pdfId = review.pdf;
    await review.deleteOne();

    await recalcPdfRating(pdfId);

    res.json({ message: 'Review deleted' });
  } catch (err) {
    console.error('deleteReview error:', err);
    res.status(500).json({ message: 'Failed to delete review' });
  }
};

exports.voteReview = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { id } = req.params;
    const { value } = req.body; // 1 or -1

    if (![1, -1].includes(Number(value))) {
      return res.status(400).json({ message: 'value must be 1 or -1' });
    }

    const review = await Review.findById(id);
    if (!review) return res.status(404).json({ message: 'Review not found' });

    // Prevent self-vote
    if (review.user.toString() === userId.toString()) {
      return res.status(400).json({ message: 'Cannot vote on your own review' });
    }

    // Find existing vote
    const idx = review.votes.findIndex(v => v.user.toString() === userId.toString());

    if (idx !== -1) {
      const existing = review.votes[idx];
      if (existing.value === Number(value)) {
        // Toggle off (remove vote)
        review.votes.splice(idx, 1);
        if (existing.value === 1) review.upvotes = Math.max(0, review.upvotes - 1);
        if (existing.value === -1) review.downvotes = Math.max(0, review.downvotes - 1);
      } else {
        // Switch vote
        if (existing.value === 1) {
          review.upvotes = Math.max(0, review.upvotes - 1);
          review.downvotes += 1;
        } else {
          review.downvotes = Math.max(0, review.downvotes - 1);
          review.upvotes += 1;
        }
        existing.value = Number(value);
      }
    } else {
      // New vote
      review.votes.push({ user: userId, value: Number(value) });
      if (Number(value) === 1) review.upvotes += 1;
      else review.downvotes += 1;
    }

    review.updatedAt = new Date();
    await review.save();

    res.json({
      message: 'Vote updated',
      upvotes: review.upvotes,
      downvotes: review.downvotes,
      votes: review.votes.length
    });
  } catch (err) {
    console.error('voteReview error:', err);
    res.status(500).json({ message: 'Failed to vote review' });
  }
};

exports.addReply = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { id } = req.params;
    const { text } = req.body;

    if (!text || !text.trim()) {
      return res.status(400).json({ message: 'Reply text is required' });
    }

    const review = await Review.findById(id);
    if (!review) return res.status(404).json({ message: 'Review not found' });

    review.replies.push({
      user: userId,
      text: text.trim(),
      createdAt: new Date()
    });

    review.updatedAt = new Date();
    await review.save();

    // Populate the replies with user data
    const updatedReview = await Review.findById(id)
      .populate({
        path: 'user',
        select: 'displayName photoURL _id uid email'
      })
      .populate({
        path: 'replies.user',
        select: 'displayName photoURL _id uid email'
      });

    res.status(201).json({ 
      message: 'Reply added', 
      review: updatedReview 
    });
  } catch (err) {
    console.error('addReply error:', err);
    res.status(500).json({ message: 'Failed to add reply' });
  }
};

exports.deleteReply = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });

    const { id, replyId } = req.params;

    const review = await Review.findById(id);
    if (!review) return res.status(404).json({ message: 'Review not found' });

    const reply = review.replies.id(replyId);
    if (!reply) return res.status(404).json({ message: 'Reply not found' });

    const isOwner = reply.user.toString() === userId.toString();
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'superadmin';
    
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    reply.deleteOne();
    review.updatedAt = new Date();
    await review.save();

    res.json({ message: 'Reply deleted' });
  } catch (err) {
    console.error('deleteReply error:', err);
    res.status(500).json({ message: 'Failed to delete reply' });
  }
};
