const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const volunteerController = require('../controllers/volunteerController');

router.post('/register', authenticate, authorize('volunteer', 'donor'), volunteerController.registerVolunteer);

router.get('/me', authenticate, volunteerController.getMyProfile);

router.get('/pickups', authenticate, volunteerController.getPickups);

router.post('/pickups/:id/accept', authenticate, authorize('volunteer'), volunteerController.acceptPickup);

router.patch('/pickups/:id/status', authenticate, authorize('volunteer'), volunteerController.updatePickupStatus);

router.patch('/location', authenticate, authorize('volunteer'), volunteerController.updateLocation);

router.get('/leaderboard', volunteerController.getLeaderboard);

router.get('/stats', authenticate, volunteerController.getVolunteerStats);

router.get('/admin/all', authenticate, authorize('admin', 'super_admin'), volunteerController.adminGetAllVolunteers);

router.patch('/admin/:id/verify', authenticate, authorize('admin', 'super_admin'), volunteerController.adminVerifyVolunteer);

module.exports = router;