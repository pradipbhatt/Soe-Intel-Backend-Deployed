require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { initializeFirebase } = require('./config/firebase');
const errorHandler = require('./middleware/errorHandler');
const AnonymousRoom = require('./models/AnonymousRoom');
const AnonymousMessage = require('./models/AnonymousMessage');
const AnonymousRoomLog = require('./models/AnonymousRoomLog');

const app = express();
const server = http.createServer(app);

console.log('Initializing Sikaiverse backend.');

// Connect to Database
connectDB();

// Initialize Firebase (optional)
initializeFirebase();

// Trust proxy - Required for Render/Heroku/AWS and other reverse proxies
// This allows express-rate-limit to get the real client IP from X-Forwarded-For header
app.set('trust proxy', 1);

// Browser origins allowed to call this API. Keep this closed: no wildcard.
const CORS_ALLOWED_ORIGINS = [
  'https://soeintel.vercel.app',
  'https://soe-intel.vercel.app',
  'https://sikaiverse.vercel.app',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  process.env.FRONTEND_URL
].filter(Boolean);

// Vercel preview deployments of the frontend-next project.
const VERCEL_PREVIEW_PATTERN = /^https:\/\/frontend-next-[a-z0-9-]+\.vercel\.app$/;

const isAllowedOrigin = (origin) =>
  CORS_ALLOWED_ORIGINS.includes(origin) || VERCEL_PREVIEW_PATTERN.test(origin);

