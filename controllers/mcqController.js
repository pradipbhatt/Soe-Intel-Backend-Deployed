const MCQ = require('../models/MCQ');
const Category = require('../models/Category');
const QuizSession = require('../models/QuizSession');
const QuestionReview = require('../models/QuestionReview');
const { encrypt, decrypt, generateSessionToken } = require('../utils/encryption');
const mongoose = require('mongoose');

// 📦 Bulk import MCQs
exports.bulkImportMCQs = async (req, res) => {
  try {
    const { mcqs } = req.body;
    
    if (!Array.isArray(mcqs) || mcqs.length === 0) {
      return res.status(400).json({ message: 'MCQs array is required' });
    }

    const transformedMCQs = mcqs.map((mcq, index) => {
      // Transform options from string array to object array with IDs
      const options = mcq.options.map((optText, idx) => ({
        id: `opt_${index}_${idx}`,
        text: optText
      }));

      // Find correct option ID by matching text
      const correctOption = options.find(opt => opt.text === mcq.correctAnswer);
      return {
        question: mcq.question,
        options: options,
        correctOptionId: correctOption ? correctOption.id : options[0].id,
        explanation: mcq.explanation || '',
        category: mcq.category || 'General',
        subcategory: mcq.subcategory || '',
        difficulty: mcq.difficulty || 'Easy',
        tags: mcq.tags || [],
        createdBy: 'admin'
      };
    });

    const result = await MCQ.insertMany(transformedMCQs);

    res.status(201).json({
      success: true,
      message: `Successfully imported ${result.length} MCQs`,
      count: result.length
    });
  } catch (error) {
    console.error('Bulk import error:', error);
    res.status(500).json({ 
      message: 'Error importing MCQs', 
      error: error.message 
    });
  }
};

// 📝 Create a new MCQ
exports.createMCQ = async (req, res) => {
  try {
    const {
      question,
      options,
      correctOptionId,
      explanation,
      category,
      subcategory,
      difficulty,
      tags
    } = req.body;

    const createdBy = req.user?.uid || req.body.createdBy;

    if (!question || !options || !correctOptionId || !createdBy) {
      return res.status(400).json({
        message: 'Question, options, correctOptionId, and createdBy are required'
      });
    }

    // Validate options
    if (!Array.isArray(options) || options.length < 2) {
      return res.status(400).json({
        message: 'At least 2 options are required'
      });
    }

    // Validate correctOptionId exists in options
    const optionIds = options.map(opt => opt.id);
    if (!optionIds.includes(correctOptionId)) {
      return res.status(400).json({
        message: 'Correct option ID must be one of the provided options'
      });
    }

    const mcq = new MCQ({
      question,
      options,
      correctOptionId,
      explanation: explanation || '',
      category: category || 'General',
      subcategory: subcategory || '',
      difficulty: difficulty || 'Medium',
      tags: tags || [],
      createdBy
    });

    await mcq.save();

    res.status(201).json({
      message: 'MCQ created successfully',
      mcq
    });
  } catch (error) {
    console.error('Error creating MCQ:', error);
    res.status(500).json({ message: 'Failed to create MCQ' });
  }
};

// 📖 Get MCQ count and statistics (PUBLIC - no actual data exposed)
// SECURITY: Only returns count/pagination info, never actual questions
exports.getAllMCQs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      category,
      subcategory,
      difficulty,
      tags,
      search,
      isActive = true
    } = req.query;

    const query = { isActive };

    // Add filters
    if (category) query.category = category;
    if (subcategory) query.subcategory = subcategory;
    if (difficulty) query.difficulty = difficulty;
    if (tags) {
      const tagArray = Array.isArray(tags) ? tags : [tags];
      query.tags = { $in: tagArray };
    }
    if (search) {
      query.question = { $regex: search, $options: 'i' };
    }

    // SECURITY: Only count documents, don't fetch actual data
    const total = await MCQ.countDocuments(query);

    res.status(200).json({
      message: 'MCQ count retrieved successfully',
      count: total,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit)),
        totalMCQs: total,
        total: total,
        hasNext: (parseInt(page) - 1) * parseInt(limit) + parseInt(limit) < total,
        hasPrev: parseInt(page) > 1
      },
      filters: {
        category: category || null,
        subcategory: subcategory || null,
        difficulty: difficulty || null,
        tags: tags || null,
        search: search || null
      }
    });
  } catch (error) {
    console.error('Error fetching MCQ count:', error);
    res.status(500).json({ message: 'Failed to fetch MCQ count' });
  }
};

