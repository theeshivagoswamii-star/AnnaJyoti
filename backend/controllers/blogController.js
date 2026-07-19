const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError, ValidationError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery, generateSlug } = require('../utils/helpers');
const { cacheGet, cacheSet, cacheDel } = require('../config/redis');

const createPost = asyncHandler(async (req, res) => {
    const { title, content, excerpt, category, tags, cover_image } = req.body;

    if (!['admin', 'super_admin', 'moderator'].includes(req.user.role)) {
        throw new ForbiddenError('Only admins and moderators can create blog posts');
    }

    const slug = generateSlug(title);

    const [existingPosts] = await pool.query(
        'SELECT id FROM blog_posts WHERE slug = ?',
        [slug]
    );

    let finalSlug = slug;
    if (existingPosts.length > 0) {
        finalSlug = `${slug}-${Date.now()}`;
    }

    const parsedTags = typeof tags === 'string' ? JSON.parse(tags) : (tags || []);

    const [result] = await pool.query(
        `INSERT INTO blog_posts (author_id, title, slug, content, excerpt, category, tags, cover_image, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published')`,
        [req.user.id, title, finalSlug, content, excerpt || null, category || null, JSON.stringify(parsedTags), cover_image || null]
    );

    const [posts] = await pool.query(
        `SELECT bp.*, u.name as author_name
         FROM blog_posts bp
         JOIN users u ON bp.author_id = u.id
         WHERE bp.id = ?`,
        [result.insertId]
    );

    res.status(201).json({
        success: true,
        message: 'Blog post created successfully',
        post: posts[0]
    });
});

const getPosts = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { category, search, status = 'published' } = req.query;

    const cacheKey = `blog:list:${page}:${limit}:${category}:${search}:${status}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    let whereConditions = ['bp.status = ?'];
    let queryParams = [status];

    if (category) {
        whereConditions.push('bp.category = ?');
        queryParams.push(category);
    }

    if (search) {
        const searchFields = ['bp.title', 'bp.content', 'bp.excerpt'];
        const searchQuery = buildSearchQuery(search, searchFields);
        if (searchQuery) {
            whereConditions.push(`(${searchQuery})`);
        }
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM blog_posts bp ${whereClause}`,
        queryParams
    );

    const [posts] = await pool.query(
        `SELECT bp.id, bp.title, bp.slug, bp.excerpt, bp.category, bp.tags,
         bp.cover_image, bp.views, bp.likes_count, bp.comments_count, bp.created_at,
         u.name as author_name, u.avatar as author_avatar
         FROM blog_posts bp
         JOIN users u ON bp.author_id = u.id
         ${whereClause}
         ORDER BY bp.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    const response = {
        success: true,
        posts,
        pagination: paginationMeta(countResult[0].total, page, limit)
    };

    await cacheSet(cacheKey, response, 300);

    res.json(response);
});

const getPostBySlug = asyncHandler(async (req, res) => {
    const { slug } = req.params;

    const cacheKey = `blog:post:${slug}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        await pool.query('UPDATE blog_posts SET views = views + 1 WHERE slug = ?', [slug]);
        return res.json(cached);
    }

    const [posts] = await pool.query(
        `SELECT bp.*, u.name as author_name, u.avatar as author_avatar
         FROM blog_posts bp
         JOIN users u ON bp.author_id = u.id
         WHERE bp.slug = ?`,
        [slug]
    );

    if (posts.length === 0) {
        throw new NotFoundError('Blog post not found');
    }

    const post = posts[0];

    post.tags = typeof post.tags === 'string' ? JSON.parse(post.tags) : (post.tags || []);

    const [comments] = await pool.query(
        `SELECT bc.id, bc.content, bc.created_at, u.name, u.avatar
         FROM blog_comments bc
         JOIN users u ON bc.user_id = u.id
         WHERE bc.post_id = ?
         ORDER BY bc.created_at ASC`,
        [post.id]
    );

    await pool.query('UPDATE blog_posts SET views = views + 1 WHERE id = ?', [post.id]);

    const response = {
        success: true,
        post,
        comments
    };

    await cacheSet(cacheKey, response, 600);

    res.json(response);
});

