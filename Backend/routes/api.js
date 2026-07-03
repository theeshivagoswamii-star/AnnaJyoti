const express = require('express');
const router = express.Router();

const { authenticate, optionalAuth, authorize } = require('../middleware/auth');
const { validate, registerSchema, loginSchema, donationSchema, contactSchema, storySchema } = require('../middleware/validate');
const { uploadMultiple, uploadDocuments } = require('../middleware/upload');
const { handleMulterError } = require('../middleware/upload');

const authController = require('../controllers/authController');
const donationController = require('../controllers/donationController');
const ngoController = require('../controllers/ngoController');
const volunteerController = require('../controllers/volunteerController');
const paymentController = require('../controllers/paymentController');
const blogController = require('../controllers/blogController');
const adminController = require('../controllers/adminController');
const impactController = require('../controllers/impactController');
const searchController = require('../controllers/searchController');
const notificationController = require('../controllers/notificationController');
const miscController = require('../controllers/miscController');

// ============================================
// AUTH ROUTES
// ============================================
router.post('/auth/register', validate(registerSchema), authController.register);
router.post('/auth/login', validate(loginSchema), authController.login);
router.post('/auth/logout', authController.logout);
router.post('/auth/refresh', authController.refreshToken);
router.post('/auth/otp/send', authController.sendOTP);
router.post('/auth/otp/verify', authController.verifyOTP);
router.post('/auth/forgot-password', authController.forgotPassword);
router.post('/auth/reset-password', authController.resetPassword);
router.get('/auth/me', authenticate, authController.getProfile);
router.put('/auth/profile', authenticate, authController.updateProfile);
router.post('/auth/change-password', authenticate, authController.changePassword);

// ============================================
// DONATION ROUTES
// ============================================
router.get('/donations', optionalAuth, donationController.getDonations);
router.post('/donations', authenticate, uploadMultiple, handleMulterError, donationController.createDonation);
router.get('/donations/me', authenticate, donationController.getMyDonations);
router.get('/donations/:id', optionalAuth, donationController.getDonationById);
router.put('/donations/:id', authenticate, donationController.updateDonation);
router.delete('/donations/:id', authenticate, donationController.cancelDonation);
router.post('/donations/:id/claim', authenticate, authorize('ngo'), donationController.claimDonation);
router.post('/donations/:id/deliver', authenticate, donationController.markDelivered);
router.post('/donations/:id/report', authenticate, donationController.reportDonation);

// ============================================
// NGO ROUTES
// ============================================
router.get('/ngos', ngoController.getNGOs);
router.get('/ngos/cities', ngoController.getNgoCities);
router.post('/ngos/register', authenticate, authorize('ngo'), uploadDocuments, handleMulterError, ngoController.registerNGO);
router.get('/ngos/dashboard', authenticate, authorize('ngo'), ngoController.getNgoDashboard);
router.get('/ngos/:id', ngoController.getNgoById);
router.put('/ngos/:id', authenticate, ngoController.updateNgo);

// ============================================
// VOLUNTEER ROUTES
// ============================================
router.post('/volunteers/register', authenticate, authorize('volunteer', 'donor'), volunteerController.registerVolunteer);
router.get('/volunteers/me', authenticate, volunteerController.getMyProfile);
router.get('/volunteers/pickups', authenticate, volunteerController.getPickups);
router.post('/volunteers/pickups/:id/accept', authenticate, authorize('volunteer'), volunteerController.acceptPickup);
router.patch('/volunteers/pickups/:id/status', authenticate, authorize('volunteer'), volunteerController.updatePickupStatus);
router.patch('/volunteers/location', authenticate, authorize('volunteer'), volunteerController.updateLocation);
router.get('/volunteers/leaderboard', volunteerController.getLeaderboard);
router.get('/volunteers/stats', authenticate, volunteerController.getVolunteerStats);
router.get('/volunteers/admin/all', authenticate, authorize('admin', 'super_admin'), volunteerController.adminGetAllVolunteers);
router.patch('/volunteers/admin/:id/verify', authenticate, authorize('admin', 'super_admin'), volunteerController.adminVerifyVolunteer);

