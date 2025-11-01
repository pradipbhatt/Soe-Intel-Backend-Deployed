const Testimonial = require('../models/Testimonial');
const User = require('../models/User');

// Create a new testimonial (User submission)
exports.createTestimonial = async (req, res) => {
  try {
    const { name, role, text, rating, image } = req.body;
    const userId = req.user._id;

    // Check if user already has a pending or approved testimonial
    const existingTestimonial = await Testimonial.findOne({
      user: userId,
      status: { $in: ['pending', 'approved'] }
    });

    if (existingTestimonial) {
      return res.status(400).json({
        success: false,
        message: 'You already have a testimonial. Please wait for approval or edit your existing one.'
      });
    }

    const testimonial = new Testimonial({
      user: userId,
      name,
      role,
      text,
      rating,
      image: image || '👤',
      status: 'pending',
      isVisible: false
    });

    await testimonial.save();

    res.status(201).json({
      success: true,
      message: 'Testimonial submitted successfully! It will be visible after admin approval.',
      testimonial
    });
  } catch (error) {
    console.error('Error creating testimonial:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating testimonial',
      error: error.message
    });
  }
};

// Get all approved testimonials (Public)
exports.getApprovedTestimonials = async (req, res) => {
  try {
    const { limit = 10, page = 1 } = req.query;
    
    const testimonials = await Testimonial.find({
      status: 'approved',
      isVisible: true
    })
      .populate('user', 'displayName email photoURL')
      .sort({ approvedAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await Testimonial.countDocuments({
      status: 'approved',
      isVisible: true
    });

    res.json({
      success: true,
      testimonials,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (error) {
    console.error('Error fetching testimonials:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching testimonials',
      error: error.message
    });
  }
};

// Get all testimonials (Admin only)
exports.getAllTestimonials = async (req, res) => {
  try {
    const { status, limit = 20, page = 1 } = req.query;
    
    const query = status ? { status } : {};
    
    const testimonials = await Testimonial.find(query)
      .populate('user', 'displayName email photoURL')
      .populate('approvedBy', 'displayName email')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));

    const total = await Testimonial.countDocuments(query);

    res.json({
      success: true,
      testimonials,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
      stats: {
        pending: await Testimonial.countDocuments({ status: 'pending' }),
        approved: await Testimonial.countDocuments({ status: 'approved' }),
        rejected: await Testimonial.countDocuments({ status: 'rejected' })
      }
    });
  } catch (error) {
    console.error('Error fetching all testimonials:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching testimonials',
      error: error.message
    });
  }
};

// Get user's own testimonials
exports.getUserTestimonials = async (req, res) => {
  try {
    const userId = req.user._id;

    const testimonials = await Testimonial.find({ user: userId })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      testimonials
    });
  } catch (error) {
    console.error('Error fetching user testimonials:', error);
    res.status(500).json({
      success: false,
      message: 'Error fetching your testimonials',
      error: error.message
    });
  }
};

// Update testimonial status (Admin only)
exports.updateTestimonialStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, isVisible } = req.body;
    const adminId = req.user._id;

    const testimonial = await Testimonial.findById(id);
    
    if (!testimonial) {
      return res.status(404).json({
        success: false,
        message: 'Testimonial not found'
      });
    }

    testimonial.status = status;
    testimonial.isVisible = isVisible !== undefined ? isVisible : (status === 'approved');
    
    if (status === 'approved') {
      testimonial.approvedAt = new Date();
      testimonial.approvedBy = adminId;
    }

    await testimonial.save();

    res.json({
      success: true,
      message: `Testimonial ${status} successfully`,
      testimonial
    });
  } catch (error) {
    console.error('Error updating testimonial status:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating testimonial status',
      error: error.message
    });
  }
};

// Update testimonial content (Admin or Owner)
exports.updateTestimonial = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, role, text, rating, image } = req.body;
    const userId = req.user._id;
    const isAdmin = req.user.role === 'admin';

    const testimonial = await Testimonial.findById(id);
    
    if (!testimonial) {
      return res.status(404).json({
        success: false,
        message: 'Testimonial not found'
      });
    }

    // Check if user owns the testimonial or is admin
    if (!isAdmin && testimonial.user.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this testimonial'
      });
    }

    // Update fields
    if (name) testimonial.name = name;
    if (role) testimonial.role = role;
    if (text) testimonial.text = text;
    if (rating) testimonial.rating = rating;
    if (image) testimonial.image = image;

    // If user updates, set back to pending unless admin
    if (!isAdmin && testimonial.status === 'approved') {
      testimonial.status = 'pending';
      testimonial.isVisible = false;
    }

    await testimonial.save();

    res.json({
      success: true,
      message: 'Testimonial updated successfully',
      testimonial
    });
  } catch (error) {
    console.error('Error updating testimonial:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating testimonial',
      error: error.message
    });
  }
};

// Delete testimonial (Admin only)
exports.deleteTestimonial = async (req, res) => {
  try {
    const { id } = req.params;

    const testimonial = await Testimonial.findByIdAndDelete(id);
    
    if (!testimonial) {
      return res.status(404).json({
        success: false,
        message: 'Testimonial not found'
      });
    }

    res.json({
      success: true,
      message: 'Testimonial deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting testimonial:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting testimonial',
      error: error.message
    });
  }
};
