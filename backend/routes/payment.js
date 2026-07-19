const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const paymentController = require('../controllers/paymentController');

router.post('/razorpay/order', authenticate, paymentController.createRazorpayOrder);

router.post('/razorpay/verify', authenticate, paymentController.verifyRazorpayPayment);

router.post('/razorpay/webhook', express.raw({ type: 'application/json' }), paymentController.razorpayWebhook);

router.post('/cashfree/order', authenticate, paymentController.createCashfreeOrder);

router.get('/history', authenticate, paymentController.getPaymentHistory);

module.exports = router;