const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError, ValidationError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery } = require('../utils/helpers');
const { sendToUser, sendToDonationRoom, broadcastToAll } = require('../config/socket');
const { sendDonationClaimedEmail } = require('../utils/emailService');
const { sendDonationPickupSMS } = require('../utils/smsService');
const StatsService = require('../services/statsService');
const MatchingService = require('../services/matchingService');
const TrackingService = require('../services/trackingService');

const createDonation = asyncHandler(async (req, res) => {
    const { 
        title, category, description, quantity, weight_kg, serving_size,
        pickup_address, pickup_lat, pickup_lng, city, state, pincode,
        is_urgent, expires_at
    } = req.body;

    const donorId = req.user.id;

    const images = [];
    if (req.files && req.files.length > 0) {
        const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
        req.files.forEach(file => {
            images.push(`${baseUrl}/uploads/${file.filename}`);
        });
    }

    const [result] = await pool.query(
        `INSERT INTO donations 
        (donor_id, title, category, description, quantity, weight_kg, serving_size,
         pickup_address, pickup_lat, pickup_lng, city, state, pincode, images,
         status, is_urgent, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'available', ?, ?)`,
        [
            donorId, title, category, description, quantity || null,
            weight_kg || null, serving_size || null,
            pickup_address || null, pickup_lat || null, pickup_lng || null,
            city, state || null, pincode || null,
            JSON.stringify(images),
            is_urgent || false,
            expires_at ? new Date(expires_at) : null
        ]
    );

    const donationId = result.insertId;

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar
         FROM donations d JOIN users u ON d.donor_id = u.id
         WHERE d.id = ?`,
        [donationId]
    );

    const donation = donations[0];

    // Invalidate and broadcast stats
    await StatsService.invalidateAllCaches();
    await StatsService.invalidateDonorCache(donorId);

    // Find nearby NGOs and notify them
    const nearbyNGOs = await MatchingService.findNearbyNGOs(
        pickup_lat, pickup_lng, city, category
    );

    // Notify nearby NGOs via Socket.IO
    nearbyNGOs.forEach(ngo => {
        if (ngo.coordinator_user_id) {
            sendToUser(ngo.coordinator_user_id, 'notification', {
                type: 'new_donation',
                title: '🍚 New Donation Available!',
                body: `${title} - ${city} (${ngo.distance}km away)`,
                link: `/ngo-dashboard.html`,
                data: { donationId, title, category, city, distance: ngo.distance }
            });
        }
    });

    // Broadcast to all NGOs in city
    broadcastToAll('new_donation_nearby', {
        donationId,
        title,
        category,
        city,
        isUrgent: is_urgent || false,
        ngoCount: nearbyNGOs.length
    });

    // Broadcast updated stats
    setTimeout(() => {
        StatsService.broadcastStatsUpdate();
    }, 500);

    res.status(201).json({
        success: true,
        message: 'Donation created successfully! NGOs in your area have been notified.',
        donation,
        nearbyNGOsCount: nearbyNGOs.length
    });
});

const getDonations = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { category, city, status, urgent, search, sort = 'newest' } = req.query;

    let whereConditions = ["d.status != 'cancelled'"];
    let queryParams = [];

    if (category) {
        whereConditions.push('d.category = ?');
        queryParams.push(category);
    }

    if (city) {
        whereConditions.push('d.city = ?');
        queryParams.push(city);
    }

    if (status) {
        whereConditions.push('d.status = ?');
        queryParams.push(status);
    }

    if (urgent === 'true') {
        whereConditions.push('d.is_urgent = TRUE');
    }

    if (search) {
        const searchFields = ['d.title', 'd.description', 'd.city', 'd.pickup_address'];
        const searchQuery = buildSearchQuery(search, searchFields);
        if (searchQuery) {
            whereConditions.push(`(${searchQuery})`);
        }
    }

    const whereClause = whereConditions.length > 0 
        ? 'WHERE ' + whereConditions.join(' AND ') 
        : '';

    let orderClause = 'ORDER BY d.is_urgent DESC, d.created_at DESC';
    if (sort === 'oldest') orderClause = 'ORDER BY d.created_at ASC';
    else if (sort === 'weight') orderClause = 'ORDER BY d.weight_kg DESC';

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM donations d ${whereClause}`,
        queryParams
    );

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar,
         COALESCE(n.name, '') as claimed_ngo_name,
         COALESCE(vu.name, '') as volunteer_name
         FROM donations d 
         JOIN users u ON d.donor_id = u.id
         LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
         LEFT JOIN ngos n ON dc.ngo_id = n.id
         LEFT JOIN pickups p ON d.id = p.donation_id AND p.status IN ('assigned', 'in_transit', 'delivered')
         LEFT JOIN users vu ON p.volunteer_id = vu.id
         ${whereClause}
         GROUP BY d.id, u.name, u.avatar, n.name, vu.name
         ${orderClause}
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        donations,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getMyDonations = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { status } = req.query;

    const donorId = req.user.id;

    // Try to get from StatsService first
    const donorStats = await StatsService.getDonorStats(donorId);

    let whereConditions = ['d.donor_id = ?'];
    let queryParams = [donorId];

    if (status) {
        whereConditions.push('d.status = ?');
        queryParams.push(status);
    }

    const whereClause = 'WHERE ' + whereConditions.join(' AND ');

    const [donations] = await pool.query(
        `SELECT d.*, 
         COALESCE(n.name, '') as claimed_ngo_name,
         COALESCE(n.slug, '') as ngo_slug,
         COALESCE(vu.name, '') as volunteer_name,
         p.status as pickup_status
         FROM donations d
         LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
         LEFT JOIN ngos n ON dc.ngo_id = n.id
         LEFT JOIN pickups p ON d.id = p.donation_id
         LEFT JOIN users vu ON p.volunteer_id = vu.id
         ${whereClause}
         ORDER BY d.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM donations d ${whereClause}`,
        queryParams
    );

    res.json({
        success: true,
        stats: {
            totalDonations: donorStats.totalDonations,
            delivered: donorStats.delivered,
            inProgress: donorStats.inProgress,
            mealsSaved: donorStats.mealsSaved,
            co2Saved: donorStats.co2Saved,
            waterSaved: donorStats.waterSaved
        },
        donations,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getDonationById = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar, u.city as donor_city,
         u.id as donor_user_id,
         dc.id as claim_id, dc.ngo_id as claimed_ngo_id, dc.status as claim_status,
         dc.scheduled_pickup_time, dc.notes as claim_notes,
         n.name as ngo_name, n.slug as ngo_slug, n.city as ngo_city,
         n.rating as ngo_rating, n.phone as ngo_phone,
         p.id as pickup_id, p.status as pickup_status, p.volunteer_id,
         p.scheduled_at as pickup_scheduled, p.assigned_at, p.delivered_at,
         p.current_lat as volunteer_lat, p.current_lng as volunteer_lng,
         v_user.name as volunteer_name, v_user.avatar as volunteer_avatar,
         v.vehicle_type as volunteer_vehicle, v.deliveries_count as volunteer_deliveries
         FROM donations d
         JOIN users u ON d.donor_id = u.id
         LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
         LEFT JOIN ngos n ON dc.ngo_id = n.id
         LEFT JOIN pickups p ON d.id = p.donation_id AND p.status IN ('assigned', 'in_transit', 'picked_up', 'delivered')
         LEFT JOIN volunteers v ON p.volunteer_id = v.id
         LEFT JOIN users v_user ON v.user_id = v_user.id
         WHERE d.id = ?`,
        [id]
    );

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    const donation = donations[0];
    donation.images = typeof donation.images === 'string' 
        ? JSON.parse(donation.images) 
        : donation.images || [];

    // Get timeline
    const [timeline] = await pool.query(`
        SELECT action, details, created_at 
        FROM audit_logs 
        WHERE target_type = 'donation' AND target_id = ?
        ORDER BY created_at ASC
    `, [id]);

    donation.timeline = timeline;

    res.json({
        success: true,
        donation
    });
});

const updateDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { title, description, quantity, weight_kg, is_urgent, pickup_address } = req.body;

    const [donations] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    const donation = donations[0];

    if (donation.donor_id !== req.user.id && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('You can only update your own donations');
    }

    if (!['available', 'claimed'].includes(donation.status)) {
        throw new ValidationError('Can only update donations that are available or claimed');
    }

    const updates = [];
    const values = [];

    if (title !== undefined) { updates.push('title = ?'); values.push(title); }
    if (description !== undefined) { updates.push('description = ?'); values.push(description); }
    if (quantity !== undefined) { updates.push('quantity = ?'); values.push(quantity); }
    if (weight_kg !== undefined) { updates.push('weight_kg = ?'); values.push(weight_kg); }
    if (is_urgent !== undefined) { updates.push('is_urgent = ?'); values.push(is_urgent); }
    if (pickup_address !== undefined) { updates.push('pickup_address = ?'); values.push(pickup_address); }

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(id);
    await pool.query(`UPDATE donations SET ${updates.join(', ')} WHERE id = ?`, values);

    const [updated] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    sendToDonationRoom(id, 'donation_status_updated', {
        donationId: parseInt(id),
        status: updated[0].status,
        action: 'updated'
    });

    res.json({
        success: true,
        message: 'Donation updated successfully',
        donation: updated[0]
    });
});

const cancelDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [donations] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    const donation = donations[0];

    if (donation.donor_id !== req.user.id && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('You can only cancel your own donations');
    }

    if (['delivered', 'cancelled', 'expired'].includes(donation.status)) {
        throw new ValidationError('Cannot cancel a donation that is already ' + donation.status);
    }

    await TrackingService.updateDonationStatus(id, 'cancelled', {
        cancelledBy: req.user.id,
        cancelledByRole: req.user.role
    });

    await StatsService.invalidateDonorCache(donation.donor_id);
    await StatsService.broadcastStatsUpdate();

    res.json({
        success: true,
        message: 'Donation cancelled successfully'
    });
});

const claimDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const ngoId = req.body.ngo_id;

    if (req.user.role !== 'ngo' && !['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('Only NGOs can claim donations');
    }

    let actualNgoId = ngoId;

    if (!actualNgoId && req.user.role === 'ngo') {
        const [ngoDetails] = await pool.query(
            'SELECT id FROM ngos WHERE coordinator_id = ? AND status = ?',
            [req.user.id, 'verified']
        );
        if (ngoDetails.length > 0) {
            actualNgoId = ngoDetails[0].id;
        }
    }

    if (!actualNgoId) {
        throw new ForbiddenError('NGO not found or not verified');
    }

    const [donations] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    const donation = donations[0];

    if (donation.status !== 'available') {
        throw new ValidationError('Donation is no longer available');
    }

    if (donation.expires_at && new Date(donation.expires_at) < new Date()) {
        await pool.query('UPDATE donations SET status = ? WHERE id = ?', ['expired', id]);
        throw new ValidationError('Donation has expired');
    }

    const [existingClaims] = await pool.query(
        'SELECT * FROM donation_claims WHERE donation_id = ? AND ngo_id = ?',
        [id, actualNgoId]
    );

    if (existingClaims.length > 0) {
        throw new ValidationError('You have already claimed this donation');
    }

    // Insert claim
    await pool.query(
        'INSERT INTO donation_claims (donation_id, ngo_id, status, notes, created_at) VALUES (?, ?, ?, ?, NOW())',
        [id, actualNgoId, 'accepted', req.body.notes || null]
    );

    // Update donation status
    await pool.query(
        'UPDATE donations SET status = ?, claimed_at = NOW() WHERE id = ?',
        ['claimed', id]
    );

    // Update NGO stats
    await pool.query(
        'UPDATE ngos SET donations_received = donations_received + 1 WHERE id = ?',
        [actualNgoId]
    );

    // Auto-assign volunteer
    const assignmentResult = await MatchingService.autoAssignVolunteer(
        id, actualNgoId, donation.pickup_lat, donation.pickup_lng, donation.city
    );

    // Send notifications
    const [ngo] = await pool.query('SELECT name FROM ngos WHERE id = ?', [actualNgoId]);
    const [donor] = await pool.query('SELECT email, phone, name FROM users WHERE id = ?', [donation.donor_id]);

    if (donor.length > 0 && ngo.length > 0) {
        sendDonationClaimedEmail(donor[0].email, donation.title, ngo[0].name).catch(() => {});
        sendDonationPickupSMS(donor[0].phone, 'Volunteer', donation.pickup_address).catch(() => {});
    }

    // Update tracking
    await TrackingService.updateDonationStatus(id, 'claimed', {
        ngoId: actualNgoId,
        ngoName: ngo[0]?.name,
        autoAssigned: assignmentResult?.volunteer || null
    });

    // Invalidate caches
    await StatsService.invalidateAllCaches();
    await StatsService.invalidateDonorCache(donation.donor_id);
    await StatsService.invalidateNgoCache(actualNgoId);

    // Broadcast stats
    setTimeout(() => {
        StatsService.broadcastStatsUpdate();
        StatsService.broadcastDonorUpdate(donation.donor_id);
    }, 500);

    res.json({
        success: true,
        message: 'Donation claimed successfully!',
        claim: {
            donationId: parseInt(id),
            ngoId: actualNgoId,
            ngoName: ngo[0]?.name,
            status: 'accepted',
            volunteerAssigned: !!assignmentResult?.volunteer
        }
    });
});

const markDelivered = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [donations] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    const donation = donations[0];

    if (!['claimed', 'in_transit', 'picked_up'].includes(donation.status)) {
        throw new ValidationError('Donation must be claimed before delivery');
    }

    await TrackingService.updateDonationStatus(id, 'delivered', {
        deliveredBy: req.user.id,
        deliveredByRole: req.user.role
    });

    const impact = await StatsService.calculateImpact(
        donation.weight_kg || 0,
        donation.serving_size
    );

    await StatsService.invalidateAllCaches();
    await StatsService.invalidateDonorCache(donation.donor_id);

    setTimeout(() => {
        StatsService.broadcastStatsUpdate();
        StatsService.broadcastDonorUpdate(donation.donor_id);
    }, 500);

    res.json({
        success: true,
        message: 'Donation marked as delivered!',
        impact
    });
});

const reportDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { reason, description } = req.body;

    const [donations] = await pool.query('SELECT id FROM donations WHERE id = ?', [id]);

    if (donations.length === 0) {
        throw new NotFoundError('Donation not found');
    }

    await pool.query(
        'INSERT INTO reports (reporter_id, target_type, target_id, reason, description, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
        [req.user.id, 'donation', id, reason, description || null]
    );

    res.json({
        success: true,
        message: 'Report submitted successfully. Our team will review it within 24 hours.'
    });
});

const getDonationStats = asyncHandler(async (req, res) => {
    const donorId = req.params.donorId || req.user.id;
    const stats = await StatsService.getDonorStats(donorId);
    
    res.json({
        success: true,
        stats
    });
});

module.exports = {
    createDonation,
    getDonations,
    getMyDonations,
    getDonationById,
    updateDonation,
    cancelDonation,
    claimDonation,
    markDelivered,
    reportDonation,
    getDonationStats
};