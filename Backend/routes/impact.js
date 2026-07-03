const express = require('express');
const router = express.Router();
const { authenticate, optionalAuth } = require('../middleware/auth');
const impactController = require('../controllers/impactController');

router.get('/overview', impactController.getOverviewStats);

router.get('/cities', impactController.getCityRankings);

router.get('/donor-stats', authenticate, impactController.getDonorImpact);

router.get('/donor/:donorId', impactController.getDonorImpact);

router.get('/ngo/:ngoId', impactController.getNgoImpact);

router.get('/environmental', impactController.getEnvironmentalImpact);

router.get('/leaderboard', impactController.getLeaderboard);

module.exports = router;