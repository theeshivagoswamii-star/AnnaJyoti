require('dotenv').config();

let razorpayInstance = null;
let cashfreeInstance = null;

function getRazorpayInstance() {
    if (razorpayInstance) return razorpayInstance;

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret || keyId === 'your_razorpay_key_id') {
        console.warn('Razorpay not configured. Payment features disabled.');
        return null;
    }

    try {
        const Razorpay = require('razorpay');
        razorpayInstance = new Razorpay({
            key_id: keyId,
            key_secret: keySecret
        });
        console.log('Razorpay service ready');
        return razorpayInstance;
    } catch (error) {
        console.warn('Razorpay package not installed. Payment features disabled.');
        return null;
    }
}

function getCashfreeConfig() {
    const appId = process.env.CASHFREE_APP_ID;
    const secretKey = process.env.CASHFREE_SECRET_KEY;

    if (!appId || !secretKey || appId === 'your_cashfree_app_id') {
        console.warn('Cashfree not configured.');
        return null;
    }

    return {
        appId,
        secretKey,
        env: process.env.CASHFREE_ENV || 'sandbox'
    };
}

async function createRazorpayOrder(amount, receipt, notes = {}) {
    const razorpay = getRazorpayInstance();

    if (!razorpay) {
        throw new Error('Razorpay is not configured');
    }

    try {
        const options = {
            amount: Math.round(amount * 100),
            currency: 'INR',
            receipt: receipt,
            notes: notes
        };

        const order = await razorpay.orders.create(options);
        
        return {
            success: true,
            order: {
                id: order.id,
                amount: order.amount,
                currency: order.currency,
                receipt: order.receipt,
                status: order.status
            }
        };
    } catch (error) {
        console.error('Razorpay order creation failed:', error.message);
        throw new Error('Failed to create payment order: ' + error.message);
    }
}

function verifyRazorpaySignature(orderId, paymentId, signature) {
    const crypto = require('crypto');
    const secret = process.env.RAZORPAY_KEY_SECRET;

    if (!secret) {
        throw new Error('Razorpay secret not configured');
    }

    const generatedSignature = crypto
        .createHmac('sha256', secret)
        .update(orderId + '|' + paymentId)
        .digest('hex');

    return generatedSignature === signature;
}

function verifyRazorpayWebhook(webhookBody, webhookSignature) {
    const crypto = require('crypto');
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret) {
        console.warn('Razorpay webhook secret not configured');
        return false;
    }

    const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(webhookBody)
        .digest('hex');

    return expectedSignature === webhookSignature;
}

async function createCashfreeOrder(orderId, amount, customerDetails) {
    const config = getCashfreeConfig();

    if (!config) {
        throw new Error('Cashfree is not configured');
    }

    const baseUrl = config.env === 'production'
        ? 'https://api.cashfree.com/pg/orders'
        : 'https://sandbox.cashfree.com/pg/orders';

    try {
        const response = await fetch(baseUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-version': '2022-09-01',
                'x-client-id': config.appId,
                'x-client-secret': config.secretKey
            },
            body: JSON.stringify({
                order_id: orderId,
                order_amount: amount,
                order_currency: 'INR',
                customer_details: customerDetails || {
                    customer_id: 'anonymous',
                    customer_name: 'Donor',
                    customer_email: 'donor@example.com',
                    customer_phone: '9999999999'
                },
                order_meta: {
                    return_url: `${process.env.FRONTEND_URL || 'http://localhost:3000'}/payment-status.html`
                }
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || 'Cashfree order creation failed');
        }

        return {
            success: true,
            order: {
                id: data.order_id,
                payment_session_id: data.payment_session_id,
                order_status: data.order_status,
                payment_link: data.payments?.url || null
            }
        };
    } catch (error) {
        console.error('Cashfree order creation failed:', error.message);
        throw new Error('Failed to create Cashfree order: ' + error.message);
    }
}

function calculatePlatformFee(amount) {
    const feePercent = parseFloat(process.env.PLATFORM_FEE_PERCENT || '0');
    if (feePercent <= 0) return 0;
    return Math.round(amount * feePercent) / 100;
}

module.exports = {
    createRazorpayOrder,
    verifyRazorpaySignature,
    verifyRazorpayWebhook,
    createCashfreeOrder,
    calculatePlatformFee,
    getRazorpayInstance,
    getCashfreeConfig
};