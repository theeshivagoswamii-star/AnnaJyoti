const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError, ValidationError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, calculateDistance, getVolunteerLevel, getDateRange } = require('../utils/helpers');
const { sendToUser, sendToPickupRoom } = require('../config/socket');

const registerVolunteer = asyncHandler(async (req, res) => {
    const {
        name, phone, email, city, state, pincode,
        vehicle_type, availability, motivation
    } = req.body;

    const [existingVolunteer] = await pool.query(
        'SELECT id FROM volunteers WHERE user_id = ?',
        [req.user.id]
    );

    if (existingVolunteer.length > 0) {
        throw new ValidationError('You are already registered as a volunteer');
    }

    const parsedAvailability = typeof availability === 'string'
        ? JSON.parse(availability)
        : availability || [];

    const [result] = await pool.query(
        `INSERT INTO volunteers 
        (user_id, phone, city, state, pincode, vehicle_type, availability, motivation, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [
            req.user.id, phone || null, city, state || null,
            pincode || null, vehicle_type,
            JSON.stringify(parsedAvailability),
            motivation || null
        ]
    );

    const [volunteers] = await pool.query('SELECT * FROM volunteers WHERE id = ?', [result.insertId]);

    res.status(201).json({
        success: true,
        message: 'Volunteer registration submitted for verification.',
        volunteer: volunteers[0]
    });
});

const getMyProfile = asyncHandler(async (req, res) => {
    const [volunteers] = await pool.query(
        `SELECT v.*, u.name, u.email, u.avatar
         FROM volunteers v
         JOIN users u ON v.user_id = u.id
         WHERE v.user_id = ?`,
        [req.user.id]
    );

    if (volunteers.length === 0) {
        throw new NotFoundError('Volunteer profile not found. Please register as a volunteer first.');
    }

    const volunteer = volunteers[0];
    volunteer.availability = typeof volunteer.availability === 'string'
        ? JSON.parse(volunteer.availability)
        : volunteer.availability || [];

    const levelInfo = getVolunteerLevel(volunteer.points || 0);
    volunteer.level = levelInfo;

    res.json({
        success: true,
        volunteer
    });
});

const getPickups = asyncHandler(async (req, res) => {
    const { status } = req.query;

    const [volunteers] = await pool.query(
        'SELECT id FROM volunteers WHERE user_id = ? AND status = ?',
        [req.user.id, 'verified']
    );

    if (volunteers.length === 0) {
        throw new NotFoundError('Verified volunteer profile not found');
    }

    const volunteerId = volunteers[0].id;

    let whereClause = 'WHERE p.volunteer_id = ?';
    let queryParams = [volunteerId];

    if (status) {
        whereClause += ' AND p.status = ?';
        queryParams.push(status);
    }

    const [pickups] = await pool.query(
        `SELECT p.*, d.title as donation_title, d.category, d.pickup_address, d.city,
         d.pickup_lat, d.pickup_lng, d.donor_id,
         u.name as donor_name, u.phone as donor_phone,
         n.name as ngo_name, n.address as ngo_address
         FROM pickups p
         JOIN donations d ON p.donation_id = d.id
         JOIN users u ON d.donor_id = u.id
         JOIN ngos n ON p.ngo_id = n.id
         ${whereClause}
         ORDER BY p.scheduled_at DESC`,
        queryParams
    );

    res.json({
        success: true,
        pickups
    });
});

const acceptPickup = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [volunteers] = await pool.query(
        'SELECT id FROM volunteers WHERE user_id = ? AND status = ?',
        [req.user.id, 'verified']
    );

    if (volunteers.length === 0) {
        throw new ForbiddenError('Your volunteer profile must be verified to accept pickups');
    }

    const volunteerId = volunteers[0].id;

    const [pickups] = await pool.query('SELECT * FROM pickups WHERE id = ?', [id]);

    if (pickups.length === 0) {
        throw new NotFoundError('Pickup not found');
    }

    const pickup = pickups[0];

    if (pickup.status !== 'pending') {
        throw new ValidationError('This pickup is no longer available');
    }

    if (pickup.volunteer_id) {
        throw new ValidationError('This pickup is already assigned to another volunteer');
    }

    await pool.query(
        'UPDATE pickups SET volunteer_id = ?, status = ?, assigned_at = NOW() WHERE id = ?',
        [volunteerId, 'assigned', id]
    );

    await pool.query(
        'UPDATE donations SET status = ? WHERE id = ?',
        ['in_transit', pickup.donation_id]
    );

    const [donation] = await pool.query(
        'SELECT donor_id, title FROM donations WHERE id = ?',
        [pickup.donation_id]
    );

    if (donation.length > 0) {
        const [volunteerUser] = await pool.query(
            'SELECT name FROM users WHERE id = ?',
            [req.user.id]
        );

        sendToUser(donation[0].donor_id, 'notification', {
            type: 'pickup_assigned',
            title: 'Volunteer Assigned',
            body: `${volunteerUser[0]?.name || 'A volunteer'} is on the way to pick up your donation: ${donation[0].title}`
        });
    }

    sendToPickupRoom(id, 'pickup_status_updated', {
        pickupId: parseInt(id),
        status: 'assigned',
        volunteerId: volunteerId
    });

    res.json({
        success: true,
        message: 'Pickup accepted successfully'
    });
});

const updatePickupStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, lat, lng, notes } = req.body;

    const validStatuses = ['in_transit', 'picked_up', 'delivered', 'cancelled'];

    if (!validStatuses.includes(status)) {
        throw new ValidationError(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    const [volunteers] = await pool.query(
        'SELECT id FROM volunteers WHERE user_id = ?',
        [req.user.id]
    );

    if (volunteers.length === 0) {
        throw new NotFoundError('Volunteer profile not found');
    }

    const volunteerId = volunteers[0].id;

    const [pickups] = await pool.query('SELECT * FROM pickups WHERE id = ?', [id]);

    if (pickups.length === 0) {
        throw new NotFoundError('Pickup not found');
    }

    const pickup = pickups[0];

    if (pickup.volunteer_id !== volunteerId) {
        throw new ForbiddenError('This pickup is not assigned to you');
    }

    const updates = ['status = ?'];
    const values = [status];

    if (status === 'delivered') {
        updates.push('delivered_at = NOW()');
        
        await pool.query(
            'UPDATE donations SET status = ?, delivered_at = NOW() WHERE id = ?',
            ['delivered', pickup.donation_id]
        );

        const pointsToAdd = 10;
        await pool.query(
            'UPDATE volunteers SET points = points + ?, deliveries_count = deliveries_count + 1 WHERE id = ?',
            [pointsToAdd, volunteerId]
        );

        await pool.query(
            'INSERT INTO volunteer_points_log (volunteer_id, points, reason, pickup_id) VALUES (?, ?, ?, ?)',
            [volunteerId, pointsToAdd, `Delivery completed - Pickup #${id}`, id]
        );
    }

    if (lat && lng) {
        updates.push('current_lat = ?, current_lng = ?');
        values.push(lat, lng);
    }

    if (notes) {
        updates.push('notes = ?');
        values.push(notes);
    }

    values.push(id);
    await pool.query(`UPDATE pickups SET ${updates.join(', ')} WHERE id = ?`, values);

    const [donation] = await pool.query(
        'SELECT donor_id, title FROM donations WHERE id = ?',
        [pickup.donation_id]
    );

    if (donation.length > 0 && status === 'delivered') {
        sendToUser(donation[0].donor_id, 'notification', {
            type: 'donation_delivered',
            title: 'Donation Delivered!',
            body: `Your donation "${donation[0].title}" has been delivered successfully.`
        });
    }

    sendToPickupRoom(id, 'pickup_status_updated', {
        pickupId: parseInt(id),
        status: status
    });

    res.json({
        success: true,
        message: 'Pickup status updated successfully'
    });
});