// 🎯 Get MCQs for quiz (random selection) - Authenticated users only
// SECURITY: Excludes correct answers and explanations
exports.getQuizMCQs = async (req, res) => {
  try {
    const { count, category, subcategory, difficulty } = req.query;

    const query = { isActive: true };

    if (category) query.category = category;
    if (subcategory) query.subcategory = subcategory;
    if (difficulty) query.difficulty = difficulty;

    let mcqs;

    // If count is not provided, fetch ALL questions (for "All Questions" option)
    if (!count) {
      mcqs = await MCQ.find(query)
        .select('-correctOptionId -explanation') // Don't expose correct answer or explanation
        .sort({ createdAt: -1 }); // Optional: sort by creation date
    } else {
      // Use random sampling for specific count
      mcqs = await MCQ.aggregate([
        { $match: query },
        { $sample: { size: parseInt(count) } },
        { $project: { correctOptionId: 0, explanation: 0 } } // Don't expose correct answer or explanation
      ]);
    }

    res.status(200).json({
      mcqs,
      count: mcqs.length
    });
  } catch (error) {
    console.error('Error fetching quiz MCQs:', error);
    res.status(500).json({ message: 'Failed to fetch quiz MCQs' });
  }
};

// 📥 Get MCQs for offline download - Authenticated users only
// NOTE: Includes correct answers and explanations for offline use
exports.getOfflineQuizMCQs = async (req, res) => {
  try {
    const { count, category, subcategory, difficulty } = req.query;

    const query = { isActive: true };

    if (category) query.category = category;
    if (subcategory) query.subcategory = subcategory;
    if (difficulty) query.difficulty = difficulty;

    let mcqs;

    // If count is not provided, fetch ALL questions
    if (!count) {
      mcqs = await MCQ.find(query)
        .sort({ createdAt: -1 });
    } else {
      // Use random sampling for specific count
      mcqs = await MCQ.aggregate([
        { $match: query },
        { $sample: { size: parseInt(count) } }
      ]);
    }

    // ⚠️ INCLUDES correctOptionId and explanation for offline use
    res.status(200).json({
      mcqs,
      count: mcqs.length
    });
  } catch (error) {
    console.error('Error fetching offline quiz MCQs:', error);
    res.status(500).json({ message: 'Failed to fetch offline quiz MCQs' });
  }
};

// 🔍 Get single MCQ by ID
// SECURITY: NEVER exposes correct answers - use quiz submission endpoints instead
exports.getMCQById = async (req, res) => {
  try {
    const { id } = req.params;

    // SECURITY: Always exclude correct answers and explanations
    const mcq = await MCQ.findById(id).select('-correctOptionId -explanation');

    if (!mcq) {
      return res.status(404).json({ message: 'MCQ not found' });
    }

    res.status(200).json({ mcq });
  } catch (error) {
    console.error('Error fetching MCQ:', error);
    res.status(500).json({ message: 'Failed to fetch MCQ' });
  }
};

// ✏️ Update MCQ
exports.updateMCQ = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Remove fields that shouldn't be updated
    delete updateData.createdBy;
    delete updateData.timesPlayed;
    delete updateData.correctAnswers;
    delete updateData.createdAt;

    const mcq = await MCQ.findByIdAndUpdate(
      id,
      { ...updateData, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!mcq) {
      return res.status(404).json({ message: 'MCQ not found' });
    }

    res.status(200).json({
      message: 'MCQ updated successfully',
      mcq
    });
  } catch (error) {
    console.error('Error updating MCQ:', error);
    res.status(500).json({ message: 'Failed to update MCQ' });
  }
};

// 🗑️ Delete MCQ
exports.deleteMCQ = async (req, res) => {
  try {
    const { id } = req.params;

    const mcq = await MCQ.findByIdAndDelete(id);

    if (!mcq) {
      return res.status(404).json({ message: 'MCQ not found' });
    }

    res.status(200).json({ message: 'MCQ deleted successfully' });
  } catch (error) {
    console.error('Error deleting MCQ:', error);
    res.status(500).json({ message: 'Failed to delete MCQ' });
  }
};

