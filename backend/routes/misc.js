const express = require('express');
const router = express.Router();
const { authenticate, optionalAuth } = require('../middleware/auth');
const { uploadMultiple } = require('../middleware/upload');
const { handleMulterError } = require('../middleware/upload');
const miscController = require('../controllers/miscController');

router.get('/stories', miscController.getStories);

router.post('/stories', authenticate, uploadMultiple, handleMulterError, miscController.createStory);

router.get('/stories/:id', miscController.getStoryById);

router.post('/stories/:id/like', authenticate, miscController.likeStory);

router.post('/stories/:id/comments', authenticate, miscController.addStoryComment);

router.post('/saved-ngos', authenticate, miscController.saveNgo);

router.get('/saved-ngos', authenticate, miscController.getSavedNgos);

router.post('/reports', authenticate, miscController.submitReport);

router.post('/contact', miscController.submitContactForm);

module.exports = router;