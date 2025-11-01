const validator = require('validator');

/**
 * Validate email format
 */
const isValidEmail = (email) => {
  return validator.isEmail(email);
};

/**
 * Validate phone number
 */
const isValidPhone = (phone) => {
  return validator.isMobilePhone(phone);
};

/**
 * Validate URL
 */
const isValidURL = (url) => {
  return validator.isURL(url);
};

/**
 * Sanitize string
 */
const sanitizeString = (str) => {
  return validator.trim(validator.escape(str));
};

/**
 * Check if string is alphanumeric
 */
const isAlphanumeric = (str) => {
  return validator.isAlphanumeric(str);
};

module.exports = {
  isValidEmail,
  isValidPhone,
  isValidURL,
  sanitizeString,
  isAlphanumeric
};
