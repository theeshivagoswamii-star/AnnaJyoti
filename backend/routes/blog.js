const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const blogController = require('../controllers/blogController');

router.get('/', blogController.getPosts);

router.post('/', authenticate, authorize('admin', 'super_admin', 'moderator'), blogController.createPost);

router.get('/:slug', blogController.getPostBySlug);

router.put('/:id', authenticate, blogController.updatePost);

router.delete('/:id', authenticate, blogController.deletePost);

router.post('/:id/like', authenticate, blogController.likePost);

router.post('/:id/comment', authenticate, blogController.addComment);

module.exports = router;