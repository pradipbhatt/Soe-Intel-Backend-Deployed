/**
 * AI Assistant Routes - Backend Implementation Example
 * 
 * This file provides example implementations for the AI assistant endpoints.
 * You can use either Google Gemini or OpenAI for the AI responses.
 * 
 * Installation:
 * npm install express @google/generative-ai
 * OR
 * npm install express openai
 */

const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { generateText } = require('../utils/aiClient');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { aiLimiter } = require('../middleware/rateLimiter');

// PDF text extraction stays on the server: small memory buffer, no disk writes.
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024 },
});

// Fallback extractor (modern pdf.js) for PDFs pdf-parse cannot read.
const extractWithPdfjs = async (buffer) => {
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  const document = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  }).promise;
  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => (item && typeof item.str === 'string' ? item.str : ''))
          .join(' ')
      );
    }
    return { text: pages.join('\n'), pages: document.numPages };
  } finally {
    await document.destroy();
  }
};

// Initialize Google Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

/**
 * POST /api/ai/chat
 * Handles quiz-related questions with full context awareness
 */
router.post('/chat', async (req, res) => {
  try {
    const { message, context } = req.body;

    if (!message || !context) {
      return res.status(400).json({ 
        error: 'Message and context are required' 
      });
    }

    // Build comprehensive prompt with quiz context
    const prompt = buildChatPrompt(message, context);

    // Check if API key is available
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === '') {
      console.error('❌ GEMINI_API_KEY not found in environment variables');
      return res.status(500).json({ 
        error: 'Gemini API key not configured',
        details: 'GEMINI_API_KEY environment variable is missing',
        fallback: true,
        response: getFallbackChatResponse(message, context)
      });
    }

    const text = await generateText(prompt);
    if (!text) {
      return res.status(503).json({
        error: 'AI assistant is unavailable',
        fallback: true,
        response: getFallbackChatResponse(message, context),
      });
    }

    res.json({
      response: text,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ AI Chat Error:', error.message);
    console.error('Error details:', error);
    
    // Return detailed error message
    res.status(500).json({ 
      error: 'Gemini API request failed',
      details: error.message || 'Unknown error occurred',
      errorType: error.name || 'Error',
      statusCode: error.status || error.statusCode || 500,
      fallback: true,
      response: getFallbackChatResponse(req.body.message, req.body.context)
    });
  }
});

/**
 * POST /api/ai/explain
 * Provides detailed explanations for quiz questions
 */
/**
 * POST /api/ai/document
 * Document-aware AI: ask, summarize or generate MCQs from extracted PDF text.
 * Body: { task: 'ask'|'summary'|'mcq', document, question?, count? }
 */
/**
 * POST /api/ai/extract
 * Multipart PDF upload -> plain text, used by the practice page.
 */
router.post(
  '/extract',
  aiLimiter,
  (req, res, next) => {
    pdfUpload.single('file')(req, res, (err) => {
      if (!err) return next();
      console.error('PDF upload failed:', err.code || err.name, err.message);
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'This PDF is larger than 30 MB' });
      }
      return res.status(400).json({ error: 'The PDF upload could not be read' });
    });
  },
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    if (req.file.mimetype !== 'application/pdf') {
      return res.status(400).json({ error: 'Only PDF files are supported' });
    }
    if (!req.file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      return res.status(422).json({ error: 'This file is not a valid PDF' });
    }
    let text = '';
    let pages = 0;
    let primaryError = null;

    try {
      const parsed = await pdfParse(req.file.buffer);
      text = (parsed.text || '').trim();
      pages = parsed.numpages;
    } catch (error) {
      primaryError = error;
      const message = String((error && error.message) || error);
      console.error(
        'pdf-parse failed, trying pdfjs fallback:',
        (error && error.name) || 'Error',
        message
      );
      if (/password|encrypt/i.test(message)) {
        return res.status(422).json({
          error: 'This PDF is password protected. Remove the password and try again'
        });
      }
    }

    if (!text) {
      try {
        const fallback = await extractWithPdfjs(req.file.buffer);
        text = (fallback.text || '').trim();
        pages = fallback.pages || pages;
      } catch (error) {
        console.error(
          'pdfjs fallback failed:',
          (error && error.name) || 'Error',
          String((error && error.message) || error)
        );
      }
    }

    if (!text) {
      if (!primaryError) {
        return res.status(422).json({ error: 'No selectable text found (scanned PDF?)' });
      }
      return res.status(500).json({
        error: 'Could not read this PDF',
        ...(process.env.NODE_ENV !== 'production'
          ? { reason: String((primaryError && primaryError.message) || primaryError) }
          : {})
      });
    }

    res.json({ text: text.slice(0, 200000), pages });
  }
);