// ============================================
// PAYMENT ROUTES
// ============================================
router.post('/payments/razorpay/order', authenticate, paymentController.createRazorpayOrder);
router.post('/payments/razorpay/verify', authenticate, paymentController.verifyRazorpayPayment);
router.post('/payments/razorpay/webhook', paymentController.razorpayWebhook);
router.post('/payments/cashfree/order', authenticate, paymentController.createCashfreeOrder);
router.get('/payments/history', authenticate, paymentController.getPaymentHistory);

// ============================================
// BLOG ROUTES
// ============================================
router.get('/blog', blogController.getPosts);
router.post('/blog', authenticate, authorize('admin', 'super_admin', 'moderator'), blogController.createPost);
router.get('/blog/:slug', blogController.getPostBySlug);
router.put('/blog/:id', authenticate, blogController.updatePost);
router.delete('/blog/:id', authenticate, blogController.deletePost);
router.post('/blog/:id/like', authenticate, blogController.likePost);
router.post('/blog/:id/comment', authenticate, blogController.addComment);

// ============================================
// STORIES & MISC ROUTES
// ============================================
router.get('/stories', miscController.getStories);
router.post('/stories', authenticate, uploadMultiple, handleMulterError, miscController.createStory);
router.get('/stories/:id', miscController.getStoryById);
router.post('/stories/:id/like', authenticate, miscController.likeStory);
router.post('/stories/:id/comments', authenticate, miscController.addStoryComment);

router.post('/saved-ngos', authenticate, miscController.saveNgo);
router.get('/saved-ngos', authenticate, miscController.getSavedNgos);
router.post('/reports', authenticate, miscController.submitReport);
router.post('/contact', miscController.submitContactForm);

// ============================================
// NOTIFICATION ROUTES
// ============================================
router.get('/notifications', authenticate, notificationController.getNotifications);
router.get('/notifications/unread-count', authenticate, notificationController.getUnreadCount);
router.patch('/notifications/:id/read', authenticate, notificationController.markAsRead);
router.patch('/notifications/read-all', authenticate, notificationController.markAllAsRead);
router.delete('/notifications/:id', authenticate, notificationController.deleteNotification);
router.post('/notifications/broadcast', authenticate, authorize('admin', 'super_admin'), notificationController.broadcastNotification);

// ============================================
// IMPACT ROUTES
// ============================================
router.get('/impact/overview', impactController.getOverviewStats);
router.get('/impact/cities', impactController.getCityRankings);
router.get('/impact/donor-stats', authenticate, impactController.getDonorImpact);
router.get('/impact/donor/:donorId', impactController.getDonorImpact);
router.get('/impact/ngo/:ngoId', impactController.getNgoImpact);
router.get('/impact/environmental', impactController.getEnvironmentalImpact);

// ============================================
// SEARCH ROUTES
// ============================================
router.get('/search', searchController.searchAll);
router.get('/search/autocomplete', searchController.getAutocompleteSuggestions);

// ============================================
// LEADERBOARD
// ============================================
router.get('/leaderboard', impactController.getLeaderboard);

// ============================================
// ADMIN ROUTES
// ============================================
router.get('/admin/dashboard', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.getDashboard);
router.get('/admin/users', authenticate, authorize('admin', 'super_admin'), adminController.getUsers);
router.patch('/admin/users/:id/status', authenticate, authorize('admin', 'super_admin'), adminController.updateUserStatus);
router.get('/admin/ngos/pending', authenticate, authorize('admin', 'super_admin'), adminController.getNgoVerificationQueue);
router.patch('/admin/ngos/:id/verify', authenticate, authorize('admin', 'super_admin'), adminController.verifyNgo);
router.get('/admin/reports', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.getReports);
router.patch('/admin/reports/:id/resolve', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.resolveReport);
router.get('/admin/audit-logs', authenticate, authorize('admin', 'super_admin'), adminController.getAuditLogs);
router.get('/admin/health', authenticate, authorize('admin', 'super_admin'), adminController.getSystemHealth);

// ============================================
// HEALTH CHECK
// ============================================
router.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'AnnaJyoti API is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV || 'development'
    });
});

module.exports = router;