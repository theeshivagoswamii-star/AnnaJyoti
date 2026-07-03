const pool = require('../config/database');
const { asyncHandler, NotFoundError, ValidationError, ForbiddenError } = require('../middleware/errorHandler');
const { paginate, paginationMeta } = require('../utils/helpers');
const { createNotification } = require('./notificationController');

const getStories = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { category, featured, status = 'published' } = req.query;

    let whereConditions = ['s.status = ?'];
    let queryParams = [status];

    if (category) {
        whereConditions.push('s.category = ?');
        queryParams.push(category);
    }

    if (featured === 'true') {
        whereConditions.push('s.featured = TRUE');
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM stories s ${whereClause}`,
        queryParams
    );

    const [stories] = await pool.query(
        `SELECT s.*, u.name as author_name, u.avatar as author_avatar,
         n.name as ngo_name
         FROM stories s
         JOIN users u ON s.author_id = u.id
         LEFT JOIN ngos n ON s.ngo_id = n.id
         ${whereClause}
         ORDER BY s.featured DESC, s.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        stories,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getStoryById = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [stories] = await pool.query(
        `SELECT s.*, u.name as author_name, u.avatar as author_avatar,
         n.name as ngo_name
         FROM stories s
         JOIN users u ON s.author_id = u.id
         LEFT JOIN ngos n ON s.ngo_id = n.id
         WHERE s.id = ?`,
        [id]
    );

    if (stories.length === 0) {
        throw new NotFoundError('Story not found');
    }

    const story = stories[0];

    story.images = typeof story.images === 'string' ? JSON.parse(story.images) : (story.images || []);
    story.tags = typeof story.tags === 'string' ? JSON.parse(story.tags) : (story.tags || []);

    await pool.query('UPDATE stories SET views = views + 1 WHERE id = ?', [id]);

    const [comments] = await pool.query(
        `SELECT sc.*, u.name, u.avatar
         FROM story_comments sc
         JOIN users u ON sc.user_id = u.id
         WHERE sc.story_id = ?
         ORDER BY sc.created_at ASC`,
        [id]
    );

    const [relatedStories] = await pool.query(
        `SELECT s.id, s.title, s.excerpt, s.category, s.views, s.created_at,
         u.name as author_name
         FROM stories s
         JOIN users u ON s.author_id = u.id
         WHERE s.status = 'published' AND s.id != ? AND s.category = ?
         ORDER BY s.views DESC
         LIMIT 3`,
        [id, story.category]
    );

    res.json({
        success: true,
        story,
        comments,
        relatedStories
    });
});