router.post('/document', aiLimiter, async (req, res) => {
  try {
    const { task = 'ask', document = '', question = '', count = 5 } = req.body || {};
    const doc = String(document).slice(0, 14000);
    if (!doc.trim()) {
      return res.status(400).json({ error: 'Document text is required' });
    }

    let prompt = '';
    if (task === 'summary') {
      prompt = `Summarize the document below in 5 concise bullet points. Keep names, numbers and dates. Return only the bullets.

DOCUMENT:
${doc}`;
    } else if (task === 'mcq') {
      prompt = `Create ${Math.min(10, Math.max(1, Number(count) || 5))} multiple-choice questions from the document below.
Return ONLY a valid JSON array (no markdown fences) of objects shaped like:
{"question": string, "options": [string, string, string, string], "answer": string}
The "answer" must be exactly one of the options.

DOCUMENT:
${doc}`;
    } else {
      prompt = `Answer the question using ONLY the document below. If the answer is not in it, say so.

Question: ${question}

DOCUMENT:
${doc}`;
    }

    const text = await generateText(prompt);
    if (!text) return res.status(503).json({ error: 'The AI service is unavailable right now' });

    let mcqs = [];
    if (task === 'mcq') {
      const cleaned = text.replace(/^```(?:json)?/m, '').replace(/```\s*$/m, '').trim();
      try {
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) mcqs = parsed;
      } catch {
        mcqs = [];
      }
    }

    res.json({ text, mcqs, provider: 'ai', timestamp: new Date().toISOString() });
  } catch (error) {
    console.error('Document AI error:', error.message);
    res.status(500).json({ error: 'Document AI failed' });
  }
});

