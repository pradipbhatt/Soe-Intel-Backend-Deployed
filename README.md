# SOE Intel Platform - Backend API

A robust backend API for the SOE Intel Platform built with Node.js, Express, MongoDB, and Firebase Authentication.

## 🚀 Features

- **Firebase Authentication** - Secure user authentication with Firebase
- **MongoDB Database** - Scalable NoSQL database with Mongoose ORM
- **Redis Caching** - Fast caching layer for improved performance
- **Cloudinary Integration** - Image and media storage
- **Rate Limiting** - API rate limiting for security
- **Security** - Helmet, CORS, and MongoDB sanitization
- **Email Service** - Nodemailer integration for email notifications
- **Validation** - Express-validator for input validation

## 📁 Project Structure

```
SOE-Intel-Hakathon/
├── config/
│   ├── db.js              # MongoDB configuration
│   ├── firebase.js        # Firebase Admin SDK setup
│   ├── cloudinary.js      # Cloudinary configuration
│   └── redis.js           # Redis configuration
├── models/
│   └── User.js            # User model schema
├── routes/
│   └── auth.js            # Authentication routes
├── controllers/
│   └── authController.js  # Authentication controllers
├── middleware/
│   ├── auth.js            # Authentication middleware
│   └── errorHandler.js    # Global error handler
├── utils/
│   ├── validators.js      # Validation utilities
│   └── response.js        # Response helpers
├── .env                   # Environment variables
├── .gitignore            # Git ignore file
├── server.js             # Main server file
└── package.json          # Dependencies
```

## 🛠️ Installation

1. **Install Dependencies**

```bash
npm install
```

2. **Environment Setup**
   The `.env` file is already configured with:

- MongoDB connection
- Firebase credentials
- Cloudinary settings
- Redis configuration
- SMTP email settings

3. **Start the Server**

Development mode (with auto-reload):

```bash
npm run dev
```

Production mode:

```bash
npm start
```

## 📡 API Endpoints

### Authentication Routes

#### 1. Health Check

```
GET /health
```

Check if the server is running.

#### 2. Sign Up

```
POST /api/auth/signup
Content-Type: application/json

{
  "idToken": "firebase_id_token_here"
}
```

#### 3. Login

```
POST /api/auth/login
Content-Type: application/json

{
  "idToken": "firebase_id_token_here"
}
```

#### 4. Get Current User Profile

```
GET /api/auth/me
Authorization: Bearer <firebase_id_token>
```

#### 5. Update Profile

```
PUT /api/auth/profile
Authorization: Bearer <firebase_id_token>
Content-Type: application/json

{
  "displayName": "John Doe",
  "bio": "Software Developer",
  "phoneNumber": "+1234567890",
  "preferences": {
    "notifications": true,
    "theme": "dark"
  }
}
```

#### 6. Verify Token

```
POST /api/auth/verify-token
Content-Type: application/json

{
  "idToken": "firebase_id_token_here"
}
```

#### 7. Delete Account

```
DELETE /api/auth/account
Authorization: Bearer <firebase_id_token>
```

## 🔐 Authentication Flow

1. **Client Side**: User signs in with Firebase (Google, Email, etc.)
2. **Get ID Token**: Client receives Firebase ID token
3. **API Request**: Send ID token to backend API
4. **Verification**: Backend verifies token with Firebase Admin SDK
5. **Database**: User is created/updated in MongoDB
6. **Response**: API returns user data

## 🧪 Testing the API

### Using cURL

**Health Check:**

```bash
curl http://localhost:5000/api/health
```

**Login (after getting Firebase token):**

```bash
curl -X POST http://localhost:5000/api/auth/login
  -H "Content-Type: application/json" \
  -d '{"idToken": "your_firebase_token_here"}'
```

**Get Profile:**

```bash
curl http://localhost:5000/api/auth/me \
  -H "Authorization: Bearer your_firebase_token_here"
```

## 🔒 Security Features

- **Helmet**: Sets security-related HTTP headers
- **CORS**: Cross-Origin Resource Sharing enabled
- **Rate Limiting**: Prevents abuse (disabled in dev mode)
- **MongoDB Sanitization**: Prevents NoSQL injection
- **Input Validation**: Express-validator for request validation
- **Firebase Auth**: Secure token-based authentication

## 📊 Database Models

### User Model

```javascript
{
  firebaseUid: String (unique),
  email: String (required, unique),
  displayName: String,
  photoURL: String,
  phoneNumber: String,
  provider: String (google/email/facebook/github),
  emailVerified: Boolean,
  role: String (user/admin/moderator),
  isActive: Boolean,
  bio: String,
  lastLogin: Date,
  loginCount: Number,
  preferences: {
    notifications: Boolean,
    theme: String
  },
  createdAt: Date,
  updatedAt: Date
}
```

## 🌐 Environment Variables

See `.env` file for all configuration options:

- `PORT` - Server port (default: 5000)
- `MONGO_URI` - MongoDB connection string
- `FIREBASE_*` - Firebase configuration
- `CLOUDINARY_*` - Cloudinary configuration
- `REDIS_*` - Redis configuration
- `SMTP_*` - Email configuration

## 🚦 Development Mode

In development mode (`DEV_MODE=1`):

- Rate limiting is disabled
- Detailed error messages are shown
- CORS allows all origins

## 📝 Notes

- Firebase Admin SDK initialization requires proper credentials
- For production, consider using Firebase service account JSON file
- Redis is optional but recommended for caching
- Make sure to secure your `.env` file and never commit it to version control

## 🤝 Sprint 1 Focus: Authentication

This initial setup focuses on:

- ✅ User registration and login with Firebase
- ✅ User profile management
- ✅ Token verification
- ✅ Protected routes
- ✅ Role-based access control (prepared)

## 📈 Next Steps

- Implement additional features (posts, comments, etc.)
- Add Socket.io for real-time features
- Implement background jobs with Bull
- Add more comprehensive testing
- Set up CI/CD pipeline

## 🐛 Troubleshooting

**MongoDB Connection Error:**

- Check if MongoDB URI is correct
- Ensure network access is allowed for your IP

**Firebase Error:**

- Verify Firebase credentials in `.env`
- Check if Firebase Admin SDK is properly initialized

**Redis Connection Error:**

- Redis is optional; the app will continue without it
- Verify Redis URL and credentials if you need caching



## 🔐 Download protection (rate limit + reCAPTCHA)

PDF downloads are proxied through `GET /api/pdfs/:id/download`, which is rate
limited per IP and (when configured) requires a Google reCAPTCHA token. The raw
file URL is fetched server-side and streamed back, so the download count is
accurate and bulk scraping is slowed down.

Environment variables:

```bash
# Backend (.env)
RECAPTCHA_SECRET_KEY=your_recaptcha_secret_key   # enables verification when set

# Frontend (.env.local)
NEXT_PUBLIC_RECAPTCHA_SITE_KEY=your_recaptcha_site_key
```

- The client sends the token in the `x-recaptcha-token` header.
- reCAPTCHA v2 (checkbox) and v3 (score) responses are both supported; v3
  scores below `0.5` are rejected.
- Verification is skipped when `RECAPTCHA_SECRET_KEY` is unset or `DEV_MODE=1`,
  so local development keeps working without keys. Set the keys in production.
- Download limit: 20 per 15 minutes per IP (`downloadLimiter`); AI document
  endpoints: 30 per 15 minutes per IP (`aiLimiter`). Both are tuned in
  `middleware/rateLimiter.js`.

## 📄 License

ISC

---

**Made with ❤️ for SOE Intel Platform**
