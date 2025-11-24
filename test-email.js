require('dotenv').config();
const { sendOtpEmail } = require('./utils/emailService');

async function testEmail() {
    console.log('Testing email service...');
    console.log('SMTP_HOST:', process.env.SMTP_HOST);
    console.log('SMTP_PORT:', process.env.SMTP_PORT);
    console.log('SMTP_USER:', process.env.SMTP_USER);

    const result = await sendOtpEmail(process.env.SMTP_USER, '123456');
    if (result) {
        console.log('✅ Email test successful!');
    } else {
        console.log('❌ Email test failed.');
    }
    process.exit(0);
}

testEmail();
