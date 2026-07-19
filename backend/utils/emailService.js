const nodemailer = require('nodemailer');
require('dotenv').config();

let transporter = null;

function getTransporter() {
    if (transporter) return transporter;

    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !user || !pass) {
        console.warn('Email service not configured. Emails will be logged to console.');
        return null;
    }

    transporter = nodemailer.createTransport({
        host: host,
        port: port || 587,
        secure: port === 465,
        auth: {
            user: user,
            pass: pass
        }
    });

    transporter.verify()
        .then(() => console.log('Email service ready'))
        .catch(err => console.warn('Email service error:', err.message));

    return transporter;
}

async function sendEmail(options) {
    const { to, subject, html, text } = options;
    
    const transport = getTransporter();
    
    if (!transport) {
        console.log('Email would have been sent:');
        console.log('  To:', to);
        console.log('  Subject:', subject);
        return { success: true, simulated: true };
    }

    try {
        const from = process.env.SMTP_FROM || 'AnnaJyoti <noreply@annajyoti.com>';
        
        const info = await transport.sendMail({
            from: from,
            to: to,
            subject: subject,
            html: html,
            text: text || stripHtml(html)
        });

        console.log('Email sent:', info.messageId);
        return { success: true, messageId: info.messageId };
        
    } catch (error) {
        console.error('Email send failed:', error.message);
        return { success: false, error: error.message };
    }
}

function stripHtml(html) {
    if (!html) return '';
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

async function sendWelcomeEmail(email, name) {
    const subject = 'Welcome to AnnaJyoti - Roshni failao, Seva karo';
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #1A3A2A; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                <h1 style="color: #52B788; margin: 0;">Anna<span style="color: #E8A040;">Jyoti</span></h1>
                <p style="color: white; font-size: 18px;">Roshni failao, Seva karo</p>
            </div>
            <div style="background: white; padding: 30px; border: 1px solid #F0F4F1; border-radius: 0 0 10px 10px;">
                <h2 style="color: #1A3A2A;">Welcome, ${name || 'Friend'}!</h2>
                <p style="color: #3D4F42; line-height: 1.8;">Thank you for joining AnnaJyoti, India's food and item donation platform. Together, we can eliminate hunger and reduce waste.</p>
                <p style="color: #3D4F42; line-height: 1.8;">You can now:</p>
                <ul style="color: #3D4F42; line-height: 1.8;">
                    <li>Donate surplus food and items</li>
                    <li>Connect with verified NGOs</li>
                    <li>Track your impact</li>
                    <li>Earn recognition on our leaderboard</li>
                </ul>
                <div style="text-align: center; margin-top: 30px;">
                    <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/donate-food.html" 
                       style="background: #1A3A2A; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                        Start Donating
                    </a>
                </div>
            </div>
        </div>
    `;

    return sendEmail({ to: email, subject, html });
}

async function sendPasswordResetEmail(email, resetToken) {
    const resetLink = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/forgot-password.html?token=${resetToken}`;
    const subject = 'Reset Your Password - AnnaJyoti';
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #1A3A2A; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                <h1 style="color: #52B788; margin: 0;">Anna<span style="color: #E8A040;">Jyoti</span></h1>
            </div>
            <div style="background: white; padding: 30px; border: 1px solid #F0F4F1; border-radius: 0 0 10px 10px;">
                <h2 style="color: #1A3A2A;">Reset Your Password</h2>
                <p style="color: #3D4F42; line-height: 1.8;">We received a request to reset your password. Click the button below to set a new password.</p>
                <div style="text-align: center; margin: 30px 0;">
                    <a href="${resetLink}" 
                       style="background: #1A3A2A; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                        Reset Password
                    </a>
                </div>
                <p style="color: #6B7A6D; font-size: 14px;">This link expires in 1 hour. If you didn't request this, please ignore this email.</p>
            </div>
        </div>
    `;

    return sendEmail({ to: email, subject, html });
}

async function sendOTPEmail(email, otp) {
    const subject = 'Your OTP - AnnaJyoti';
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #1A3A2A; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                <h1 style="color: #52B788; margin: 0;">Anna<span style="color: #E8A040;">Jyoti</span></h1>
            </div>
            <div style="background: white; padding: 30px; border: 1px solid #F0F4F1; border-radius: 0 0 10px 10px; text-align: center;">
                <h2 style="color: #1A3A2A;">Your OTP</h2>
                <p style="color: #3D4F42;">Use this OTP to verify your login:</p>
                <div style="font-size: 32px; font-weight: bold; color: #1A3A2A; letter-spacing: 8px; margin: 20px 0; padding: 15px; background: #F0FAF3; border-radius: 8px;">
                    ${otp}
                </div>
                <p style="color: #6B7A6D; font-size: 14px;">This OTP expires in 5 minutes. Do not share it with anyone.</p>
            </div>
        </div>
    `;

    return sendEmail({ to: email, subject, html });
}

async function sendDonationClaimedEmail(email, donationTitle, ngoName) {
    const subject = `Donation Claimed: ${donationTitle} - AnnaJyoti`;
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #1A3A2A; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
                <h1 style="color: #52B788; margin: 0;">Anna<span style="color: #E8A040;">Jyoti</span></h1>
            </div>
            <div style="background: white; padding: 30px; border: 1px solid #F0F4F1; border-radius: 0 0 10px 10px;">
                <h2 style="color: #1A3A2A;">Your Donation Has Been Claimed!</h2>
                <p style="color: #3D4F42; line-height: 1.8;">
                    <strong>${ngoName}</strong> has claimed your donation: <strong>${donationTitle}</strong>.
                </p>
                <p style="color: #3D4F42; line-height: 1.8;">A volunteer will pick up your donation soon. You can track the status in your dashboard.</p>
                <div style="text-align: center; margin-top: 20px;">
                    <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/donor-dashboard.html" 
                       style="background: #1A3A2A; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; font-weight: bold;">
                        View Dashboard
                    </a>
                </div>
            </div>
        </div>
    `;

    return sendEmail({ to: email, subject, html });
}

module.exports = {
    sendEmail,
    sendWelcomeEmail,
    sendPasswordResetEmail,
    sendOTPEmail,
    sendDonationClaimedEmail
};