const updateLocation = asyncHandler(async (req, res) => {
    const { lat, lng } = req.body;

    if (!lat || !lng) {
        throw new ValidationError('Latitude and longitude are required');
    }

    const [volunteers] = await pool.query(
        'SELECT id FROM volunteers WHERE user_id = ?',
        [req.user.id]
    );

    if (volunteers.length === 0) {
        throw new NotFoundError('Volunteer profile not found');
    }

    await pool.query(
        'UPDATE volunteers SET current_lat = ?, current_lng = ?, location_updated_at = NOW() WHERE id = ?',
        [lat, lng, volunteers[0].id]
    );

    res.json({
        success: true,
        message: 'Location updated successfully'
    });
});

const getLeaderboard = asyncHandler(async (req, res) => {
    const { period = 'all', city } = req.query;

    const { startDate } = getDateRange(period);

    let whereClause = 'WHERE v.status = ?';
    let queryParams = ['verified'];

    if (city) {
        whereClause += ' AND v.city = ?';
        queryParams.push(city);
    }

    if (period !== 'all') {
        whereClause += ' AND vpl.created_at >= ?';
    }

    const [leaders] = await pool.query(
        `SELECT v.id, v.user_id, v.city, v.points, v.deliveries_count,
         u.name, u.avatar
         FROM volunteers v
         JOIN users u ON v.user_id = u.id
         ${whereClause}
         ORDER BY v.points DESC
         LIMIT 50`,
        period !== 'all' ? [...queryParams, startDate] : queryParams
    );

    res.json({
        success: true,
        leaders,
        period
    });
});

