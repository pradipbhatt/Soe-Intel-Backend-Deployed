const { Resend } = require('resend');

// Hardcoded API key as fallback (for production deployment)
const RESEND_API_KEY = process.env.RESEND_API_KEY || 're_SQS3G2wN_AjZqzKdzzPUTa6p4Cq36fhP4';
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';

// Log email service initialization
console.log('📧 Initializing Email Service with Resend...');
console.log('📋 Resend Configuration:', {
  apiKey: RESEND_API_KEY ? `${RESEND_API_KEY.substring(0, 8)}***` : 'NOT SET',
  fromEmail: RESEND_FROM_EMAIL
});

const resend = new Resend(RESEND_API_KEY);

// Verify API key is set
if (!RESEND_API_KEY) {
  console.error('❌ RESEND_API_KEY is not set');
  console.error('⚠️  Email functionality will NOT work');
} else {
  console.log('✅ Resend API key is configured');
}

const sendOtpEmail = async (email, otp) => {
  console.log(`📨 [OTP] Attempting to send OTP to: ${email}`);
  console.log(`📨 [OTP] OTP value: ${otp}`);
  console.log(`📨 [OTP] Using Resend API`);
  console.log(`📨 [OTP] From Email: ${RESEND_FROM_EMAIL}`);

  const startTime = Date.now();
  try {
    console.log(`⏳ [OTP] Sending email via Resend...`);

    const data = await resend.emails.send({
      from: RESEND_FROM_EMAIL,
      to: email,
      subject: 'Sikaiverse - Email Verification',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
          <h2 style="color: #6d28d9;">Email Verification</h2>
          <p>Your OTP for Sikaiverse verification is:</p>
          <h1 style="font-size: 32px; letter-spacing: 5px; color: #333;">${otp}</h1>
          <p>This OTP is valid for 5 minutes.</p>
          <p>If you did not request this, please ignore this email.</p>
        </div>
      `
    });

    const duration = Date.now() - startTime;

    // Check if the response contains an error
    if (data.error) {
      console.error(`❌ [OTP] Email API returned error after ${duration}ms`);
      console.error(`📦 [OTP] Full Response:`, JSON.stringify(data, null, 2));
      console.error(`❌ [OTP] Error: ${data.error.message}`);

      // Provide specific guidance for common errors
      if (data.error.statusCode === 403 && data.error.message.includes('verify a domain')) {
        console.error('⚠️  [OTP] Domain verification required');
        console.error('💡 [OTP] Options:');
        console.error('   1. Verify a domain at resend.com/domains');
        console.error('   2. For testing, only send to: bhattsammar04@gmail.com');
        console.error('   3. Switch to a different email provider (e.g., SendGrid, Mailgun)');
      }

      return false;
    }

    console.log(`✅ [OTP] Email sent successfully in ${duration}ms`);
    console.log(`📦 [OTP] Full Response:`, JSON.stringify(data, null, 2));
    console.log(`✅ [OTP] Email ID: ${data?.data?.id || data?.id || 'N/A'}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [OTP] Email failed after ${duration}ms`);
    console.error(`❌ [OTP] Error Type: ${error.constructor.name}`);
    console.error(`❌ [OTP] Error details:`, {
      name: error.name,
      message: error.message,
      statusCode: error.statusCode,
      code: error.code
    });
    console.error(`📦 [OTP] Full Error Object:`, JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
    if (error.stack) {
      console.error(`📚 [OTP] Stack Trace:`, error.stack);
    }

    // Provide specific error guidance
    if (error.message?.includes('API key')) {
      console.error('⚠️  [OTP] Invalid or missing API key');
      console.error('💡 [OTP] Check that RESEND_API_KEY is set correctly');
    } else if (error.message?.includes('from')) {
      console.error('⚠️  [OTP] Invalid from email address');
      console.error('💡 [OTP] Use onboarding@resend.dev or verify your domain');
    } else if (error.statusCode === 429) {
      console.error('⚠️  [OTP] Rate limit exceeded');
      console.error('💡 [OTP] Free tier: 100 emails/day, 3000/month');
    }

    return false;
  }
};

const sendPasswordResetEmail = async (email, resetLink) => {
  console.log(`📨 [RESET] Attempting to send password reset to: ${email}`);
  console.log(`📨 [RESET] Reset Link: ${resetLink}`);
  console.log(`📨 [RESET] Using Resend API`);
  console.log(`📨 [RESET] From Email: ${RESEND_FROM_EMAIL}`);

  const startTime = Date.now();
  try {
    console.log(`⏳ [RESET] Sending email via Resend...`);

    const data = await resend.emails.send({
      from: RESEND_FROM_EMAIL,
      to: email,
      subject: 'Sikaiverse - Reset Your Password',
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; color: #333;">
          <h2 style="color: #6d28d9;">Reset Password</h2>
          <p>You requested to reset your password. Click the link below to proceed:</p>
          <a href="${resetLink}" style="display: inline-block; padding: 10px 20px; background-color: #6d28d9; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0;">Reset Password</a>
          <p>If you did not request this, please ignore this email.</p>
          <p>This link will expire in 1 hour.</p>
        </div>
      `
    });

    const duration = Date.now() - startTime;

    // Check if the response contains an error
    if (data.error) {
      console.error(`❌ [RESET] Email API returned error after ${duration}ms`);
      console.error(`📦 [RESET] Full Response:`, JSON.stringify(data, null, 2));
      console.error(`❌ [RESET] Error: ${data.error.message}`);

      // Provide specific guidance for common errors
      if (data.error.statusCode === 403 && data.error.message.includes('verify a domain')) {
        console.error('⚠️  [RESET] Domain verification required');
        console.error('💡 [RESET] Options:');
        console.error('   1. Verify a domain at resend.com/domains');
        console.error('   2. For testing, only send to: bhattsammar04@gmail.com');
        console.error('   3. Switch to a different email provider (e.g., SendGrid, Mailgun)');
      }

      return false;
    }

    console.log(`✅ [RESET] Email sent successfully in ${duration}ms`);
    console.log(`📦 [RESET] Full Response:`, JSON.stringify(data, null, 2));
    console.log(`✅ [RESET] Email ID: ${data?.data?.id || data?.id || 'N/A'}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [RESET] Email failed after ${duration}ms`);
    console.error(`❌ [RESET] Error Type: ${error.constructor.name}`);
    console.error(`❌ [RESET] Error details:`, {
      name: error.name,
      message: error.message,
      statusCode: error.statusCode,
      code: error.code
    });
    console.error(`📦 [RESET] Full Error Object:`, JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
    if (error.stack) {
      console.error(`📚 [RESET] Stack Trace:`, error.stack);
    }

    // Provide specific error guidance
    if (error.message?.includes('API key')) {
      console.error('⚠️  [RESET] Invalid or missing API key');
      console.error('💡 [RESET] Check that RESEND_API_KEY is set correctly');
    } else if (error.message?.includes('from')) {
      console.error('⚠️  [RESET] Invalid from email address');
      console.error('💡 [RESET] Use onboarding@resend.dev or verify your domain');
    } else if (error.statusCode === 429) {
      console.error('⚠️  [RESET] Rate limit exceeded');
      console.error('💡 [RESET] Free tier: 100 emails/day, 3000/month');
    }

    return false;
  }
};

module.exports = { sendOtpEmail, sendPasswordResetEmail };
