const crypto = require('crypto');

// Encryption configuration
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;
const ITERATIONS = 100000;

// Get encryption key from environment or generate a default one
const getEncryptionKey = () => {
  const secret = process.env.ENCRYPTION_SECRET || 'default-mcq-encryption-key-change-in-production';
  return crypto.pbkdf2Sync(secret, 'salt', ITERATIONS, KEY_LENGTH, 'sha512');
};

/**
 * Encrypt sensitive data (MCQ answers)
 * @param {Object} data - Data to encrypt
 * @returns {string} - Encrypted data as base64 string
 */
const encrypt = (data) => {
  try {
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = getEncryptionKey();
    
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    
    const jsonData = JSON.stringify(data);
    let encrypted = cipher.update(jsonData, 'utf8', 'base64');
    encrypted += cipher.final('base64');
    
    const authTag = cipher.getAuthTag();
    
    // Combine IV + encrypted data + auth tag
    const result = Buffer.concat([
      iv,
      Buffer.from(encrypted, 'base64'),
      authTag
    ]);
    
    return result.toString('base64');
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt data');
  }
};

/**
 * Decrypt encrypted data
 * @param {string} encryptedData - Base64 encrypted string
 * @returns {Object} - Decrypted data
 */
const decrypt = (encryptedData) => {
  try {
    const buffer = Buffer.from(encryptedData, 'base64');
    
    const iv = buffer.slice(0, IV_LENGTH);
    const authTag = buffer.slice(buffer.length - TAG_LENGTH);
    const encrypted = buffer.slice(IV_LENGTH, buffer.length - TAG_LENGTH);
    
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encrypted, null, 'utf8');
    decrypted += decipher.final('utf8');
    
    return JSON.parse(decrypted);
  } catch (error) {
    console.error('Decryption error:', error);
    throw new Error('Failed to decrypt data');
  }
};

/**
 * Create a secure hash of quiz answers for verification
 * @param {Array} answers - Array of answer objects
 * @returns {string} - Hash string
 */
const hashAnswers = (answers) => {
  const data = JSON.stringify(answers.sort((a, b) => a.mcqId.localeCompare(b.mcqId)));
  return crypto.createHash('sha256').update(data).digest('hex');
};

/**
 * Generate a unique session token
 * @returns {string} - Session token
 */
const generateSessionToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

module.exports = {
  encrypt,
  decrypt,
  hashAnswers,
  generateSessionToken
};