const updatePost = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { title, content, excerpt, category, tags, cover_image, status } = req.body;

    const [posts] = await pool.query('SELECT * FROM blog_posts WHERE id = ?', [id]);

    if (posts.length === 0) {
        throw new NotFoundError('Blog post not found');
    }

    const post = posts[0];

    if (post.author_id !== req.user.id && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('You can only edit your own posts');
    }

    const updates = [];
    const values = [];

    if (title !== undefined) { updates.push('title = ?'); values.push(title); }
    if (content !== undefined) { updates.push('content = ?'); values.push(content); }
    if (excerpt !== undefined) { updates.push('excerpt = ?'); values.push(excerpt); }
    if (category !== undefined) { updates.push('category = ?'); values.push(category); }
    if (tags !== undefined) { 
        updates.push('tags = ?'); 
        values.push(typeof tags === 'string' ? tags : JSON.stringify(tags)); 
    }
    if (cover_image !== undefined) { updates.push('cover_image = ?'); values.push(cover_image); }
    if (status !== undefined) { updates.push('status = ?'); values.push(status); }

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(id);
    await pool.query(`UPDATE blog_posts SET ${updates.join(', ')} WHERE id = ?`, values);

    await cacheDel(`blog:post:${post.slug}`);

    res.json({
        success: true,
        message: 'Blog post updated successfully'
    });
});

const deletePost = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [posts] = await pool.query('SELECT * FROM blog_posts WHERE id = ?', [id]);

    if (posts.length === 0) {
        throw new NotFoundError('Blog post not found');
    }

    const post = posts[0];

    if (post.author_id !== req.user.id && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('You can only delete your own posts');
    }

    await pool.query('DELETE FROM blog_comments WHERE post_id = ?', [id]);
    await pool.query('DELETE FROM blog_likes WHERE post_id = ?', [id]);
    await pool.query('DELETE FROM blog_posts WHERE id = ?', [id]);

    await cacheDel(`blog:post:${post.slug}`);

    res.json({
        success: true,
        message: 'Blog post deleted successfully'
    });
});

const likePost = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [posts] = await pool.query('SELECT id FROM blog_posts WHERE id = ?', [id]);

    if (posts.length === 0) {
        throw new NotFoundError('Blog post not found');
    }

    const [existingLikes] = await pool.query(
        'SELECT id FROM blog_likes WHERE post_id = ? AND user_id = ?',
        [id, req.user.id]
    );

    if (existingLikes.length > 0) {
        await pool.query(
            'DELETE FROM blog_likes WHERE post_id = ? AND user_id = ?',
            [id, req.user.id]
        );
        await pool.query(
            'UPDATE blog_posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = ?',
            [id]
        );

        return res.json({
            success: true,
            message: 'Like removed',
            liked: false
        });
    }

    await pool.query(
        'INSERT INTO blog_likes (post_id, user_id) VALUES (?, ?)',
        [id, req.user.id]
    );
    await pool.query(
        'UPDATE blog_posts SET likes_count = likes_count + 1 WHERE id = ?',
        [id]
    );

    res.json({
        success: true,
        message: 'Post liked',
        liked: true
    });
});

const addComment = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { content } = req.body;

    if (!content || !content.trim()) {
        throw new ValidationError('Comment content is required');
    }

    const [posts] = await pool.query('SELECT id FROM blog_posts WHERE id = ?', [id]);

    if (posts.length === 0) {
        throw new NotFoundError('Blog post not found');
    }

    await pool.query(
        'INSERT INTO blog_comments (post_id, user_id, content) VALUES (?, ?, ?)',
        [id, req.user.id, content.trim()]
    );

    await pool.query(
        'UPDATE blog_posts SET comments_count = comments_count + 1 WHERE id = ?',
        [id]
    );

    const [post] = await pool.query('SELECT slug FROM blog_posts WHERE id = ?', [id]);
    if (post.length > 0) {
        await cacheDel(`blog:post:${post[0].slug}`);
    }

    res.status(201).json({
        success: true,
        message: 'Comment added successfully'
    });
});

module.exports = {
    createPost,
    getPosts,
    getPostBySlug,
    updatePost,
    deletePost,
    likePost,
    addComment
};