router.post('/explain', async (req, res) => {
  try {
    const { question, options, correctAnswer } = req.body;

    if (!question || !correctAnswer) {
      return res.status(400).json({ 
        error: 'Question and correctAnswer are required' 
      });
    }

    const prompt = `You are an expert educator. Explain clearly and concisely why this is the correct answer:

Question: ${question}
Available Options: ${options ? options.join(', ') : 'N/A'}
Correct Answer: ${correctAnswer}

Provide a clear explanation that:
1. States why the correct answer is right
2. Explains the key concept involved
3. Helps the student understand the topic better
4. Is educational and encouraging

Keep the explanation under 150 words.`;

    const explanation = await generateText(prompt);
    if (!explanation) {
      return res.status(503).json({ error: 'AI explanation is unavailable right now' });
    }

    res.json({
      explanation,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ AI Explanation Error:', error.message);
    console.error('Error details:', error);
    res.status(500).json({ 
      error: 'Gemini API request failed',
      details: error.message || 'Unknown error occurred',
      errorType: error.name || 'Error',
      fallback: true,
      explanation: 'The correct answer demonstrates an important concept. Review the question and think about why this answer makes the most sense in this context.'
    });
  }
});

/**
 * POST /api/ai/study-tips
 * Generates personalized study recommendations
 */
router.post('/study-tips', async (req, res) => {
  try {
    const { category, difficulty, score } = req.body;

    const performanceLevel = score >= 90 ? 'excellent' : 
                            score >= 75 ? 'good' :
                            score >= 60 ? 'average' : 'needs improvement';

    const prompt = `Generate exactly 5 specific, actionable study tips for a student with the following profile:

Subject: ${category}
Quiz Difficulty: ${difficulty}
Score: ${score}% (${performanceLevel})

Requirements:
- Make each tip specific to ${category}
- Consider the ${difficulty} difficulty level
- Address areas for improvement based on ${score}% performance
- Make tips practical and actionable
- Keep each tip to one sentence
- Number each tip (1-5)

Format: Return only the 5 numbered tips, nothing else.`;

    const text = (await generateText(prompt)) || '';

    // Parse numbered tips from response
    const tips = text
      .split('\n')
      .filter(line => line.trim().match(/^\d+[\.)]\s*.+/))
      .map(line => line.replace(/^\d+[\.)]\s*/, '').trim())
      .filter(tip => tip.length > 10)
      .slice(0, 5);

    // Ensure we always return 5 tips
    const defaultTips = [
      `Focus on reviewing ${category} fundamentals`,
      'Practice regularly with timed quizzes',
      'Create study notes for difficult concepts',
      'Use multiple learning resources',
      'Track your progress over time'
    ];

    const finalTips = tips.length >= 3 ? tips : defaultTips;

    res.json({ 
      tips: finalTips,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('❌ AI Study Tips Error:', error.message);
    console.error('Error details:', error);
    res.status(500).json({ 
      error: 'Gemini API request failed',
      details: error.message || 'Unknown error occurred',
      errorType: error.name || 'Error',
      fallback: true,
      tips: [
        'Review questions you got wrong carefully',
        'Practice regularly to improve retention',
        'Focus on understanding concepts, not just memorization',
        'Take short breaks between study sessions',
        'Use various learning methods (reading, videos, practice)'
      ]
    });
  }
});

// ============================================
// Helper Functions
// ============================================

/**
 * Builds a comprehensive prompt for the chat endpoint
 */
function buildChatPrompt(message, context) {
  const timeRemaining = formatTime(context.timeLeft || 0);
  const progress = `${context.answeredCount}/${context.totalQuestions}`;
  const progressPercent = context.totalQuestions > 0 
    ? Math.round((context.answeredCount / context.totalQuestions) * 100)
    : 0;

  return `You are a friendly, knowledgeable AI quiz assistant. You're helping a student who is currently taking a quiz.

QUIZ CONTEXT:
- Subject: ${context.category}${context.subcategory ? ` - ${context.subcategory}` : ''}
- Difficulty Level: ${context.difficulty}
- Current Question: ${context.questionIndex + 1} of ${context.totalQuestions}
- Progress: ${progress} questions answered (${progressPercent}%)
- Time Remaining: ${timeRemaining}

CURRENT QUESTION:
${context.currentQuestion || 'No specific question available'}

${context.currentOptions && context.currentOptions.length > 0 ? `OPTIONS:
${context.currentOptions.map((opt, i) => `${i + 1}. ${opt}`).join('\n')}` : ''}

STUDENT'S QUESTION:
${message}

INSTRUCTIONS FOR YOUR RESPONSE:
1. Be encouraging and supportive
2. If they ask about the current question, help them think through it WITHOUT directly giving the answer
3. Teach concepts and problem-solving strategies
4. Keep responses concise (under 200 words)
5. Use simple, clear language
6. If they're struggling with time, give time management tips
7. If they ask about progress, acknowledge their effort
8. Be professional but friendly
9. For mathematical formulas, use standard LaTeX notation with proper formatting:
   - Use $$formula$$ for display equations (on their own line)
   - Use $formula$ for inline equations
   - Use \\frac{}{} for fractions
   - Use proper spacing with commas in LaTeX: {8.0 \\, \\text{V}}
   - Format lists with proper numbering (1., 2., etc.)

Provide your helpful response:`;
}

/**
 * Fallback responses when AI API is unavailable
 */
function getFallbackChatResponse(message, context) {
  const lowerMessage = message.toLowerCase();
  
  if (lowerMessage.includes('help') || lowerMessage.includes('stuck') || lowerMessage.includes('explain')) {
    return `I can help! You're on question ${context.questionIndex + 1} of ${context.totalQuestions}. When approaching this question, try to:\n\n1. Read it carefully and identify key terms\n2. Eliminate obviously incorrect options\n3. Consider what you know about ${context.category}\n4. Use logical reasoning to narrow down choices\n\nWhat specific aspect would you like guidance on?`;
  } else if (lowerMessage.includes('time') || lowerMessage.includes('timer')) {
    const mins = Math.floor(context.timeLeft / 60);
    const secs = context.timeLeft % 60;
    return `You have ${mins}:${secs.toString().padStart(2, '0')} remaining. You've answered ${context.answeredCount} out of ${context.totalQuestions} questions. That's ${Math.round((context.answeredCount / context.totalQuestions) * 100)}% complete. Keep up the good pace!`;
  } else if (lowerMessage.includes('score') || lowerMessage.includes('progress')) {
    const percent = Math.round((context.answeredCount / context.totalQuestions) * 100);
    return `Great progress! You've completed ${percent}% of the quiz (${context.answeredCount}/${context.totalQuestions} questions). Keep going strong! 💪`;
  } else if (lowerMessage.includes('tip') || lowerMessage.includes('strategy')) {
    return `Here are some quick quiz-taking tips:\n\n• Read each question twice before answering\n• Eliminate obviously wrong options first\n• Look for keywords in the question\n• Manage your time wisely\n• Trust your knowledge and instincts\n\nYou're doing well!`;
  } else {
    return `I'm here to help you with:\n\n✓ Understanding questions\n✓ Study strategies\n✓ Time management\n✓ Progress tracking\n✓ Concept explanations\n\nFeel free to ask me anything about your quiz!`;
  }
}

/**
 * Format seconds into MM:SS
 */
function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// ============================================
// OPTION 2: Using OpenAI (Alternative)
// ============================================
/*
const { OpenAI } = require('openai');
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

router.post('/chat', async (req, res) => {
  try {
    const { message, context } = req.body;
    const prompt = buildChatPrompt(message, context);

    const completion = await openai.chat.completions.create({
      model: "gpt-3.5-turbo",
      messages: [
        {
          role: "system",
          content: "You are a helpful, encouraging quiz assistant."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      max_tokens: 300,
      temperature: 0.7
    });

    res.json({ 
      response: completion.choices[0].message.content 
    });
  } catch (error) {
    console.error('OpenAI Error:', error);
    res.status(500).json({ 
      response: getFallbackChatResponse(req.body.message, req.body.context),
      fallback: true
    });
  }
});
*/

module.exports = router;
