const nodemailer = require('nodemailer');

// Log email service initialization
console.log('📧 Initializing Email Service...');
console.log('📋 SMTP Configuration:', {
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT || 587,
  secure: process.env.SMTP_PORT == 465,
  user: process.env.SMTP_USER ? `${process.env.SMTP_USER.substring(0, 3)}***` : 'NOT SET'
});

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT || 587,
  secure: process.env.SMTP_PORT == 465, // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },
  tls: {
    rejectUnauthorized: false // Helps with some self-signed cert issues in dev/render
  },
  connectionTimeout: 10000, // 10 seconds
  greetingTimeout: 10000,
  socketTimeout: 10000
});

// Verify connection configuration on startup
console.log('🔍 Verifying SMTP connection...');
transporter.verify(function (error, success) {
  if (error) {
    console.error('❌ SMTP Connection Failed:', {
      code: error.code,
      command: error.command,
      message: error.message,
      syscall: error.syscall
    });
    console.error('⚠️  Email functionality will NOT work. Common causes:');
    console.error('   1. Cloud provider (Render) blocks SMTP ports (25, 465, 587)');
    console.error('   2. Invalid SMTP credentials');
    console.error('   3. Gmail blocking data center IPs');
    console.error('💡 Solution: Use Resend/SendGrid API instead of SMTP');
  } else {
    console.log('✅ SMTP Server is ready to send emails');
  }
});

const sendOtpEmail = async (email, otp) => {
  console.log(`📨 [OTP] Attempting to send OTP to: ${email}`);
  console.log(`📨 [OTP] Using SMTP: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT}`);

  const mailOptions = {
    from: process.env.SMTP_USER,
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
  };

  const startTime = Date.now();
  try {
    console.log(`⏳ [OTP] Connecting to SMTP server...`);
    const info = await transporter.sendMail(mailOptions);
    const duration = Date.now() - startTime;

    console.log(`✅ [OTP] Email sent successfully in ${duration}ms`);
    console.log(`✅ [OTP] Message ID: ${info.messageId}`);
    console.log(`✅ [OTP] Response: ${info.response}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [OTP] Email failed after ${duration}ms`);
    console.error(`❌ [OTP] Error details:`, {
      code: error.code,
      command: error.command,
      message: error.message,
      syscall: error.syscall,
      errno: error.errno
    });

    // Provide specific error guidance
    if (error.code === 'ETIMEDOUT') {
      console.error('⚠️  [OTP] Connection timeout - SMTP port is likely blocked by cloud provider');
      console.error('💡 [OTP] Render blocks ports 25, 465, 587 to prevent spam');
      console.error('💡 [OTP] Solution: Switch to Resend API (resend.com) - free tier available');
    } else if (error.code === 'EAUTH') {
      console.error('⚠️  [OTP] Authentication failed - check SMTP credentials');
    } else if (error.code === 'ECONNREFUSED') {
      console.error('⚠️  [OTP] Connection refused - SMTP server may be down or unreachable');
    }

    return false;
  }
};

const sendPasswordResetEmail = async (email, resetLink) => {
  console.log(`📨 [RESET] Attempting to send password reset to: ${email}`);
  console.log(`📨 [RESET] Using SMTP: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT}`);

  const mailOptions = {
    from: process.env.SMTP_USER,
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
  };

  const startTime = Date.now();
  try {
    console.log(`⏳ [RESET] Connecting to SMTP server...`);
    const info = await transporter.sendMail(mailOptions);
    const duration = Date.now() - startTime;

    console.log(`✅ [RESET] Email sent successfully in ${duration}ms`);
    console.log(`✅ [RESET] Message ID: ${info.messageId}`);
    console.log(`✅ [RESET] Response: ${info.response}`);
    return true;
  } catch (error) {
    const duration = Date.now() - startTime;

    console.error(`❌ [RESET] Email failed after ${duration}ms`);
    console.error(`❌ [RESET] Error details:`, {
      code: error.code,
      command: error.command,
      message: error.message,
      syscall: error.syscall,
      errno: error.errno
    });

    // Provide specific error guidance
    if (error.code === 'ETIMEDOUT') {
      console.error('⚠️  [RESET] Connection timeout - SMTP port is likely blocked by cloud provider');
      console.error('💡 [RESET] Render blocks ports 25, 465, 587 to prevent spam');
      console.error('💡 [RESET] Solution: Switch to Resend API (resend.com) - free tier available');
    } else if (error.code === 'EAUTH') {
      console.error('⚠️  [RESET] Authentication failed - check SMTP credentials');
    } else if (error.code === 'ECONNREFUSED') {
      console.error('⚠️  [RESET] Connection refused - SMTP server may be down or unreachable');
    }

    return false;
  }
};

module.exports = { sendOtpEmail, sendPasswordResetEmail };