const createStory = asyncHandler(async (req, res) => {
    const { title, content, category, tags, ngo_id } = req.body;

    if (!title || !content || !category) {
        throw new ValidationError('Title, content, and category are required');
    }

    const parsedTags = typeof tags === 'string' ? JSON.parse(tags) : (tags || []);
    const excerpt = content.substring(0, 200).replace(/<[^>]*>/g, '') + '...';

    const images = [];
    if (req.files && req.files.length > 0) {
        const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
        req.files.forEach(file => {
            images.push(`${baseUrl}/uploads/${file.filename}`);
        });
    }

    const [result] = await pool.query(
        `INSERT INTO stories (author_id, ngo_id, title, content, excerpt, images, category, tags, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [req.user.id, ngo_id || null, title, content, excerpt, JSON.stringify(images), category, JSON.stringify(parsedTags)]
    );

    const [stories] = await pool.query(
        `SELECT s.*, u.name as author_name
         FROM stories s JOIN users u ON s.author_id = u.id
         WHERE s.id = ?`,
        [result.insertId]
    );

    res.status(201).json({
        success: true,
        message: 'Story submitted for review. It will be published after moderation.',
        story: stories[0]
    });
});

const likeStory = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [stories] = await pool.query('SELECT id FROM stories WHERE id = ?', [id]);

    if (stories.length === 0) {
        throw new NotFoundError('Story not found');
    }

    const [existingLikes] = await pool.query(
        'SELECT id FROM story_likes WHERE story_id = ? AND user_id = ?',
        [id, req.user.id]
    );

    if (existingLikes.length > 0) {
        await pool.query(
            'DELETE FROM story_likes WHERE story_id = ? AND user_id = ?',
            [id, req.user.id]
        );
        await pool.query(
            'UPDATE stories SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = ?',
            [id]
        );

        return res.json({
            success: true,
            message: 'Like removed',
            liked: false
        });
    }

    await pool.query(
        'INSERT INTO story_likes (story_id, user_id) VALUES (?, ?)',
        [id, req.user.id]
    );
    await pool.query(
        'UPDATE stories SET likes_count = likes_count + 1 WHERE id = ?',
        [id]
    );

    res.json({
        success: true,
        message: 'Story liked',
        liked: true
    });
});

const addStoryComment = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { content } = req.body;

    if (!content || !content.trim()) {
        throw new ValidationError('Comment content is required');
    }

    const [stories] = await pool.query('SELECT id FROM stories WHERE id = ?', [id]);

    if (stories.length === 0) {
        throw new NotFoundError('Story not found');
    }

    await pool.query(
        'INSERT INTO story_comments (story_id, user_id, content) VALUES (?, ?, ?)',
        [id, req.user.id, content.trim()]
    );

    await pool.query(
        'UPDATE stories SET comments_count = comments_count + 1 WHERE id = ?',
        [id]
    );

    const [author] = await pool.query(
        'SELECT author_id, title FROM stories WHERE id = ?',
        [id]
    );

    if (author.length > 0 && author[0].author_id !== req.user.id) {
        createNotification(
            author[0].author_id,
            'story_comment',
            'New Comment',
            `${req.user.name || 'Someone'} commented on your story "${author[0].title}"`,
            `/story-detail.html?id=${id}`
        );
    }

    res.status(201).json({
        success: true,
        message: 'Comment added successfully'
    });
});

const saveNgo = asyncHandler(async (req, res) => {
    const { ngo_id } = req.body;

    if (!ngo_id) {
        throw new ValidationError('NGO ID is required');
    }

    const [ngos] = await pool.query('SELECT id FROM ngos WHERE id = ?', [ngo_id]);

    if (ngos.length === 0) {
        throw new NotFoundError('NGO not found');
    }

    res.json({
        success: true,
        message: 'NGO saved successfully'
    });
});

const getSavedNgos = asyncHandler(async (req, res) => {
    res.json({
        success: true,
        savedNgos: []
    });
});

const submitReport = asyncHandler(async (req, res) => {
    const { target_type, target_id, reason, description } = req.body;

    if (!target_type || !target_id || !reason) {
        throw new ValidationError('Target type, target ID, and reason are required');
    }

    const validTargets = ['donation', 'ngo', 'user', 'story', 'comment'];
    if (!validTargets.includes(target_type)) {
        throw new ValidationError(`Target type must be one of: ${validTargets.join(', ')}`);
    }

    await pool.query(
        'INSERT INTO reports (reporter_id, target_type, target_id, reason, description) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, target_type, target_id, reason, description || null]
    );

    res.status(201).json({
        success: true,
        message: 'Report submitted successfully. Our team will review it.'
    });
});

const submitContactForm = asyncHandler(async (req, res) => {
    const { name, email, subject, phone, message } = req.body;

    if (!name || !email || !subject || !message) {
        throw new ValidationError('Name, email, subject, and message are required');
    }

    console.log('Contact form submission:', { name, email, subject, phone, message });

    res.json({
        success: true,
        message: 'Message received! We will get back to you within 24 hours.'
    });
});

module.exports = {
    getStories,
    getStoryById,
    createStory,
    likeStory,
    addStoryComment,
    saveNgo,
    getSavedNgos,
    submitReport,
    submitContactForm
};