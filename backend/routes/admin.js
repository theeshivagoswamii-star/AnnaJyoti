const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const adminController = require('../controllers/adminController');

router.get('/dashboard', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.getDashboard);

router.get('/users', authenticate, authorize('admin', 'super_admin'), adminController.getUsers);

router.patch('/users/:id/status', authenticate, authorize('admin', 'super_admin'), adminController.updateUserStatus);

router.get('/ngos/pending', authenticate, authorize('admin', 'super_admin'), adminController.getNgoVerificationQueue);

router.patch('/ngos/:id/verify', authenticate, authorize('admin', 'super_admin'), adminController.verifyNgo);

router.get('/reports', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.getReports);

router.patch('/reports/:id/resolve', authenticate, authorize('admin', 'super_admin', 'moderator'), adminController.resolveReport);

router.get('/audit-logs', authenticate, authorize('admin', 'super_admin'), adminController.getAuditLogs);

router.get('/health', authenticate, authorize('admin', 'super_admin'), adminController.getSystemHealth);

module.exports = router;