// 🔐 Get paginated MCQs for Admin Panel (ADMIN ONLY - Returns full MCQ data)
exports.getAdminMCQs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      category,
      subcategory,
      difficulty,
      tags,
      search,
      isActive = true
    } = req.query;

    const query = { isActive };

    // Add filters
    if (category) query.category = category;
    if (subcategory) query.subcategory = subcategory;
    if (difficulty) query.difficulty = difficulty;
    if (tags) {
      const tagArray = Array.isArray(tags) ? tags : [tags];
      query.tags = { $in: tagArray };
    }
    if (search) {
      query.question = { $regex: search, $options: 'i' };
    }

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const total = await MCQ.countDocuments(query);

    // ADMIN: Fetch actual MCQ data with all fields
    const mcqs = await MCQ.find(query)


      .limit(parseInt(limit))

    res.status(200).json({
      message: 'MCQs retrieved successfully',
      mcqs,
      count: mcqs.length,
      pagination: {
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / parseInt(limit)),
        totalMCQs: total,
        total: total,
        hasNext: skip + parseInt(limit) < total,
        hasPrev: parseInt(page) > 1
      },
      filters: {
        category: category || null,
        subcategory: subcategory || null,
        difficulty: difficulty || null,
        tags: tags || null,
        search: search || null
      }
    });
  } catch (error) {
    console.error('Error fetching admin MCQs:', error);
    res.status(500).json({ message: 'Failed to fetch MCQs' });
  }
};

// 📊 Submit quiz answers and get results
exports.submitQuiz = async (req, res) => {
  try {
    const { answers } = req.body; // Array of { mcqId, selectedOptionId }

    if (!Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({ message: 'Answers array is required' });
    }

    const mcqIds = answers.map(answer => answer.mcqId);
    const mcqs = await MCQ.find({ _id: { $in: mcqIds } });

    let correctCount = 0;
    const results = [];

    for (const answer of answers) {
      const mcq = mcqs.find(m => m._id.toString() === answer.mcqId);
      if (mcq) {
        const left = (mcq.correctOptionId ?? '').toString().trim().toLowerCase();
        const right = (answer.selectedOptionId ?? '').toString().trim().toLowerCase();
        const isCorrect = left.length > 0 && right.length > 0 && left === right;
        if (isCorrect) correctCount++;

        const selectedOpt = (mcq.options || []).find(o => o.id === answer.selectedOptionId);
        const correctOpt = (mcq.options || []).find(o => o.id === mcq.correctOptionId);

        results.push({
          mcqId: answer.mcqId,
          question: mcq.question,
          selectedOptionId: answer.selectedOptionId,
          selectedOptionText: selectedOpt ? selectedOpt.text : undefined,
          correctOptionId: mcq.correctOptionId,
          correctOptionText: correctOpt ? correctOpt.text : undefined,
          isCorrect,
          explanation: mcq.explanation
        });

        // Update MCQ statistics
        mcq.timesPlayed += 1;
        if (isCorrect) mcq.correctAnswers += 1;
        await mcq.save();
      }
    }

    const score = Math.round((correctCount / answers.length) * 100);

    res.status(200).json({
      results,
      score,
      correctCount,
      totalQuestions: answers.length,
      percentage: score
    });
  } catch (error) {
    console.error('Error submitting quiz:', error);
    res.status(500).json({ message: 'Failed to submit quiz' });
  }
};

// 📈 Get MCQ statistics
exports.getMCQStats = async (req, res) => {
  try {
    const stats = await MCQ.aggregate([
      {
        $group: {
          _id: null,
          totalMCQs: { $sum: 1 },
          totalPlayed: { $sum: '$timesPlayed' },
          totalCorrect: { $sum: '$correctAnswers' },
          categories: { $addToSet: '$category' },
          subcategories: { $addToSet: '$subcategory' },
          difficulties: { $addToSet: '$difficulty' }
        }
      }
    ]);

    const categoryStats = await MCQ.aggregate([
      { $group: { _id: '$category', count: { $sum: 1 } } }
    ]);

    const subcategoryStats = await MCQ.aggregate([
      { 
        $match: { subcategory: { $ne: '' } } 
      },
      { 
        $group: { 
          _id: { category: '$category', subcategory: '$subcategory' }, 
          count: { $sum: 1 } 
        } 
      }
    ]);

    const difficultyStats = await MCQ.aggregate([
      { $group: { _id: '$difficulty', count: { $sum: 1 } } }
    ]);

    res.status(200).json({
      overall: stats[0] || {
        totalMCQs: 0,
        totalPlayed: 0,
        totalCorrect: 0,
        categories: [],
        subcategories: [],
        difficulties: []
      },
      byCategory: categoryStats,
      bySubcategory: subcategoryStats,
      byDifficulty: difficultyStats
    });
  } catch (error) {
    console.error('Error fetching MCQ stats:', error);
    res.status(500).json({ message: 'Failed to fetch MCQ statistics' });
  }
};