// Initialize Socket.IO with enhanced CORS
const io = new Server(server, {
  cors: {
    origin: function (origin, callback) {
      // Allow requests with no origin (server-to-server, native apps)
      if (!origin) return callback(null, true);

      // In development, allow all origins
      if (process.env.NODE_ENV !== 'production' || process.env.DEV_MODE === '1') {
        return callback(null, true);
      }

      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }

      console.warn(`Socket.IO CORS blocked origin: ${origin}`);
      return callback(null, false);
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

// Map to track user socket connections for audio calls
const userSockets = new Map(); // userId -> socketId
const anonRooms = new Map(); // room code -> Map<socketId, anonId>

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Join user to their own room (for personal notifications)
  socket.on('user:join', (userId) => {
    socket.userId = userId; // Store userId on socket for typing events
    userSockets.set(userId.toString(), socket.id); // Track socket ID for audio calls
    socket.join(userId.toString());
    console.log(`User ${userId} joined their room, socket: ${socket.id}`);
  });

  // Join conversation room (signed-in users only)
  socket.on('chat:join_room', (conversationId) => {
    if (!socket.userId) {
      socket.emit('chat:error', { message: 'Sign in to join conversations.' });
      return;
    }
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
    const { to, from, fromName, fromPhoto, offer } = data;
    const recipientSocketId = userSockets.get(to.toString());

    console.log(`📞 Call initiated from ${from} to ${to}`);
    console.log(`   Recipient socket ID: ${recipientSocketId}`);
    console.log(`   Has offer: ${!!offer}`);

    if (recipientSocketId) {
      // ⚠️ CRITICAL: Must include the offer for WebRTC to work!
      io.to(recipientSocketId).emit('call:incoming', {
        from,
        fromName,
        fromPhoto,
        offer  // Frontend needs this to establish peer connection
      });
      console.log(`✅ Call incoming event sent to ${to}`);
    } else {
      console.warn(`❌ User ${to} not connected (no socket found)`);
      socket.emit('call:user-unavailable', { userId: to });
    }
  });

  // Answer call (send WebRTC answer)
  socket.on('call:answer', (data) => {
    const { to, answer } = data;
    const callerSocketId = userSockets.get(to.toString());

    console.log(`📨 Call answer from ${socket.userId} to ${to}`);

    if (callerSocketId) {
      io.to(callerSocketId).emit('call:answer', { answer });
      console.log(`✅ Answer sent to ${to}`);
    } else {
      console.warn(`❌ Caller ${to} not connected`);
    }
  });

  // Accept call (notification that call was accepted)
  socket.on('call:accepted', (data) => {
    const { to, from } = data;
    const callerSocketId = userSockets.get(to.toString());

    console.log(`✅ Call accepted by ${from}, notifying ${to}`);

    if (callerSocketId) {
      io.to(callerSocketId).emit('call:accepted', { from });
    }
  });

  // Reject call
  socket.on('call:rejected', (data) => {
    const { to } = data;
    const callerSocketId = userSockets.get(to.toString());

    console.log(`❌ Call rejected by ${socket.userId}, notifying ${to}`);

    if (callerSocketId) {
      io.to(callerSocketId).emit('call:rejected', {});
      console.log(`✅ Rejection sent to ${to}`);
    }
  });

  // End call
  socket.on('call:end', (data) => {
    const { to } = data;
    const otherSocketId = userSockets.get(to.toString());

    console.log(`📴 Call ended by ${socket.userId}, notifying ${to}`);

    if (otherSocketId) {
      io.to(otherSocketId).emit('call:ended', {});
      console.log(`✅ Call ended notification sent to ${to}`);
    }
  });

  // ICE candidates exchange
  socket.on('call:ice-candidate', (data) => {
    const { to, candidate } = data;
    const otherSocketId = userSockets.get(to.toString());

    console.log(`🧊 ICE candidate from ${socket.userId} to ${to}`);

    if (otherSocketId) {
      io.to(otherSocketId).emit('call:ice-candidate', { candidate });
    } else {
      console.warn(`❌ Cannot send ICE candidate, user ${to} not connected`);
    }
  });


  // ==================== END AUDIO CALL HANDLERS ====================

  // ==================== ANONYMOUS PUBLIC ROOMS ====================
  // Guests only: an authenticated socket cannot join these, and guests only
  // ever talk to other guests inside the same room.

  const anonRoomKey = (code) => `anon:${String(code)}`;

  const emitAnonPresence = (code) => {
    const members = anonRooms.get(code);
    const ids = members ? Array.from(new Set(members.values())) : [];
    io.to(anonRoomKey(code)).emit('anon:presence', { count: ids.length, members: ids });
  };

  const findAnonSocket = (code, anonId) => {
    const members = anonRooms.get(code);
    if (!members) return null;
    for (const [socketId, id] of members) {
      if (id === anonId) return io.sockets.sockets.get(socketId) ?? null;
    }
    return null;
  };

  const leaveAnonRoom = (code) => {
    if (!code) return;
    socket.leave(anonRoomKey(code));
    const members = anonRooms.get(code);
    if (members) {
      members.delete(socket.id);
      if (members.size === 0) anonRooms.delete(code);
    }
    emitAnonPresence(code);
  };

  socket.on('anon:join', ({ code, anonId } = {}) => {
    if (socket.userId) {
      socket.emit('anon:error', { message: 'Signed-in users cannot join anonymous rooms.' });
      return;
    }
    if (!code) return;
    if (socket.anonCode && socket.anonCode !== String(code)) leaveAnonRoom(socket.anonCode);
    socket.anonCode = String(code);
    socket.anonId = String(anonId || socket.id);
    socket.join(anonRoomKey(code));
    if (!anonRooms.has(socket.anonCode)) anonRooms.set(socket.anonCode, new Map());
    anonRooms.get(socket.anonCode).set(socket.id, socket.anonId);
    const memberCount = new Set(anonRooms.get(socket.anonCode).values()).size;
    AnonymousRoom.updateOne(
      { code: socket.anonCode, $or: [{ peakMembers: { $lt: memberCount } }, { peakMembers: { $exists: false } }] },
      { $set: { peakMembers: memberCount } }
    ).catch(() => {});
    emitAnonPresence(socket.anonCode);
  });

  socket.on('anon:leave', () => {
    leaveAnonRoom(socket.anonCode);
    socket.anonCode = undefined;
  });

  socket.on('anon:message', async ({ code, body } = {}) => {
    if (socket.userId) return;
    const roomCode = code ?? socket.anonCode;
    if (!roomCode || !socket.anonId || !socket.rooms.has(anonRoomKey(roomCode))) return;
    const text = String(body ?? '').trim().slice(0, 2000);
    if (!text) return;

    // Per-socket rate limit: at most 5 messages per second.
    const now = Date.now();
    socket.anonMsgTimes = (socket.anonMsgTimes ?? []).filter((time) => now - time < 1000);
    if (socket.anonMsgTimes.length >= 5) return;
    socket.anonMsgTimes.push(now);

    // Privacy: message content is never written to the database.
    // Only an aggregate counter is kept for the room log.
    try {
      await AnonymousRoom.updateOne(
        { code: roomCode },
        { $inc: { messageCount: 1 }, $set: { lastActiveAt: new Date() } }
      );
    } catch (error) {
      console.error('anon room counter update failed:', error.message);
    }

    io.to(anonRoomKey(roomCode)).emit('anon:message', {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      anonId: socket.anonId,
      body: text,
      createdAt: new Date().toISOString(),
    });
  });

  socket.on('anon:typing', ({ code } = {}) => {
    const roomCode = code ?? socket.anonCode;
    if (socket.userId || !roomCode) return;
    socket.to(anonRoomKey(roomCode)).emit('anon:typing', { anonId: socket.anonId });
  });

  // WebRTC voice-call signaling, relayed only between guests of one room.
  socket.on('anon:call:offer', ({ code, to, offer } = {}) => {
    if (socket.userId || !code || !to || !offer) return;
    const target = findAnonSocket(code, to);
    if (!target) {
      socket.emit('anon:call:unavailable', { to });
      return;
    }
    io.to(target.id).emit('anon:call:offer', { from: socket.anonId, offer });
  });

  socket.on('anon:call:answer', ({ code, to, answer } = {}) => {
    if (socket.userId || !code || !to || !answer) return;
    const target = findAnonSocket(code, to);
    if (target) io.to(target.id).emit('anon:call:answer', { from: socket.anonId, answer });
  });

  socket.on('anon:call:ice', ({ code, to, candidate } = {}) => {
    if (socket.userId || !code || !to || !candidate) return;
    const target = findAnonSocket(code, to);
    if (target) io.to(target.id).emit('anon:call:ice', { from: socket.anonId, candidate });
  });

  socket.on('anon:call:end', ({ code, to } = {}) => {
    if (socket.userId || !code) return;
    const target = to ? findAnonSocket(code, to) : null;
    if (target) io.to(target.id).emit('anon:call:ended', { from: socket.anonId });
  });

  // Ending a room deletes every message permanently.
  socket.on('anon:end', async ({ code } = {}) => {
    const roomCode = code ?? socket.anonCode;
    if (socket.userId || !roomCode) return;
    try {
      const room = await AnonymousRoom.findOneAndDelete({ code: roomCode });
      if (room) {
        await AnonymousRoomLog.create({
          code: room.code,
          createdAt: room.createdAt,
          endedAt: new Date(),
          messageCount: room.messageCount ?? 0,
          peakMembers: room.peakMembers ?? 0,
        });
      }
      // Purge any legacy stored content from older versions.
      await AnonymousMessage.deleteMany({ room: roomCode });
    } catch (error) {
      console.error('anon room delete failed:', error.message);
    }
    io.to(anonRoomKey(roomCode)).emit('anon:ended');
    const members = anonRooms.get(roomCode);
    if (members) {
      for (const id of members.keys()) io.sockets.sockets.get(id)?.leave(anonRoomKey(roomCode));
      anonRooms.delete(roomCode);
    }
  });
  // ==================== END ANONYMOUS PUBLIC ROOMS ====================

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);

    // Clean up user socket mapping
    if (socket.userId) {
      userSockets.delete(socket.userId.toString());
      console.log(`Removed user ${socket.userId} from active sockets map`);
    }

    // Anonymous rooms: drop the guest and refresh presence.
    if (socket.anonCode) {
      const code = socket.anonCode;
      const members = anonRooms.get(code);
      if (members) {
        members.delete(socket.id);
        if (members.size === 0) anonRooms.delete(code);
      }
      const ids = anonRooms.get(code) ? Array.from(new Set(anonRooms.get(code).values())) : [];
      io.to(`anon:${code}`).emit('anon:presence', { count: ids.length, members: ids });
    }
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
    // Allow requests with no origin (like mobile apps, curl, or same-origin)
    if (!origin) {
      if (process.env.NODE_ENV !== 'production') {
        console.log('Request with no origin - allowing');
      }
      return callback(null, true);
    }

    // In development, allow all origins
    if (process.env.NODE_ENV !== 'production' || process.env.DEV_MODE === '1') {
      if (process.env.DEV_MODE === '1') {
        console.log(`DEV MODE: Allowing origin: ${origin}`);
      }
      return callback(null, true);
    }

    // In production, only allow the known app origins (and Vercel previews)
    if (isAllowedOrigin(origin)) {
      if (process.env.DEBUG_CORS === '1') {
        console.log(`✅ Allowing whitelisted origin: ${origin}`);
      }
      return callback(null, true);
    }

    console.warn(`⚠️  CORS blocked origin: ${origin}`);
    return callback(null, false);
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
    'x-recaptcha-token',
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

// Additional CORS headers middleware for extra compatibility.
// Never reflects arbitrary origins: only the allowlist (or dev mode) gets headers.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowAll = process.env.NODE_ENV !== 'production' || process.env.DEV_MODE === '1';
  const allowed = !origin || allowAll || isAllowedOrigin(origin);

  if (allowed) {
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      // For requests without origin (same-origin or server-to-server), set a
      // default allowed origin instead of '*' when credentials are enabled
      res.setHeader('Access-Control-Allow-Origin', process.env.FRONTEND_URL || 'http://localhost:3000');
    }
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, x-auth-token, x-access-token, x-recaptcha-token');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, X-Content-Range, Set-Cookie');
  }

  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    return res.sendStatus(allowed ? 204 : 403);
  }

  next();
});