const getVolunteerStats = asyncHandler(async (req, res) => {
    const [volunteers] = await pool.query(
        'SELECT id, points, deliveries_count, city FROM volunteers WHERE user_id = ?',
        [req.user.id]
    );

    if (volunteers.length === 0) {
        throw new NotFoundError('Volunteer profile not found');
    }

    const volunteer = volunteers[0];

    const [monthlyStats] = await pool.query(
        `SELECT COUNT(*) as monthly_deliveries
         FROM pickups
         WHERE volunteer_id = ? AND status = 'delivered'
         AND MONTH(delivered_at) = MONTH(CURRENT_DATE())
         AND YEAR(delivered_at) = YEAR(CURRENT_DATE())`,
        [volunteer.id]
    );

    const [kgStats] = await pool.query(
        `SELECT COALESCE(SUM(d.weight_kg), 0) as total_kg
         FROM pickups p
         JOIN donations d ON p.donation_id = d.id
         WHERE p.volunteer_id = ? AND p.status = 'delivered'`,
        [volunteer.id]
    );

    const [activePickups] = await pool.query(
        `SELECT COUNT(*) as active_count
         FROM pickups
         WHERE volunteer_id = ? AND status IN ('assigned', 'in_transit')`,
        [volunteer.id]
    );

    const levelInfo = getVolunteerLevel(volunteer.points || 0);

    res.json({
        success: true,
        stats: {
            totalDeliveries: volunteer.deliveries_count || 0,
            monthlyDeliveries: monthlyStats[0].monthly_deliveries || 0,
            kgDelivered: Math.round(kgStats[0].total_kg || 0),
            activeDeliveries: activePickups[0].active_count || 0,
            points: volunteer.points || 0,
            level: levelInfo
        }
    });
});

const adminGetAllVolunteers = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { status, city } = req.query;

    let whereClause = '';
    let queryParams = [];

    if (status) {
        whereClause += 'WHERE v.status = ?';
        queryParams.push(status);
    }

    if (city) {
        whereClause += whereClause ? ' AND v.city = ?' : 'WHERE v.city = ?';
        queryParams.push(city);
    }

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM volunteers v ${whereClause}`,
        queryParams
    );

    const [volunteers] = await pool.query(
        `SELECT v.*, u.name, u.email, u.phone as user_phone, u.avatar
         FROM volunteers v
         JOIN users u ON v.user_id = u.id
         ${whereClause}
         ORDER BY v.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        volunteers,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const adminVerifyVolunteer = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['verified', 'rejected', 'suspended'];

    if (!validStatuses.includes(status)) {
        throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`);
    }

    const [volunteers] = await pool.query('SELECT * FROM volunteers WHERE id = ?', [id]);

    if (volunteers.length === 0) {
        throw new NotFoundError('Volunteer not found');
    }

    await pool.query('UPDATE volunteers SET status = ? WHERE id = ?', [status, id]);

    const [volunteerUser] = await pool.query(
        'SELECT user_id FROM volunteers WHERE id = ?',
        [id]
    );

    if (volunteerUser.length > 0) {
        sendToUser(volunteerUser[0].user_id, 'notification', {
            type: 'volunteer_verified',
            title: `Volunteer Profile ${status === 'verified' ? 'Approved' : status}`,
            body: status === 'verified'
                ? 'Congratulations! Your volunteer profile has been verified. You can now accept pickups.'
                : `Your volunteer profile status has been updated to: ${status}`
        });
    }

    res.json({
        success: true,
        message: `Volunteer status updated to: ${status}`
    });
});

module.exports = {
    registerVolunteer,
    getMyProfile,
    getPickups,
    acceptPickup,
    updatePickupStatus,
    updateLocation,
    getLeaderboard,
    getVolunteerStats,
    adminGetAllVolunteers,
    adminVerifyVolunteer
};