// 🏷️ Get all categories and subcategories
exports.getCategories = async (req, res) => {
  try {
    // Get MCQ data aggregated by category
    const mcqCategories = await MCQ.aggregate([
      {
        $group: {
          _id: '$category',
          subcategories: { 
            $addToSet: { 
              $cond: [
                { $ne: ['$subcategory', ''] }, 
                '$subcategory', 
                null
              ]
            }
          },
          count: { $sum: 1 }
        }
      },
      {
        $project: {
          category: '$_id',
          subcategories: {
            $filter: {
              input: '$subcategories',
              cond: { $ne: ['$$this', null] }
            }
          },
          count: 1,
          _id: 0
        }
      }
    ]);

    // Get category metadata from Category model
    const categoryMetadata = await Category.find({ isActive: true })


    // Create a map for quick lookup
    const metadataMap = {};
    categoryMetadata.forEach(cat => {
      metadataMap[cat.name] = {
        description: cat.description,
        icon: cat.icon,
        color: cat.color,
        order: cat.order
      };
    });

    // Merge MCQ data with metadata and filter out null categories
    const categories = mcqCategories
      .filter(mcqCat => mcqCat.category != null && mcqCat.category !== '')
      .map(mcqCat => ({
        category: mcqCat.category,
        subcategories: mcqCat.subcategories,
        count: mcqCat.count,
        description: metadataMap[mcqCat.category]?.description || '',
        icon: metadataMap[mcqCat.category]?.icon || '📖',
        color: metadataMap[mcqCat.category]?.color || 'from-blue-500 to-blue-600',
        order: metadataMap[mcqCat.category]?.order || 999
      }));

    // Sort by order, then by name
    categories.sort((a, b) => {
      if (a.order !== b.order) {
        return a.order - b.order;
      }
      // Safely compare categories with null checks
      const catA = a.category || '';
      const catB = b.category || '';
      return catA.localeCompare(catB);
    });

    res.status(200).json({
      categories
    });
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ message: 'Failed to fetch categories' });
  }
};

// 🏷️ Get subcategories for a specific category
exports.getSubcategories = async (req, res) => {
  try {
    const { category } = req.params;

    const subcategories = await MCQ.aggregate([
      { 
        $match: { 
          category: category,
          subcategory: { $ne: '' }
        }
      },
      {
        $group: {
          _id: '$subcategory',
          count: { $sum: 1 }
        }
      },
      {
        $project: {
          subcategory: '$_id',
          count: 1,
          _id: 0
        }
      },
      { $sort: { subcategory: 1 } }
    ]);

    res.status(200).json({
      category,
      subcategories
    });
  } catch (error) {
    console.error('Error fetching subcategories:', error);
    res.status(500).json({ message: 'Failed to fetch subcategories' });
  }
};

// 🏷️ Create or update category metadata (Admin only)
exports.createCategory = async (req, res) => {
  try {
    const { name, description, icon, color, order } = req.body;
    const createdBy = req.user?.uid || req.body.createdBy;

    if (!name || !createdBy) {
      return res.status(400).json({
        message: 'Category name and createdBy are required'
      });
    }

    // Check if category already exists
    const existingCategory = await Category.findOne({ name });
    
    if (existingCategory) {
      // Update existing category
      existingCategory.description = description || existingCategory.description;
      existingCategory.icon = icon || existingCategory.icon;
      existingCategory.color = color || existingCategory.color;
      existingCategory.order = order !== undefined ? order : existingCategory.order;
      existingCategory.updatedAt = new Date();
      
      await existingCategory.save();
      
      res.status(200).json({
        message: 'Category updated successfully',
        category: existingCategory
      });
    } else {
      // Create new category
      const category = new Category({
        name,
        description: description || '',
        icon: icon || '📖',
        color: color || 'from-blue-500 to-blue-600',
        order: order || 0,
        createdBy
      });

      await category.save();

      res.status(201).json({
        message: 'Category created successfully',
        category
      });
    }
  } catch (error) {
    console.error('Error creating/updating category:', error);
    res.status(500).json({ message: 'Failed to create/update category' });
  }
};

// 🏷️ Get all category metadata (Admin only)
exports.getAllCategoryMetadata = async (req, res) => {
  try {
    const categories = await Category.find()


    res.status(200).json({
      categories
    });
  } catch (error) {
    console.error('Error fetching category metadata:', error);
    res.status(500).json({ message: 'Failed to fetch category metadata' });
  }
};

