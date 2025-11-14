const { isAdmin } = require('./auth');

// Export the isAdmin middleware as adminAuth for consistency
module.exports = isAdmin;
