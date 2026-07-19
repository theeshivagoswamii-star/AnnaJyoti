const pool = require('../config/database');
const { asyncHandler, NotFoundError, ValidationError } = require('../middleware/errorHandler');
const { createRazorpayOrder, verifyRazorpaySignature, verifyRazorpayWebhook, createCashfreeOrder, calculatePlatformFee } = require('../utils/paymentService');
const { sendToUser } = require('../config/socket');

const createRazorpayOrderHandler = asyncHandler(async (req, res) => {
    const { amount, ngo_id, donation_id, notes } = req.body;

    if (!amount || amount <= 0) {
        throw new ValidationError('Valid amount is required');
    }

    if (!ngo_id) {
        throw new ValidationError('NGO ID is required');
    }

    const [ngos] = await pool.query('SELECT id, name FROM ngos WHERE id = ? AND status = ?', [ngo_id, 'verified']);

    if (ngos.length === 0) {
        throw new NotFoundError('Verified NGO not found');
    }

    const receipt = `rec_${Date.now()}_${req.user.id}`;

    const orderResult = await createRazorpayOrder(amount, receipt, {
        donor_id: req.user.id.toString(),
        ngo_id: ngo_id.toString(),
        donation_id: donation_id ? donation_id.toString() : '',
        ...notes
    });

    await pool.query(
        `INSERT INTO payments (donor_id, ngo_id, gateway, gateway_order_id, amount, currency, status)
         VALUES (?, ?, 'razorpay', ?, ?, 'INR', 'pending')`,
        [req.user.id, ngo_id, orderResult.order.id, amount]
    );

    res.json({
        success: true,
        order: {
            id: orderResult.order.id,
            amount: orderResult.order.amount,
            currency: orderResult.order.currency,
            receipt: orderResult.order.receipt
        },
        key: process.env.RAZORPAY_KEY_ID
    });
});

const verifyRazorpayPayment = asyncHandler(async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        throw new ValidationError('Missing payment verification details');
    }

    const isValid = verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);

    if (!isValid) {
        await pool.query(
            'UPDATE payments SET status = ?, message = ? WHERE gateway_order_id = ?',
            ['failed', 'Invalid signature', razorpay_order_id]
        );

        return res.status(400).json({
            success: false,
            message: 'Payment verification failed: Invalid signature'
        });
    }

    await pool.query(
        `UPDATE payments 
         SET gateway_payment_id = ?, status = ?, paid_at = NOW(), message = ?
         WHERE gateway_order_id = ?`,
        [razorpay_payment_id, 'completed', 'Payment successful', razorpay_order_id]
    );

    const [payments] = await pool.query(
        'SELECT * FROM payments WHERE gateway_order_id = ?',
        [razorpay_order_id]
    );

    if (payments.length > 0) {
        const payment = payments[0];

        if (payment.donor_id) {
            sendToUser(payment.donor_id, 'notification', {
                type: 'payment_success',
                title: 'Payment Successful',
                body: `Your donation of ₹${payment.amount} has been received. Thank you!`
            });
        }
    }

    res.json({
        success: true,
        message: 'Payment verified successfully'
    });
});

const razorpayWebhook = asyncHandler(async (req, res) => {
    const webhookSignature = req.headers['x-razorpay-signature'];

    if (!webhookSignature) {
        return res.status(400).json({ success: false, message: 'Missing webhook signature' });
    }

    const isValid = verifyRazorpayWebhook(req.rawBody || JSON.stringify(req.body), webhookSignature);

    if (!isValid) {
        return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
    }

    const event = req.body;

    if (event.event === 'payment.captured') {
        const payment = event.payload.payment.entity;
        const orderId = payment.order_id;

        await pool.query(
            `UPDATE payments 
             SET gateway_payment_id = ?, status = ?, paid_at = NOW()
             WHERE gateway_order_id = ?`,
            [payment.id, 'completed', orderId]
        );
    }

    if (event.event === 'payment.failed') {
        const payment = event.payload.payment.entity;
        const orderId = payment.order_id;

        await pool.query(
            `UPDATE payments 
             SET gateway_payment_id = ?, status = ?, message = ?
             WHERE gateway_order_id = ?`,
            [payment.id, 'failed', payment.error_description || 'Payment failed', orderId]
        );
    }

    res.json({ success: true, message: 'Webhook processed' });
});

const createCashfreeOrderHandler = asyncHandler(async (req, res) => {
    const { amount, ngo_id, donation_id } = req.body;

    if (!amount || amount <= 0) {
        throw new ValidationError('Valid amount is required');
    }

    if (!ngo_id) {
        throw new ValidationError('NGO ID is required');
    }

    const [ngos] = await pool.query('SELECT id, name FROM ngos WHERE id = ? AND status = ?', [ngo_id, 'verified']);

    if (ngos.length === 0) {
        throw new NotFoundError('Verified NGO not found');
    }

    const orderId = `order_${Date.now()}_${req.user.id}`;

    const [user] = await pool.query('SELECT name, email, phone FROM users WHERE id = ?', [req.user.id]);

    const customerDetails = {
        customer_id: `cust_${req.user.id}`,
        customer_name: user[0]?.name || 'Donor',
        customer_email: user[0]?.email || 'donor@example.com',
        customer_phone: user[0]?.phone || '9999999999'
    };

    const orderResult = await createCashfreeOrder(orderId, amount, customerDetails);

    await pool.query(
        `INSERT INTO payments (donor_id, ngo_id, gateway, gateway_order_id, amount, currency, status)
         VALUES (?, ?, 'cashfree', ?, ?, 'INR', 'pending')`,
        [req.user.id, ngo_id, orderId, amount]
    );

    res.json({
        success: true,
        order: orderResult.order,
        paymentSessionId: orderResult.order.payment_session_id
    });
});

const getPaymentHistory = asyncHandler(async (req, res) => {
    const [payments] = await pool.query(
        `SELECT p.*, n.name as ngo_name
         FROM payments p
         LEFT JOIN ngos n ON p.ngo_id = n.id
         WHERE p.donor_id = ?
         ORDER BY p.created_at DESC`,
        [req.user.id]
    );

    res.json({
        success: true,
        payments
    });
});

module.exports = {
    createRazorpayOrder: createRazorpayOrderHandler,
    verifyRazorpayPayment,
    razorpayWebhook,
    createCashfreeOrder: createCashfreeOrderHandler,
    getPaymentHistory
};