// Body Parser Middleware
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Handle preflight requests explicitly
app.options('*', cors());

// Rate Limiting (disabled in dev mode and never applied to loopback requests,
// so local development and curl testing can't lock the machine out)
const isLoopback = (req) => {
  const ip = req.ip || '';
  return ip === '::1' || ip === '127.0.0.1' || ip.startsWith('::ffff:127.0.0.1');
};

if (process.env.DEV_MODE !== '1') {
  // General API traffic: a single page can make 5-10 calls.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isLoopback,
    message: 'Too many requests from this IP. Please try again later.'
  });
  // Credentials are much more sensitive: keep this tight.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isLoopback,
    message: 'Too many authentication attempts. Try again in a few minutes.'
  });
  app.use('/api/', limiter);
  app.use('/api/auth/', authLimiter);
}

// Health Check Route
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Sikaiverse backend is running.',
    timestamp: new Date().toISOString()
  });
});

// Cacheable public GET responses (safe: no per-user data on these routes).
const publicCache = (maxAge) => (req, res, next) => {
  if (req.method === 'GET') {
    res.set('Cache-Control', `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 4}`);
  }
  next();
};
app.use('/api/posts', publicCache(30));
app.use('/api/notices', publicCache(60));
app.use('/api/testimonials/approved', publicCache(120));
app.use('/api/mcqs/categories', publicCache(300));

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/pdfs', require('./routes/pdf'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/mcqs', require('./routes/mcqRoutes'));
app.use('/api/scoreboard', require('./routes/scoreboardRoutes'));
app.use('/api/testimonials', require('./routes/testimonials'));
app.use('/api/connections', require('./routes/connections'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/anon', require('./routes/anonChat')); // Public anonymous chat rooms
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/ai', require('./routes/aiRoutes'));
app.use('/api/encryption', require('./routes/encryption')); // E2E Encryption key management
app.use('/api/seo', require('./routes/seo')); // SEO management
app.use('/api/notices', require('./routes/noticeRoutes')); // Notices management
app.use('/api/posts', require('./routes/postRoutes')); // Managed news/feed posts

// Root Route
app.get('/', (req, res) => {
  res.json({
    message: 'Sikaiverse API',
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
      ai: '/api/ai',
      seo: '/api/seo',
      notices: '/api/notices'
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
