require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { initializeFirebase } = require('./config/firebase');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const server = http.createServer(app);

console.log('Initializing SOE Intel backend.');

// Connect to Database
connectDB();

// Initialize Firebase (optional)
initializeFirebase();

// Initialize Socket.IO with enhanced CORS
const io = new Server(server, {
  cors: {
    origin: function (origin, callback) {
      const allowedOrigins = [
        'http://localhost:3000',
        'http://localhost:3001',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3001',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        process.env.FRONTEND_URL
      ].filter(Boolean);
      
      // Allow requests with no origin
      if (!origin) return callback(null, true);
      
      // In development, allow all origins
      if (process.env.NODE_ENV !== 'production' || process.env.DEV_MODE === '1') {
        return callback(null, true);
      }
      
      // In production, check against allowed origins
      if (allowedOrigins.indexOf(origin) !== -1) {
        callback(null, true);
      } else {
        console.warn(`Socket.IO CORS blocked origin: ${origin}`);
        callback(null, true); // Still allow but log warning
      }
    },
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Authorization', 'x-auth-token', 'Content-Type']
  },
  transports: ['websocket', 'polling'],
  allowEIO3: true // Allow Engine.IO v3 clients
});

// Store io instance in app for use in controllers
app.set('io', io);

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Join user to their own room (for personal notifications)
  socket.on('user:join', (userId) => {
    socket.userId = userId; // Store userId on socket for typing events
    socket.join(userId.toString());
    console.log(`User ${userId} joined their room`);
  });

  // Join conversation room
  socket.on('chat:join_room', (conversationId) => {
    socket.join(conversationId.toString());
    console.log(`Socket ${socket.id} joined conversation ${conversationId}`);
  });

  // Leave conversation room
  socket.on('chat:leave_room', (conversationId) => {
    socket.leave(conversationId.toString());
    console.log(`Socket ${socket.id} left conversation ${conversationId}`);
  });

  // Handle typing indicator
  socket.on('chat:typing', (data) => {
    const { conversationId } = data;
    // Broadcast to everyone in the conversation except sender
    socket.to(conversationId.toString()).emit('chat:user_typing', {
      userId: socket.userId,
      conversationId: conversationId.toString()
    });
  });

  // ==================== AUDIO CALL HANDLERS ====================
  
  // Initiate call
  socket.on('call:initiate', (data) => {
    console.log(`📞 Call initiated from ${data.from} to ${data.to}`);
    io.to(data.to).emit('call:incoming', {
      from: data.from,
      fromName: data.fromName,
      fromPhoto: data.fromPhoto,
      offer: data.offer
    });
    // Also send the offer
    io.to(data.to).emit('call:offer', {
      from: data.from,
      offer: data.offer
    });
  });

  // Accept call
  socket.on('call:accept', (data) => {
    console.log(`✅ Call accepted by ${data.from}, notifying ${data.to}`);
    io.to(data.to).emit('call:accepted', {
      from: data.from
    });
  });

  // Reject call
  socket.on('call:reject', (data) => {
    console.log(`❌ Call rejected by sender, notifying ${data.to}`);
    io.to(data.to).emit('call:rejected', {});
  });

  // End call
  socket.on('call:end', (data) => {
    console.log(`📴 Call ended, notifying ${data.to}`);
    io.to(data.to).emit('call:ended', {});
  });

  // ICE candidates exchange
  socket.on('call:ice-candidate', (data) => {
    console.log(`🧊 ICE candidate from sender to ${data.to}`);
    io.to(data.to).emit('call:ice-candidate', {
      candidate: data.candidate
    });
  });

  // Answer call
  socket.on('call:answer', (data) => {
    console.log(`📨 Call answer from sender to ${data.to}`);
    io.to(data.to).emit('call:answer', {
      answer: data.answer
    });
  });

  // ==================== END AUDIO CALL HANDLERS ====================

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Security Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: false, // Disable for Firebase OAuth popups
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: false, // Disable in development for easier debugging
}));
app.use(mongoSanitize());

// CORS Configuration - Enhanced for better compatibility
const corsOptions = {
  origin: function (origin, callback) {
    const allowedOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:3001',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      process.env.FRONTEND_URL
    ].filter(Boolean);
    
    // Allow requests with no origin (like mobile apps, curl, or same-origin)
    if (!origin) {
      console.log('Request with no origin - allowing');
      return callback(null, true);
    }
    
    // In development, allow all origins
    if (process.env.NODE_ENV !== 'production' || process.env.DEV_MODE === '1') {
      console.log(`DEV MODE: Allowing origin: ${origin}`);
      return callback(null, true);
    }
    
    // In production, check against allowed origins
    if (allowedOrigins.indexOf(origin) !== -1) {
      console.log(`Allowing whitelisted origin: ${origin}`);
      callback(null, true);
    } else {
      console.warn(`CORS blocked origin: ${origin}`);
      callback(null, true); // Still allow but log warning
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'],
  allowedHeaders: [
    'Content-Type', 
    'Authorization', 
    'X-Requested-With',
    'Accept',
    'Origin',
    'x-auth-token',
    'x-access-token',
    'Access-Control-Allow-Origin',
    'Access-Control-Allow-Headers',
    'Access-Control-Allow-Methods',
    'Access-Control-Allow-Credentials'
  ],
  exposedHeaders: ['Content-Range', 'X-Content-Range', 'Set-Cookie'],
  maxAge: 86400, // 24 hours
  preflightContinue: false,
  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));

// Additional CORS headers middleware for extra compatibility
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    // For requests without origin (like same-origin or server-to-server), 
    // set a default allowed origin instead of '*' when credentials are enabled
    const defaultOrigin = process.env.FRONTEND_URL || 'http://localhost:3000';
    res.setHeader('Access-Control-Allow-Origin', defaultOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, x-auth-token, x-access-token');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, X-Content-Range, Set-Cookie');
  
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  
  next();
});

// Body Parser Middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Handle preflight requests explicitly
app.options('*', cors());

// Rate Limiting (disabled in dev mode)
if (process.env.DEV_MODE !== '1') {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: 'Too many requests from this IP. Please try again later.'
  });
  app.use('/api/', limiter);
}

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'SOE Intel backend is running.',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/pdfs', require('./routes/pdf'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/mcqs', require('./routes/mcqRoutes'));
app.use('/api/scoreboard', require('./routes/scoreboardRoutes'));
app.use('/api/testimonials', require('./routes/testimonials'));
app.use('/api/connections', require('./routes/connections'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/ai', require('./routes/aiRoutes'));
app.use('/api/encryption', require('./routes/encryption')); // E2E Encryption key management

// Root Route
app.get('/', (req, res) => {
  res.json({
    message: 'SOE Intel API',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      auth: '/api/auth',
      pdfs: '/api/pdfs',
      reviews: '/api/reviews',
      mcqs: '/api/mcqs',
      scoreboard: '/api/scoreboard',
      testimonials: '/api/testimonials',
      connections: '/api/connections',
      chat: '/api/chat',
      notifications: '/api/notifications',
      ai: '/api/ai'
    }
  });
});

// Error Handler Middleware (must be last)
app.use(errorHandler);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ 
    success: false,
    message: 'Route not found' 
  });
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}.`);
  console.log(`Socket.IO enabled for real-time features.`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}.`);
  if (process.env.APP_NAME) console.log(`Application: ${process.env.APP_NAME}.`);
});

module.exports = app;