// 🏷️ Update category metadata (Admin only)
exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Remove fields that shouldn't be updated
    delete updateData.createdBy;
    delete updateData.createdAt;

    const category = await Category.findByIdAndUpdate(
      id,
      { ...updateData, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    res.status(200).json({
      message: 'Category updated successfully',
      category
    });
  } catch (error) {
    console.error('Error updating category:', error);
    res.status(500).json({ message: 'Failed to update category' });
  }
};

// 🏷️ Delete category metadata (Admin only)
exports.deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;

    const category = await Category.findByIdAndDelete(id);

    if (!category) {
      return res.status(404).json({ message: 'Category not found' });
    }

    res.status(200).json({ message: 'Category deleted successfully' });
  } catch (error) {
    console.error('Error deleting category:', error);
    res.status(500).json({ message: 'Failed to delete category' });
  }
};

// 🔐 SECURE QUIZ SESSION ENDPOINTS

// 🎯 Create a secure quiz session
exports.createSecureQuizSession = async (req, res) => {
  try {
    const { category, subcategory, difficulty, count, userId } = req.body;

    if (!category) {
      return res.status(400).json({ message: 'Category is required' });
    }

    // Build query
    const query = { isActive: true, category };
    if (subcategory) query.subcategory = subcategory;
    if (difficulty && difficulty !== 'all') query.difficulty = difficulty;

    // Fetch questions using native MongoDB to preserve string _id
    const db = mongoose.connection.db;
    const mcqsCollection = db.collection('mcqs');
    
    let mcqs;
    if (!count || count === 'all') {
      mcqs = await mcqsCollection.find(query)
        .project({ _id: 1, question: 1, options: 1, difficulty: 1, category: 1, subcategory: 1 })
        .toArray();
    } else {
      mcqs = await mcqsCollection.aggregate([
        { $match: query },
        { $sample: { size: parseInt(count) } },
        { $project: { _id: 1, question: 1, options: 1, difficulty: 1, category: 1, subcategory: 1 } }
      ]).toArray();
    }

    if (!mcqs || mcqs.length === 0) {
      return res.status(404).json({ message: 'No questions found for the selected criteria' });
    }

    // Extract question IDs and correct answers
    const questionIds = mcqs.map(m => m._id);
    
    // Fetch full MCQ data including correct answers (only stored encrypted)
    const fullMcqs = await mcqsCollection.find({ _id: { $in: questionIds } })
      .project({ _id: 1, correctOptionId: 1 })
      .toArray();
    const answersMap = {};
    fullMcqs.forEach(mcq => {
      const idKey = typeof mcq._id === 'string' ? mcq._id : mcq._id.toString();
      answersMap[idKey] = mcq.correctOptionId;
    });

    // Encrypt the correct answers
    const encryptedAnswers = encrypt(answersMap);

    // Generate unique session ID
    const sessionId = generateSessionToken();

    // Create quiz session (expires in 3 hours)
    const session = new QuizSession({
      sessionId,
      userId: userId || null,
      category,
      subcategory: subcategory || '',
      difficulty: difficulty || 'all',
      questionIds,
      encryptedAnswers,
      questionCount: mcqs.length,
      expiresAt: new Date(Date.now() + 3 * 60 * 60 * 1000) // 3 hours
    });

    await session.save();

    // Return session info (without answers)
    res.status(201).json({
      sessionId,
      questionCount: mcqs.length,
      category,
      subcategory: subcategory || '',
      difficulty: difficulty || 'all',
      expiresAt: session.expiresAt
    });
  } catch (error) {
    console.error('Error creating secure quiz session:', error);
    res.status(500).json({ message: 'Failed to create quiz session' });
  }
};

// 📝 Get a single question from secure session
exports.getSecureQuestion = async (req, res) => {
  try {
    const { sessionId, questionIndex } = req.params;

    // Find session
    const session = await QuizSession.findOne({ sessionId, isActive: true });

    if (!session) {
      return res.status(404).json({ message: 'Quiz session not found or expired' });
    }

    // Check if session is expired
    if (new Date() > session.expiresAt) {
      session.isActive = false;
      await session.save();
      return res.status(410).json({ message: 'Quiz session has expired' });
    }

    const index = parseInt(questionIndex);

    // Validate question index
    if (index < 0 || index >= session.questionIds.length) {
      console.log(`❌ Invalid question index: ${index} (valid range: 0-${session.questionIds.length - 1})`);
      return res.status(400).json({ 
        message: 'Invalid question index',
        validRange: `0-${session.questionIds.length - 1}`,
        requested: index
      });
    }
    
    console.log(`✅ Fetching question ${index + 1}/${session.questionIds.length}`);

    // Get the question (without correct answer and explanation)
    // Using native MongoDB query to support both ObjectId and string _id
    const db = mongoose.connection.db;
    const mcqsCollection = db.collection('mcqs');
    const mcqDoc = await mcqsCollection.findOne(
      { _id: session.questionIds[index] },
      { projection: { correctOptionId: 0, explanation: 0 } }
    );

    if (!mcqDoc) {
      console.log(`❌ Question not found with _id: ${session.questionIds[index]}`);
      return res.status(404).json({ message: 'Question not found' });
    }
    
    // Convert MongoDB document to JSON object
    const mcq = mcqDoc;

    // Update current question index
    session.currentQuestionIndex = index;
    await session.save();

    res.status(200).json({
      questionIndex: index,
      totalQuestions: session.questionCount,
      question: mcq
    });
  } catch (error) {
    console.error('Error fetching secure question:', error);
    res.status(500).json({ message: 'Failed to fetch question' });
  }
};

