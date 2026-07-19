const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError, ValidationError, ConflictError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery, generateSlug } = require('../utils/helpers');
const { cacheGet, cacheSet, cacheDel } = require('../config/redis');

const registerNGO = asyncHandler(async (req, res) => {
    const {
        name, registration_type, registration_number, description,
        phone, email, website, address, city, state, pincode,
        focus_areas, service_radius, year_established,
        bank_account, ifsc_code
    } = req.body;

    const slug = generateSlug(name);

    const [existingNgos] = await pool.query(
        'SELECT id FROM ngos WHERE slug = ? OR registration_number = ?',
        [slug, registration_number]
    );

    if (existingNgos.length > 0) {
        throw new ConflictError('An NGO with this name or registration number already exists');
    }

    const documents = [];
    if (req.files && req.files.length > 0) {
        const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
        req.files.forEach(file => {
            documents.push({
                name: file.originalname,
                url: `${baseUrl}/uploads/${file.filename}`,
                type: file.mimetype
            });
        });
    }

    let parsedFocusAreas = focus_areas;
    if (typeof focus_areas === 'string') {
        try {
            parsedFocusAreas = JSON.parse(focus_areas);
        } catch (e) {
            parsedFocusAreas = [focus_areas];
        }
    }

    const [result] = await pool.query(
        `INSERT INTO ngos 
        (coordinator_id, name, slug, registration_type, registration_number, 
         description, phone, website, address, city, state, pincode,
         focus_areas, service_radius, year_established, documents,
         bank_account, ifsc_code, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
            req.user.id, name, slug, registration_type, registration_number,
            description, phone || null, website || null,
            address || null, city, state || null, pincode || null,
            JSON.stringify(parsedFocusAreas || []),
            service_radius || 20, year_established || null,
            JSON.stringify(documents),
            bank_account || null, ifsc_code || null
        ]
    );

    const [ngos] = await pool.query('SELECT * FROM ngos WHERE id = ?', [result.insertId]);

    res.status(201).json({
        success: true,
        message: 'NGO registration submitted for verification. We will review within 2-3 business days.',
        ngo: ngos[0]
    });
});

const getNGOs = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { search, city, state, focus, status = 'verified', sort = 'rating' } = req.query;

    const cacheKey = `ngos:list:${page}:${limit}:${search}:${city}:${state}:${focus}:${status}:${sort}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    let whereConditions = ['n.status = ?'];
    let queryParams = [status];

    if (city) {
        whereConditions.push('n.city = ?');
        queryParams.push(city);
    }

    if (state) {
        whereConditions.push('n.state = ?');
        queryParams.push(state);
    }

    if (focus) {
        whereConditions.push('JSON_CONTAINS(n.focus_areas, ?)');
        queryParams.push(JSON.stringify(focus));
    }

    if (search) {
        const searchFields = ['n.name', 'n.description', 'n.city'];
        const searchQuery = buildSearchQuery(search, searchFields);
        if (searchQuery) {
            whereConditions.push(`(${searchQuery})`);
        }
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    let orderClause = 'ORDER BY n.rating DESC';
    if (sort === 'donations') orderClause = 'ORDER BY n.donations_received DESC';
    else if (sort === 'newest') orderClause = 'ORDER BY n.created_at DESC';
    else if (sort === 'name') orderClause = 'ORDER BY n.name ASC';

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM ngos n ${whereClause}`,
        queryParams
    );

    const [ngos] = await pool.query(
        `SELECT n.*, u.name as coordinator_name, u.email as coordinator_email
         FROM ngos n
         LEFT JOIN users u ON n.coordinator_id = u.id
         ${whereClause}
         ${orderClause}
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    const response = {
        success: true,
        ngos,
        pagination: paginationMeta(countResult[0].total, page, limit)
    };

    await cacheSet(cacheKey, response, 300);

    res.json(response);
});

const getNgoCities = asyncHandler(async (req, res) => {
    const [cities] = await pool.query(
        'SELECT DISTINCT city, state, COUNT(*) as count FROM ngos WHERE status = ? GROUP BY city, state ORDER BY count DESC',
        ['verified']
    );

    res.json({
        success: true,
        cities
    });
});

const getNgoById = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const cacheKey = `ngo:detail:${id}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    let query;
    let params;

    if (isNaN(id)) {
        query = 'SELECT * FROM ngos WHERE slug = ?';
        params = [id];
    } else {
        query = 'SELECT * FROM ngos WHERE id = ?';
        params = [id];
    }

    const [ngos] = await pool.query(query, params);

    if (ngos.length === 0) {
        throw new NotFoundError('NGO not found');
    }

    const ngo = ngos[0];

    const [coordinator] = await pool.query(
        'SELECT id, name, email, avatar FROM users WHERE id = ?',
        [ngo.coordinator_id]
    );

    const [recentDonations] = await pool.query(
        `SELECT d.id, d.title, d.category, d.status, d.created_at
         FROM donations d
         JOIN donation_claims dc ON d.id = dc.donation_id
         WHERE dc.ngo_id = ? AND dc.status = 'accepted'
         ORDER BY d.created_at DESC LIMIT 5`,
        [ngo.id]
    );

    ngo.focus_areas = typeof ngo.focus_areas === 'string' 
        ? JSON.parse(ngo.focus_areas) 
        : ngo.focus_areas || [];

    const response = {
        success: true,
        ngo: {
            ...ngo,
            coordinator: coordinator[0] || null,
            recentDonations
        }
    };

    await cacheSet(cacheKey, response, 600);

    res.json(response);
});

const updateNgo = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { description, phone, website, address, city, state, pincode, focus_areas, service_radius } = req.body;

    const [ngos] = await pool.query('SELECT * FROM ngos WHERE id = ?', [id]);

    if (ngos.length === 0) {
        throw new NotFoundError('NGO not found');
    }

    const ngo = ngos[0];

    if (ngo.coordinator_id !== req.user.id && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('You can only update your own NGO profile');
    }

    const updates = [];
    const values = [];

    if (description !== undefined) { updates.push('description = ?'); values.push(description); }
    if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
    if (website !== undefined) { updates.push('website = ?'); values.push(website); }
    if (address !== undefined) { updates.push('address = ?'); values.push(address); }
    if (city !== undefined) { updates.push('city = ?'); values.push(city); }
    if (state !== undefined) { updates.push('state = ?'); values.push(state); }
    if (pincode !== undefined) { updates.push('pincode = ?'); values.push(pincode); }
    if (focus_areas !== undefined) { 
        updates.push('focus_areas = ?'); 
        values.push(typeof focus_areas === 'string' ? focus_areas : JSON.stringify(focus_areas)); 
    }
    if (service_radius !== undefined) { updates.push('service_radius = ?'); values.push(service_radius); }

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(id);
    await pool.query(`UPDATE ngos SET ${updates.join(', ')} WHERE id = ?`, values);

    await cacheDel(`ngo:detail:${id}`);
    await cacheDel(`ngo:detail:${ngo.slug}`);

    const [updated] = await pool.query('SELECT * FROM ngos WHERE id = ?', [id]);

    res.json({
        success: true,
        message: 'NGO updated successfully',
        ngo: updated[0]
    });
});

const getNgoDashboard = asyncHandler(async (req, res) => {
    let ngoId;

    if (req.user.role === 'ngo') {
        const [ngoDetails] = await pool.query(
            'SELECT id FROM ngos WHERE coordinator_id = ?',
            [req.user.id]
        );

        if (ngoDetails.length === 0) {
            throw new NotFoundError('NGO profile not found. Please register your NGO first.');
        }

        ngoId = ngoDetails[0].id;
    } else {
        ngoId = req.params.id;
    }

    const [statsResult] = await pool.query(
        `SELECT 
            COUNT(DISTINCT dc.id) as total_claimed,
            COUNT(DISTINCT CASE WHEN d.status = 'delivered' THEN d.id END) as total_delivered,
            COUNT(DISTINCT CASE WHEN d.status IN ('claimed', 'in_transit') THEN d.id END) as active_pickups,
            COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as total_kg_received
         FROM donations d
         JOIN donation_claims dc ON d.id = dc.donation_id AND dc.ngo_id = ?
         WHERE dc.status = 'accepted'`,
        [ngoId]
    );

    const [ngoStats] = await pool.query(
        'SELECT donations_received, rating, volunteers_count FROM ngos WHERE id = ?',
        [ngoId]
    );

    const stats = {
        totalClaimed: statsResult[0].total_claimed || 0,
        totalDelivered: statsResult[0].total_delivered || 0,
        activePickups: statsResult[0].active_pickups || 0,
        totalKgReceived: Math.round(statsResult[0].total_kg_received || 0),
        rating: ngoStats[0]?.rating || 0,
        volunteersCount: ngoStats[0]?.volunteers_count || 0
    };

    const [recentClaims] = await pool.query(
        `SELECT d.id, d.title, d.category, d.status, d.created_at, d.city,
         u.name as donor_name
         FROM donations d
         JOIN donation_claims dc ON d.id = dc.donation_id AND dc.ngo_id = ?
         JOIN users u ON d.donor_id = u.id
         WHERE dc.status = 'accepted'
         ORDER BY dc.created_at DESC LIMIT 10`,
        [ngoId]
    );

    res.json({
        success: true,
        stats,
        recentClaims
    });
});

module.exports = {
    registerNGO,
    getNGOs,
    getNgoCities,
    getNgoById,
    updateNgo,
    getNgoDashboard
};