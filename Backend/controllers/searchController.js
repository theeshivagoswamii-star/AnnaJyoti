const pool = require('../config/database');
const { asyncHandler } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery } = require('../utils/helpers');
const { cacheGet, cacheSet } = require('../config/redis');

const searchAll = asyncHandler(async (req, res) => {
    const { q, type = 'all' } = req.query;
    const { page, limit, offset } = paginate(req.query);

    if (!q || q.trim().length < 2) {
        return res.json({
            success: true,
            results: { donations: [], ngos: [], stories: [], blog: [] },
            query: q
        });
    }

    const searchTerm = q.trim();
    const cacheKey = `search:${searchTerm}:${type}:${page}:${limit}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    const results = {};

    if (type === 'all' || type === 'donations') {
        const [donations] = await pool.query(
            `SELECT d.id, d.title, d.category, d.status, d.city, d.created_at,
             u.name as donor_name
             FROM donations d
             JOIN users u ON d.donor_id = u.id
             WHERE (d.title LIKE ? OR d.description LIKE ? OR d.city LIKE ?)
             AND d.status != 'cancelled'
             ORDER BY d.created_at DESC
             LIMIT ?`,
            [`%${searchTerm}%`, `%${searchTerm}%`, `%${searchTerm}%`, 10]
        );
        results.donations = donations;
    }

    if (type === 'all' || type === 'ngos') {
        const [ngos] = await pool.query(
            `SELECT id, name, slug, city, state, focus_areas, rating, donations_received
             FROM ngos
             WHERE status = 'verified'
             AND (name LIKE ? OR description LIKE ? OR city LIKE ?)
             ORDER BY rating DESC
             LIMIT ?`,
            [`%${searchTerm}%`, `%${searchTerm}%`, `%${searchTerm}%`, 10]
        );
        results.ngos = ngos;
    }

    if (type === 'all' || type === 'stories') {
        const [stories] = await pool.query(
            `SELECT s.id, s.title, s.excerpt, s.category, s.views, s.likes_count, s.created_at,
             u.name as author_name
             FROM stories s
             JOIN users u ON s.author_id = u.id
             WHERE s.status = 'published'
             AND (s.title LIKE ? OR s.content LIKE ? OR s.excerpt LIKE ?)
             ORDER BY s.views DESC
             LIMIT ?`,
            [`%${searchTerm}%`, `%${searchTerm}%`, `%${searchTerm}%`, 10]
        );
        results.stories = stories;
    }

    if (type === 'all' || type === 'blog') {
        const [blog] = await pool.query(
            `SELECT id, title, slug, excerpt, category, views, likes_count, created_at
             FROM blog_posts
             WHERE status = 'published'
             AND (title LIKE ? OR content LIKE ? OR excerpt LIKE ?)
             ORDER BY views DESC
             LIMIT ?`,
            [`%${searchTerm}%`, `%${searchTerm}%`, `%${searchTerm}%`, 10]
        );
        results.blog = blog;
    }

    const totalResults = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);

    const response = {
        success: true,
        query: searchTerm,
        totalResults,
        results
    };

    await cacheSet(cacheKey, response, 120);

    res.json(response);
});

const getAutocompleteSuggestions = asyncHandler(async (req, res) => {
    const { q } = req.query;

    if (!q || q.trim().length < 2) {
        return res.json({
            success: true,
            suggestions: []
        });
    }

    const searchTerm = q.trim();
    const cacheKey = `autocomplete:${searchTerm}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    const suggestions = [];

    const [cities] = await pool.query(
        `SELECT DISTINCT city FROM donations WHERE city LIKE ? LIMIT 5`,
        [`%${searchTerm}%`]
    );

    cities.forEach(c => {
        suggestions.push({ type: 'city', text: c.city, icon: 'fa-location-dot' });
    });

    const [ngos] = await pool.query(
        `SELECT name, city FROM ngos WHERE status = 'verified' AND name LIKE ? LIMIT 5`,
        [`%${searchTerm}%`]
    );

    ngos.forEach(n => {
        suggestions.push({ type: 'ngo', text: n.name, subtext: n.city, icon: 'fa-building-columns' });
    });

    const [categories] = await pool.query(
        `SELECT DISTINCT category FROM donations WHERE category LIKE ? LIMIT 5`,
        [`%${searchTerm}%`]
    );

    const categoryLabels = {
        'food_home': 'Home Cooked Food',
        'food_restaurant': 'Restaurant Food',
        'food_event': 'Event Food',
        'food_wedding': 'Wedding Food',
        'clothes': 'Clothes',
        'books': 'Books',
        'furniture': 'Furniture',
        'electronics': 'Electronics',
        'hostel_items': 'Hostel Items',
        'other': 'Other Items'
    };

    categories.forEach(c => {
        suggestions.push({ 
            type: 'category', 
            text: categoryLabels[c.category] || c.category, 
            icon: 'fa-tag' 
        });
    });

    const response = {
        success: true,
        suggestions: suggestions.slice(0, 10)
    };

    await cacheSet(cacheKey, response, 300);

    res.json(response);
});

module.exports = {
    searchAll,
    getAutocompleteSuggestions
};