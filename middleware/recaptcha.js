const axios = require('axios');

const RECAPTCHA_VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
const MIN_SCORE = 0.5;

const isEnabled = () =>
  Boolean(process.env.RECAPTCHA_SECRET_KEY) && process.env.DEV_MODE !== '1';

/**
 * Verifies a Google reCAPTCHA token (v2 checkbox or v3 score) sent by the client.
 * The token is read from the `x-recaptcha-token` header or a `recaptchaToken` body field.
 * When RECAPTCHA_SECRET_KEY is not configured (or DEV_MODE=1) verification is skipped.
 */
const verifyRecaptcha = (expectedAction) => async (req, res, next) => {
  if (!isEnabled()) {
    return next();
  }

  const token =
    req.headers['x-recaptcha-token'] ||
    (req.body && req.body.recaptchaToken) ||
    '';

  if (!token || typeof token !== 'string') {
    return res.status(400).json({
      success: false,
      code: 'RECAPTCHA_REQUIRED',
      message: 'Human verification is required for this action.'
    });
  }

  try {
    const params = new URLSearchParams({
      secret: process.env.RECAPTCHA_SECRET_KEY,
      response: token,
      remoteip: req.ip || ''
    });
    const { data } = await axios.post(RECAPTCHA_VERIFY_URL, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 5000
    });

    if (!data || !data.success) {
      return res.status(403).json({
        success: false,
        code: 'RECAPTCHA_FAILED',
        message: 'Human verification failed. Please try again.'
      });
    }

    // v3 responses carry a score and action; v2 responses do not.
    if (typeof data.score === 'number' && data.score < MIN_SCORE) {
      return res.status(403).json({
        success: false,
        code: 'RECAPTCHA_LOW_SCORE',
        message: 'Human verification failed. Please try again.'
      });
    }
    if (expectedAction && data.action && data.action !== expectedAction) {
      return res.status(403).json({
        success: false,
        code: 'RECAPTCHA_ACTION_MISMATCH',
        message: 'Human verification failed. Please try again.'
      });
    }

    req.recaptcha = data;
    return next();
  } catch (error) {
    console.error('reCAPTCHA verification error:', error.message);
    return res.status(503).json({
      success: false,
      code: 'RECAPTCHA_UNAVAILABLE',
      message: 'Human verification is temporarily unavailable. Please try again.'
    });
  }
};

module.exports = { verifyRecaptcha, isRecaptchaEnabled: isEnabled };
