# SendGrid Setup Guide

## Why SendGrid?

- ✅ **100 emails/day free** (no credit card required)
- ✅ **No domain verification required** for free tier
- ✅ **HTTP-based API** (works on Render - SMTP is blocked)
- ✅ **Reliable delivery**
- ✅ **Works immediately**

## Step 1: Create SendGrid Account

1. Go to [sendgrid.com/free](https://sendgrid.com/free/)
2. Sign up for a free account
3. Verify your email address

## Step 2: Create API Key

1. Log in to SendGrid dashboard
2. Go to **Settings** → **API Keys**
3. Click **Create API Key**
4. Name it: `Sikaiverse Production`
5. Select **Full Access** (or at minimum: **Mail Send**)
6. Click **Create & View**
7. **COPY THE API KEY** (you won't see it again!)

## Step 3: Verify Sender Identity

SendGrid requires you to verify your sender email address:

1. Go to **Settings** → **Sender Authentication**
2. Click **Verify a Single Sender**
3. Fill in the form:
   - **From Name**: Sikaiverse
   - **From Email Address**: `bhattsammar04@gmail.com` (your email)
   - **Reply To**: `bhattsammar04@gmail.com`
   - **Company**: Sikaiverse
   - **Address, City, State, Zip, Country**: Your details
4. Click **Create**
5. **Check your email** and click the verification link

## Step 4: Install SendGrid Package

```bash
cd /home/pradip/Desktop/Sikaiverse/Soe-Intel-Backend-Deployed
npm install @sendgrid/mail
```

## Step 5: Update Environment Variables

### Local Development (.env file)
```bash
# Replace with your actual API key
SENDGRID_API_KEY=SG.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SENDGRID_FROM_EMAIL=bhattsammar04@gmail.com
```

### Render Dashboard
1. Go to your Render service
2. Click **Environment** tab
3. Add these environment variables:
   - `SENDGRID_API_KEY`: Your API key from Step 2
   - `SENDGRID_FROM_EMAIL`: `bhattsammar04@gmail.com`
4. Click **Save Changes**

## Step 6: Switch to SendGrid in Code

Replace the current `emailService.js` with the SendGrid version:

```bash
cd /home/pradip/Desktop/Sikaiverse/Soe-Intel-Backend-Deployed
mv utils/emailService.js utils/emailService-resend-backup.js
mv utils/emailService-sendgrid.js utils/emailService.js
```

## Step 7: Deploy to Render

```bash
git add .
git commit -m "Switch to SendGrid for email delivery"
git push origin main
```

Render will auto-deploy and your emails will start working!

## Testing

After deployment, test by:
1. Signing up with any email address
2. Check Render logs for success messages
3. Check the recipient's inbox

## Monitoring

View email statistics in SendGrid dashboard:
- **Activity** → **Activity Feed** (see all sent emails)
- **Stats** → **Overview** (delivery rates, opens, clicks)

## Troubleshooting

### Error: "The from address does not match a verified Sender Identity"
- Go to **Settings** → **Sender Authentication**
- Make sure your email is verified (green checkmark)
- Use the exact email address you verified

### Error: "Unauthorized"
- Check that `SENDGRID_API_KEY` is set correctly in Render
- Make sure the API key has **Mail Send** permissions

### Emails not arriving
- Check spam folder
- Check SendGrid Activity Feed for delivery status
- Verify sender identity is confirmed

## Free Tier Limits

- **100 emails per day**
- **No credit card required**
- **No expiration**

If you need more:
- Upgrade to Essentials plan: $19.95/month for 50,000 emails
- Or get a custom domain and use Resend

## Reverting to Resend

If you get a custom domain later and want to switch back to Resend:

```bash
mv utils/emailService.js utils/emailService-sendgrid.js
mv utils/emailService-resend-backup.js utils/emailService.js
```

Then update environment variables to use Resend again.