// ✅ Submit secure quiz and get results
exports.submitSecureQuiz = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { answers } = req.body; // Array of { questionIndex, selectedOptionId }

    console.log('📤 Quiz Submission:', { sessionId, answersCount: answers?.length });

    if (!Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({ message: 'Answers array is required' });
    }
    
    // Validate answer structure
    for (const answer of answers) {
      if (typeof answer.questionIndex !== 'number' || !answer.selectedOptionId) {
        console.log('⚠️ Invalid answer format:', answer);
        return res.status(400).json({ message: 'Invalid answer format' });
      }
    }

    // Find session
    const session = await QuizSession.findOne({ sessionId, isActive: true });

    if (!session) {
      console.log('❌ Session not found:', sessionId);
      return res.status(404).json({ message: 'Quiz session not found or expired' });
    }

    console.log('✅ Session found:', {
      sessionId,
      questionCount: session.questionCount,
      category: session.category,
      difficulty: session.difficulty
    });

    // Check if already completed
    if (session.isCompleted) {
      console.log('⚠️ Quiz already completed:', sessionId);
      return res.status(400).json({ message: 'Quiz already submitted' });
    }

    // Decrypt correct answers
    const correctAnswersMap = decrypt(session.encryptedAnswers);
    console.log('🔓 Decrypted answers for', Object.keys(correctAnswersMap).length, 'questions');

    // Fetch all questions for detailed results
    const mcqs = await MCQ.find({ _id: { $in: session.questionIds } });
    console.log('📚 Fetched', mcqs.length, 'questions from database');

    let correctCount = 0;
    const results = [];

    console.log('🔍 Evaluating', answers.length, 'answers...');

    // Evaluate answers
    for (const answer of answers) {
      const questionId = session.questionIds[answer.questionIndex];
      
      // Skip if questionId is undefined (invalid questionIndex)
      if (!questionId) {
        console.log(`⚠️ Invalid questionIndex: ${answer.questionIndex}`);
        continue;
      }
      
      const mcq = mcqs.find(m => m._id.toString() === questionId.toString());

      if (mcq) {
        const correctOptionId = correctAnswersMap[questionId.toString()];
        const isCorrect = answer.selectedOptionId === correctOptionId;

        if (isCorrect) {
          correctCount++;
          console.log(`✅ Q${answer.questionIndex + 1}: Correct`);
        } else {
          console.log(`❌ Q${answer.questionIndex + 1}: Incorrect (selected: ${answer.selectedOptionId}, correct: ${correctOptionId})`);
        }

        const selectedOpt = mcq.options.find(o => o.id === answer.selectedOptionId);
        const correctOpt = mcq.options.find(o => o.id === correctOptionId);

        results.push({
          questionIndex: answer.questionIndex,
          mcqId: questionId,
          question: mcq.question,
          selectedOptionId: answer.selectedOptionId,
          selectedOptionText: selectedOpt ? selectedOpt.text : 'Not answered',
          correctOptionId,
          correctOptionText: correctOpt ? correctOpt.text : '',
          isCorrect,
          explanation: mcq.explanation
        });

        // Update MCQ statistics
        mcq.timesPlayed += 1;
        if (isCorrect) mcq.correctAnswers += 1;
        await mcq.save();
      }
    }

    const score = Math.round((correctCount / session.questionCount) * 100);

    // Mark session as completed
    session.isCompleted = true;
    session.isActive = false;
    await session.save();

    console.log('✅ Quiz Submitted Successfully:', {
      sessionId,
      score: `${correctCount}/${session.questionCount} (${score}%)`
    });

    res.status(200).json({
      results,
      score,
      correctCount,
      totalQuestions: session.questionCount,
      percentage: score
    });
  } catch (error) {
    console.error('❌ Error submitting secure quiz:', error.message);
    console.error('Stack:', error.stack);
    res.status(500).json({ 
      message: 'Failed to submit quiz',
      error: error.message 
    });
  }
};

