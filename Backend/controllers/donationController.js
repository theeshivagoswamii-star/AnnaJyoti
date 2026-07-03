const pool = require('../config/database');
const { asyncHandler, AppError, NotFoundError, ForbiddenError, ValidationError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery, calculateMealsSaved, calculateCO2Saved, calculateWaterSaved, generateSlug } = require('../utils/helpers');
const { sendToUser, sendToDonationRoom, broadcastToAll } = require('../config/socket');
const { sendDonationClaimedEmail } = require('../utils/emailService');
const { sendDonationPickupSMS } = require('../utils/smsService');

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

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar
         FROM donations d JOIN users u ON d.donor_id = u.id
         WHERE d.id = ?`,
        [result.insertId]
    );

    const donation = donations[0];

    broadcastToAll('new_donation_nearby', {
        donationId: donation.id,
        title: donation.title,
        category: donation.category,
        city: donation.city
    });

    res.status(201).json({
        success: true,
        message: 'Donation created successfully',
        donation: donation
    });
});

const getDonations = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { category, city, status, urgent, search } = req.query;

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
        const searchFields = ['d.title', 'd.description', 'd.city'];
        const searchQuery = buildSearchQuery(search, searchFields);
        if (searchQuery) {
            whereConditions.push(`(${searchQuery})`);
        }
    }

    const whereClause = whereConditions.length > 0 
        ? 'WHERE ' + whereConditions.join(' AND ') 
        : '';

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM donations d ${whereClause}`,
        queryParams
    );

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar
         FROM donations d 
         JOIN users u ON d.donor_id = u.id
         ${whereClause}
         ORDER BY d.is_urgent DESC, d.created_at DESC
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

    const [countResult] = await pool.query(
        'SELECT COUNT(*) as total FROM donations WHERE donor_id = ?',
        [req.user.id]
    );

    const [donations] = await pool.query(
        `SELECT d.*, 
         COALESCE(n.name, '') as claimed_ngo_name,
         COALESCE(v.name, '') as volunteer_name
         FROM donations d
         LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
         LEFT JOIN ngos n ON dc.ngo_id = n.id
         LEFT JOIN pickups p ON d.id = p.donation_id
         LEFT JOIN users v ON p.volunteer_id = v.id
         WHERE d.donor_id = ?
         ORDER BY d.created_at DESC
         LIMIT ? OFFSET ?`,
        [req.user.id, limit, offset]
    );

    res.json({
        success: true,
        donations,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getDonationById = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [donations] = await pool.query(
        `SELECT d.*, u.name as donor_name, u.avatar as donor_avatar, u.city as donor_city,
         dc.ngo_id as claimed_ngo_id, dc.status as claim_status,
         n.name as ngo_name, n.slug as ngo_slug,
         p.id as pickup_id, p.status as pickup_status, p.volunteer_id,
         v.name as volunteer_name
         FROM donations d
         JOIN users u ON d.donor_id = u.id
         LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
         LEFT JOIN ngos n ON dc.ngo_id = n.id
         LEFT JOIN pickups p ON d.id = p.donation_id
         LEFT JOIN users v ON p.volunteer_id = v.id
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

    res.json({
        success: true,
        donation
    });
});

const updateDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { title, description, quantity, weight_kg, is_urgent } = req.body;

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

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(id);
    await pool.query(`UPDATE donations SET ${updates.join(', ')} WHERE id = ?`, values);

    const [updated] = await pool.query('SELECT * FROM donations WHERE id = ?', [id]);

    sendToDonationRoom(id, 'donation_status_updated', {
        donationId: parseInt(id),
        status: updated[0].status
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

    await pool.query(
        'UPDATE donations SET status = ? WHERE id = ?',
        ['cancelled', id]
    );

    await pool.query(
        'UPDATE donation_claims SET status = ? WHERE donation_id = ?',
        ['cancelled', id]
    );

    sendToDonationRoom(id, 'donation_status_updated', {
        donationId: parseInt(id),
        status: 'cancelled'
    });

    res.json({
        success: true,
        message: 'Donation cancelled successfully'
    });
});

const claimDonation = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const ngoId = req.body.ngo_id;

    if (req.user.role !== 'ngo') {
        throw new ForbiddenError('Only NGOs can claim donations');
    }

    const [ngoDetails] = await pool.query(
        'SELECT id FROM ngos WHERE coordinator_id = ? AND status = ?',
        [req.user.id, 'verified']
    );

    const actualNgoId = ngoId || (ngoDetails.length > 0 ? ngoDetails[0].id : null);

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

    await pool.query(
        'INSERT INTO donation_claims (donation_id, ngo_id, status, notes) VALUES (?, ?, ?, ?)',
        [id, actualNgoId, 'accepted', req.body.notes || null]
    );

    await pool.query(
        'UPDATE donations SET status = ?, claimed_at = NOW() WHERE id = ?',
        ['claimed', id]
    );

    await pool.query(
        'UPDATE ngos SET donations_received = donations_received + 1 WHERE id = ?',
        [actualNgoId]
    );

    const [ngo] = await pool.query('SELECT name FROM ngos WHERE id = ?', [actualNgoId]);
    const [donor] = await pool.query('SELECT email, phone, name FROM users WHERE id = ?', [donation.donor_id]);

    if (donor.length > 0) {
        sendDonationClaimedEmail(donor[0].email, donation.title, ngo[0].name).catch(err => {});
        sendDonationPickupSMS(donor[0].phone, 'Volunteer', donation.pickup_address).catch(err => {});
    }

    sendToDonationRoom(id, 'donation_status_updated', {
        donationId: parseInt(id),
        status: 'claimed',
        claimedBy: ngo[0].name
    });

    res.json({
        success: true,
        message: 'Donation claimed successfully',
        claim: {
            donationId: parseInt(id),
            ngoId: actualNgoId,
            status: 'accepted'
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

    if (donation.donor_id !== req.user.id && !['admin', 'super_admin', 'ngo'].includes(req.user.role)) {
        throw new ForbiddenError('Not authorized to mark this donation as delivered');
    }

    if (donation.status === 'delivered') {
        throw new ValidationError('Donation is already marked as delivered');
    }

    await pool.query(
        'UPDATE donations SET status = ?, delivered_at = NOW() WHERE id = ?',
        ['delivered', id]
    );

    if (donation.weight_kg) {
        const meals = calculateMealsSaved(donation.weight_kg);
        const co2 = calculateCO2Saved(donation.weight_kg);
        const water = calculateWaterSaved(donation.weight_kg);

        sendToUser(donation.donor_id, 'notification', {
            type: 'donation_delivered',
            title: 'Donation Delivered!',
            body: `Your donation has been delivered. Impact: ${meals} meals, ${co2}kg CO₂, ${water}L water saved.`
        });
    }

    sendToDonationRoom(id, 'donation_status_updated', {
        donationId: parseInt(id),
        status: 'delivered'
    });

    res.json({
        success: true,
        message: 'Donation marked as delivered'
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
        'INSERT INTO reports (reporter_id, target_type, target_id, reason, description) VALUES (?, ?, ?, ?, ?)',
        [req.user.id, 'donation', id, reason, description || null]
    );

    res.json({
        success: true,
        message: 'Report submitted successfully'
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
    reportDonation
};