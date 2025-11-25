const sgMail = require('@sendgrid/mail');

// SendGrid API Key from environment variable
const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const SENDGRID_FROM_EMAIL = process.env.SENDGRID_FROM_EMAIL || 'noreply@sikaiverse.app';

// Log email service initialization
console.log('📧 Initializing Email Service with SendGrid...');
console.log('📋 SendGrid Configuration:', {
    apiKey: SENDGRID_API_KEY ? `${SENDGRID_API_KEY.substring(0, 8)}***` : 'NOT SET',
    fromEmail: SENDGRID_FROM_EMAIL
});

// Set API key
if (SENDGRID_API_KEY) {
    sgMail.setApiKey(SENDGRID_API_KEY);
    console.log('✅ SendGrid API key is configured');
} else {
    console.error('❌ SENDGRID_API_KEY is not set');
    console.error('⚠️  Email functionality will NOT work');
}

// OTP email function removed - using Firebase email verification instead

const sendPasswordResetEmail = async (email, resetLink) => {
    console.log(`📨 [RESET] Attempting to send password reset to: ${email}`);
    console.log(`📨 [RESET] Reset Link: ${resetLink}`);
    console.log(`📨 [RESET] Using SendGrid API`);
    console.log(`📨 [RESET] From Email: ${SENDGRID_FROM_EMAIL}`);

    const startTime = Date.now();
    try {
        console.log(`⏳ [RESET] Sending email via SendGrid...`);

        const msg = {
            to: email,
            from: SENDGRID_FROM_EMAIL,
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
        };

        const response = await sgMail.send(msg);

        const duration = Date.now() - startTime;
        console.log(`✅ [RESET] Email sent successfully in ${duration}ms`);
        console.log(`📦 [RESET] Response Status:`, response[0].statusCode);
        console.log(`✅ [RESET] Message ID: ${response[0].headers['x-message-id'] || 'N/A'}`);
        return true;
    } catch (error) {
        const duration = Date.now() - startTime;

        console.error(`❌ [RESET] Email failed after ${duration}ms`);
        console.error(`❌ [RESET] Error Type: ${error.constructor.name}`);
        console.error(`❌ [RESET] Error details:`, {
            name: error.name,
            message: error.message,
            code: error.code,
            statusCode: error.response?.statusCode
        });

        // Log response body if available
        if (error.response?.body) {
            console.error(`📦 [RESET] Error Response:`, JSON.stringify(error.response.body, null, 2));
        }

        if (error.stack) {
            console.error(`📚 [RESET] Stack Trace:`, error.stack);
        }

        // Provide specific error guidance
        if (error.code === 401 || error.response?.statusCode === 401) {
            console.error('⚠️  [RESET] Invalid or missing API key');
            console.error('💡 [RESET] Check that SENDGRID_API_KEY is set correctly');
        } else if (error.code === 403 || error.response?.statusCode === 403) {
            console.error('⚠️  [RESET] Sender verification required');
            console.error('💡 [RESET] Verify your sender email at sendgrid.com/settings/sender_auth');
        } else if (error.response?.statusCode === 429) {
            console.error('⚠️  [RESET] Rate limit exceeded');
            console.error('💡 [RESET] Free tier: 100 emails/day');
        }

        return false;
    }
};

module.exports = { sendPasswordResetEmail };