// ==================== QUESTION REVIEWS & ISSUE REPORTING ====================

// Get reviews for a specific question
exports.getQuestionReviews = async (req, res) => {
  try {
    const { questionId } = req.params;
    
    const reviews = await QuestionReview.find({ questionId })
      .sort({ createdAt: -1 })
      .limit(50);
    
    res.status(200).json({ reviews });
  } catch (error) {
    console.error('Error fetching reviews:', error);
    res.status(500).json({ message: 'Failed to fetch reviews' });
  }
};

// Create a new review/comment/issue report
exports.createQuestionReview = async (req, res) => {
  try {
    const { questionId } = req.params;
    const { comment, issueType, userEmail } = req.body;
    
    console.log('Received review data:', { questionId, comment, issueType, userEmail }); // Debug log
    
    if (!comment || !comment.trim()) {
      return res.status(400).json({ message: 'Comment is required' });
    }
    
    const review = new QuestionReview({
      questionId,
      userEmail: userEmail || 'Guest User',
      comment: comment.trim(),
      issueType: issueType || 'comment'
    });
    
    await review.save();
    console.log('Review saved:', review); // Debug log
    
    res.status(201).json({ review, message: 'Review submitted successfully' });
  } catch (error) {
    console.error('Error creating review:', error);
    res.status(500).json({ message: 'Failed to create review' });
  }
};

// Like a review
exports.likeReview = async (req, res) => {
  try {
    const { questionId, reviewId } = req.params;
    const userEmail = req.body.userEmail || 'Anonymous';
    
    const review = await QuestionReview.findById(reviewId);
    
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }
    
    // Check if user already liked
    if (review.likedBy.includes(userEmail)) {
      // Unlike
      review.likes = Math.max(0, review.likes - 1);
      review.likedBy = review.likedBy.filter(email => email !== userEmail);
    } else {
      // Like
      review.likes += 1;
      review.likedBy.push(userEmail);
    }
    
    await review.save();
    
    res.status(200).json({ review, message: 'Review updated' });
  } catch (error) {
    console.error('Error liking review:', error);
    res.status(500).json({ message: 'Failed to update review' });
  }
};

// Delete a review (owner or admin only)
exports.deleteReview = async (req, res) => {
  try {
    const { questionId, reviewId } = req.params;
    const { userEmail, isAdmin } = req.body;
    
    const review = await QuestionReview.findById(reviewId);
    
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }
    
    // Check if user is the owner or admin
    const isOwner = review.userEmail === userEmail;
    const canDelete = isOwner || isAdmin;
    
    if (!canDelete) {
      return res.status(403).json({ message: 'You do not have permission to delete this review' });
    }
    
    await QuestionReview.findByIdAndDelete(reviewId);
    
    res.status(200).json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Error deleting review:', error);
    res.status(500).json({ message: 'Failed to delete review' });
  }
};

