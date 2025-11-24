const { Resend } = require('resend');

// Log email service initialization
console.log('📧 Initializing Email Service with Resend...');
console.log('📋 Resend Configuration:', {
  apiKey: process.env.RESEND_API_KEY ? `${process.env.RESEND_API_KEY.substring(0, 8)}***` : 'NOT SET',
  fromEmail: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'
});

const resend = new Resend(process.env.RESEND_API_KEY);

// Verify API key is set
if (!process.env.RESEND_API_KEY) {
  console.error('❌ RESEND_API_KEY is not set in environment variables');
  console.error('⚠️  Email functionality will NOT work');
  console.error('💡 Add RESEND_API_KEY to your .env file or Render environment variables');
} else {
  console.log('✅ Resend API key is configured');
}

const sendOtpEmail = async (email, otp) => {
  console.log(`📨 [OTP] Attempting to send OTP to: ${email}`);
  console.log(`📨 [OTP] Using Resend API`);

  const startTime = Date.now();
  try {
    console.log(`⏳ [OTP] Sending email via Resend...`);

    const data = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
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
    console.log(`✅ [OTP] Email sent successfully in ${duration}ms`);
    console.log(`✅ [OTP] Email ID: ${data.id}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [OTP] Email failed after ${duration}ms`);
    console.error(`❌ [OTP] Error details:`, {
      name: error.name,
      message: error.message,
      statusCode: error.statusCode
    });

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
  console.log(`📨 [RESET] Using Resend API`);

  const startTime = Date.now();
  try {
    console.log(`⏳ [RESET] Sending email via Resend...`);

    const data = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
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
    console.log(`✅ [RESET] Email sent successfully in ${duration}ms`);
    console.log(`✅ [RESET] Email ID: ${data.id}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [RESET] Email failed after ${duration}ms`);
    console.error(`❌ [RESET] Error details:`, {
      name: error.name,
      message: error.message,
      statusCode: error.statusCode
    });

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
