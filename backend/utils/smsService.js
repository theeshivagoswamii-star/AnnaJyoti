require('dotenv').config();

let twilioClient = null;

function getTwilioClient() {
    if (twilioClient) return twilioClient;

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!accountSid || !authToken || accountSid === 'your_twilio_account_sid') {
        console.warn('Twilio not configured. SMS will be logged to console.');
        return null;
    }

    try {
        twilioClient = require('twilio')(accountSid, authToken);
        console.log('SMS service ready');
        return twilioClient;
    } catch (error) {
        console.warn('Twilio package not installed. SMS disabled.');
        return null;
    }
}

async function sendSMS(options) {
    const { to, body } = options;

    const client = getTwilioClient();

    if (!client) {
        console.log('SMS would have been sent:');
        console.log('  To:', to);
        console.log('  Body:', body);
        return { success: true, simulated: true };
    }

    try {
        const from = process.env.TWILIO_MESSAGING_SERVICE_SID || process.env.TWILIO_PHONE_NUMBER;

        if (!from) {
            console.warn('Twilio phone number not configured');
            return { success: false, error: 'Sender phone number not configured' };
        }

        const message = await client.messages.create({
            body: body,
            from: from,
            to: to
        });

        console.log('SMS sent:', message.sid);
        return { success: true, messageId: message.sid };

    } catch (error) {
        console.error('SMS send failed:', error.message);
        return { success: false, error: error.message };
    }
}

async function sendOTPSMS(phone, otp) {
    const body = `Your AnnaJyoti OTP is: ${otp}. Valid for 5 minutes. Do not share with anyone. - AnnaJyoti`;

    return sendSMS({ to: phone, body });
}

async function sendDonationPickupSMS(phone, volunteerName, pickupAddress) {
    const body = `AnnaJyoti: ${volunteerName} is on the way to pick up your donation at ${pickupAddress}. Track in real-time on the app.`;

    return sendSMS({ to: phone, body });
}

async function sendPickupAssignedSMS(phone, donorName, pickupAddress, ngoName) {
    const body = `AnnaJyoti: New pickup! Collect donation from ${donorName} at ${pickupAddress} and deliver to ${ngoName}. Accept now on the app.`;

    return sendSMS({ to: phone, body });
}

async function sendDonationDeliveredSMS(phone, ngoName, mealsCount) {
    const body = `AnnaJyoti: Your donation has been delivered to ${ngoName}. ${mealsCount ? mealsCount + ' people will be fed!' : 'Thank you for your generosity!'}`;

    return sendSMS({ to: phone, body });
}

module.exports = {
    sendSMS,
    sendOTPSMS,
    sendDonationPickupSMS,
    sendPickupAssignedSMS,
    sendDonationDeliveredSMS
};