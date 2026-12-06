const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    console.log('Connecting to MongoDB...');
    
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000, // 10 second timeout
      socketTimeoutMS: 45000,
      // Keep total connections across instances well under the Atlas cap.
      maxPoolSize: Number(process.env.MONGO_MAX_POOL) || 20,
      minPoolSize: 2,
    });

    console.log(`MongoDB connected. Host=${conn.connection.host} Database=${conn.connection.name}`);
    
    // Handle connection events
    mongoose.connection.on('error', (err) => {
      console.error('MongoDB connection error:', err);
    });
    
    mongoose.connection.on('disconnected', () => {
      console.log('MongoDB disconnected.');
    });
    
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    console.log('Continuing without MongoDB. Some features will be unavailable.');
    // Don't exit in development mode - allow server to start
    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }
};

module.exports = connectDB;