// Get all reviews (Admin)
exports.getAllReviews = async (req, res) => {
  try {
    const { 
      status, 
      issueType, 
      page = 1, 
      limit = 20,
      questionId 
    } = req.query;
    
    const query = {};
    if (status) query.status = status;
    if (issueType) query.issueType = issueType;
    if (questionId) query.questionId = questionId;
    
    const reviews = await QuestionReview.find(query)
      .populate('questionId', 'question category subcategory')
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit));
    
    const total = await QuestionReview.countDocuments(query);
    
    res.status(200).json({
      reviews,
      pagination: {
        total,
        page: parseInt(page),
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Error fetching all reviews:', error);
    res.status(500).json({ message: 'Failed to fetch reviews' });
  }
};

// Respond to a review (Admin)
exports.respondToReview = async (req, res) => {
  try {
    const { reviewId } = req.params;
    const { adminResponse, status } = req.body;
    const adminEmail = req.user?.email || 'Admin';
    
    const review = await QuestionReview.findById(reviewId);
    
    if (!review) {
      return res.status(404).json({ message: 'Review not found' });
    }
    
    if (adminResponse) {
      review.adminResponse = adminResponse.trim();
      review.respondedBy = adminEmail;
      review.respondedAt = new Date();
    }
    
    if (status) {
      review.status = status;
    }
    
    await review.save();
    
    res.status(200).json({ review, message: 'Response added successfully' });
  } catch (error) {
    console.error('Error responding to review:', error);
    res.status(500).json({ message: 'Failed to respond to review' });
  }
};

// AI Assistance using Google Gemini
exports.getAIAssistance = async (req, res) => {
  try {
    const { questionId } = req.params;
    const { query } = req.body;
    
    console.log('🤖 AI Assistance Request:', { questionId, query });
    
    if (!query || !query.trim()) {
      console.log('❌ Query validation failed: Empty query');
      return res.status(400).json({ message: 'Query is required' });
    }
    
    // Fetch the question
    const question = await MCQ.findById(questionId);
    
    if (!question) {
      console.log('❌ Question not found:', questionId);
      return res.status(404).json({ message: 'Question not found' });
    }
    
    console.log('✅ Question found:', question.question.substring(0, 50) + '...');
    
    // Prepare context for AI
    const questionContext = `
Question: ${question.question}

Options:
${question.options.map((opt, idx) => `${String.fromCharCode(65 + idx)}. ${opt.text}`).join('\n')}

Correct Answer: ${question.options.find(opt => opt.id === question.correctOptionId)?.text || 'N/A'}

Explanation: ${question.explanation || 'No explanation provided'}

Category: ${question.category}
${question.subcategory ? `Subcategory: ${question.subcategory}` : ''}
Difficulty: ${question.difficulty}
    `.trim();
    
    // Call Gemini API
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
    
    if (!GEMINI_API_KEY) {
      console.error('❌ GEMINI_API_KEY not found in environment variables');
      return res.status(500).json({ 
        error: 'Gemini API key not configured',
        details: 'GEMINI_API_KEY environment variable is missing',
        message: 'AI assistance is currently unavailable'
      });
    }
    
    console.log('✅ Gemini API key found');
    
    const prompt = `You are a helpful educational assistant. Based on the following MCQ question context, answer the user's query in a clear, educational manner.

${questionContext}

User Query: ${query}

FORMATTING GUIDELINES - STRICTLY FOLLOW:

1. **Structure**: Start with a brief intro, then use numbered lists or bullet points
2. **Key Terms**: Wrap technical terms and variables in backticks: \`resistance\`, \`resistivity\`
3. **Emphasis**: Use **bold** for important concepts
4. **Formulas**: 
   - Inline math: Use $formula$ 
   - Display equations: Use $$formula$$ on separate lines
   - Example: The formula is $$R = \\rho \\frac{L}{A}$$
5. **Lists**: 
   - Use numbered lists (1., 2., 3.) for sequential steps
   - Use bullet points (-) for related items with proper indentation
6. **Sections**: Use ## for main sections, ### for subsections
7. **Clarity**: Break complex explanations into digestible paragraphs

EXAMPLE FORMAT:
## Explanation

The **key concept** here is that \`variable_name\` depends on:

- First factor with \`technical_term\`
- Second factor  
- Third factor

The relationship is given by:

$$formula = here$$

Where:
- \`symbol\` represents something
- \`another\` represents something else

Now provide a well-formatted, educational answer following these guidelines.`;

    console.log('🚀 Calling Gemini API with model: gemini-2.0-flash');
    
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: prompt }]
          }],
          generationConfig: {
            temperature: 0.7,
            topK: 40,
            topP: 0.95,
            maxOutputTokens: 1024,
          }
        })
      }
    );
    
    if (!response.ok) {
      const errorData = await response.text();
      console.error('❌ Gemini API error:', response.status, response.statusText);
      console.error('Error response:', errorData);
      throw new Error(`Gemini API error (${response.status}): ${response.statusText}. ${errorData}`);
    }
    
    console.log('✅ Gemini API response received');
    
    const data = await response.json();
    let aiResponse = 'Could not generate a response. Please try again.';
    if (data && data.candidates && data.candidates[0] && data.candidates[0].content && 
        data.candidates[0].content.parts && data.candidates[0].content.parts[0]) {
      aiResponse = data.candidates[0].content.parts[0].text;
      console.log('✅ AI Response generated:', aiResponse.substring(0, 100) + '...');
    } else {
      console.log('⚠️ No valid response in Gemini data');
    }
    
    res.status(200).json({ 
      answer: aiResponse,
      questionContext: {
        question: question.question,
        category: question.category,
        difficulty: question.difficulty
      }
    });
  } catch (error) {
    console.error('❌ Error getting AI assistance:', error.message);
    res.status(500).json({ message: 'Failed to get AI assistance', error: error.message });
  }
};
