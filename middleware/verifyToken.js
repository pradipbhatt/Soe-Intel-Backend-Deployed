const { admin } = require('../config/firebase');
const User = require('../models/User');

const verifyToken = async (req, res, next) => {
  if (process.env.DEV_AUTH_BYPASS === '1') {
    const devUid = req.headers['x-dev-uid'] || req.body?.devUid;
    if (devUid) {
      try {
        let user = await User.findOne({ uid: devUid });
        if (!user) {
          user = await User.create({
            uid: devUid,
            email: `${devUid}@local.dev`,
            displayName: devUid,
            photoURL: '',
            role: 'user'
          });
        }
        req.user = {
          uid: user.uid,
          _id: user._id,
          role: user.role
        };
        return next();
      } catch (e) {
        console.error('Development auth bypass error:', e);
        return res.status(500).json({ message: 'Dev auth bypass failed' });
      }
    }
  }

  let token = req.headers.authorization?.split(' ')[1];
  if (!token && req.body && req.body.idToken) {
    token = req.body.idToken;
  }

  if (!token) return res.status(403).json({ message: 'Token is required' });

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);

    let user = await User.findOne({ uid: decodedToken.uid });
    if (!user) {
      user = await User.create({
        uid: decodedToken.uid,
        email: decodedToken.email,
        displayName: decodedToken.name || 'Anonymous',
        photoURL: decodedToken.picture || '',
        role: 'user'
      });
    }

    req.user = {
      ...decodedToken,
      _id: user._id,
      role: user.role
    };

    next();
  } catch (err) {
    console.error('Token verification error:', err);
    res.status(401).json({ message: 'Unauthorized' });
  }
};

module.exports = verifyToken;


