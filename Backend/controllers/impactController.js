const pool = require('../config/database');
const { asyncHandler } = require('../middleware/errorHandler');
const { getDateRange, calculateMealsSaved, calculateCO2Saved, calculateWaterSaved } = require('../utils/helpers');
const { cacheGet, cacheSet } = require('../config/redis');

const getOverviewStats = asyncHandler(async (req, res) => {
    const cacheKey = 'impact:overview';
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    const [donationStats] = await pool.query(
        `SELECT 
            COUNT(*) as total_donations,
            COUNT(CASE WHEN status = 'delivered' THEN 1 END) as delivered_donations,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as total_kg_rescued,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as total_servings
         FROM donations`
    );

    const [userStats] = await pool.query(
        `SELECT 
            COUNT(*) as total_users,
            COUNT(CASE WHEN role = 'donor' THEN 1 END) as donors,
            COUNT(CASE WHEN role = 'volunteer' THEN 1 END) as volunteers
         FROM users WHERE status = 'active'`
    );

    const [ngoStats] = await pool.query(
        "SELECT COUNT(*) as total_ngos FROM ngos WHERE status = 'verified'"
    );

    const [cityStats] = await pool.query(
        "SELECT COUNT(DISTINCT city) as total_cities FROM ngos WHERE status = 'verified'"
    );

    const totalKg = donationStats[0].total_kg_rescued || 0;
    const totalServings = donationStats[0].total_servings || 0;
    const mealsSaved = totalServings > 0 ? totalServings : calculateMealsSaved(totalKg);
    const co2Saved = calculateCO2Saved(totalKg);
    const waterSaved = calculateWaterSaved(totalKg);

    const response = {
        success: true,
        stats: {
            totalDonations: donationStats[0].total_donations,
            deliveredDonations: donationStats[0].delivered_donations,
            mealsSaved: mealsSaved,
            kgRescued: Math.round(totalKg),
            co2Saved: co2Saved,
            waterSaved: waterSaved,
            totalUsers: userStats[0].total_users,
            donors: userStats[0].donors,
            volunteers: userStats[0].volunteers,
            ngoCount: ngoStats[0].total_ngos,
            cityCount: cityStats[0].total_cities
        }
    };

    await cacheSet(cacheKey, response, 600);

    res.json(response);
});

const getCityRankings = asyncHandler(async (req, res) => {
    const { period = 'all' } = req.query;
    const { startDate } = getDateRange(period);

    const cacheKey = `impact:cities:${period}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    let dateFilter = '';
    let queryParams = [];

    if (period !== 'all') {
        dateFilter = 'AND d.created_at >= ?';
        queryParams.push(startDate);
    }

    const [cities] = await pool.query(
        `SELECT 
            d.city,
            COUNT(*) as total_donations,
            COUNT(CASE WHEN d.status = 'delivered' THEN 1 END) as delivered,
            COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as kg_rescued,
            COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.serving_size END), 0) as meals_saved,
            COUNT(DISTINCT CASE WHEN n.status = 'verified' THEN n.id END) as ngo_count
         FROM donations d
         LEFT JOIN ngos n ON d.city = n.city AND n.status = 'verified'
         WHERE d.city IS NOT NULL AND d.city != '' ${dateFilter}
         GROUP BY d.city
         ORDER BY total_donations DESC
         LIMIT 20`,
        queryParams
    );

    const response = {
        success: true,
        cities,
        period
    };

    await cacheSet(cacheKey, response, 600);

    res.json(response);
});

const getDonorImpact = asyncHandler(async (req, res) => {
    const donorId = req.params.donorId || req.user.id;

    const [stats] = await pool.query(
        `SELECT 
            COUNT(*) as total_donations,
            COUNT(CASE WHEN status = 'delivered' THEN 1 END) as delivered,
            COUNT(CASE WHEN status IN ('claimed', 'in_transit') THEN 1 END) as in_progress,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as total_kg,
            COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as total_servings
         FROM donations
         WHERE donor_id = ?`,
        [donorId]
    );

    const totalKg = stats[0].total_kg || 0;
    const totalServings = stats[0].total_servings || 0;

    const [topNgos] = await pool.query(
        `SELECT n.id, n.name, n.city, COUNT(*) as claim_count
         FROM donation_claims dc
         JOIN ngos n ON dc.ngo_id = n.id
         JOIN donations d ON dc.donation_id = d.id
         WHERE d.donor_id = ? AND dc.status = 'accepted'
         GROUP BY n.id, n.name, n.city
         ORDER BY claim_count DESC
         LIMIT 5`,
        [donorId]
    );

    res.json({
        success: true,
        impact: {
            totalDonations: stats[0].total_donations,
            delivered: stats[0].delivered,
            inProgress: stats[0].in_progress,
            mealsSaved: totalServings > 0 ? totalServings : calculateMealsSaved(totalKg),
            kgRescued: Math.round(totalKg),
            co2Saved: calculateCO2Saved(totalKg),
            waterSaved: calculateWaterSaved(totalKg)
        },
        topNgos
    });
});

const getNgoImpact = asyncHandler(async (req, res) => {
    const ngoId = req.params.ngoId;

    const [stats] = await pool.query(
        `SELECT 
            COUNT(DISTINCT dc.id) as total_claimed,
            COUNT(DISTINCT CASE WHEN d.status = 'delivered' THEN d.id END) as total_received,
            COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as total_kg,
            COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.serving_size END), 0) as total_servings
         FROM donation_claims dc
         JOIN donations d ON dc.donation_id = d.id
         WHERE dc.ngo_id = ? AND dc.status = 'accepted'`,
        [ngoId]
    );

    const totalKg = stats[0].total_kg || 0;
    const totalServings = stats[0].total_servings || 0;

    const [monthlyStats] = await pool.query(
        `SELECT 
            DATE_FORMAT(d.delivered_at, '%Y-%m') as month,
            COUNT(*) as deliveries,
            COALESCE(SUM(d.weight_kg), 0) as kg_received
         FROM donations d
         JOIN donation_claims dc ON d.id = dc.donation_id
         WHERE dc.ngo_id = ? AND dc.status = 'accepted' AND d.status = 'delivered'
         AND d.delivered_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
         GROUP BY DATE_FORMAT(d.delivered_at, '%Y-%m')
         ORDER BY month ASC`,
        [ngoId]
    );

    res.json({
        success: true,
        impact: {
            totalClaimed: stats[0].total_claimed,
            totalReceived: stats[0].total_received,
            mealsProvided: totalServings > 0 ? totalServings : calculateMealsSaved(totalKg),
            kgReceived: Math.round(totalKg),
            peopleServed: Math.round((totalServings > 0 ? totalServings : calculateMealsSaved(totalKg)) * 1.2)
        },
        monthlyStats
    });
});

const getEnvironmentalImpact = asyncHandler(async (req, res) => {
    const cacheKey = 'impact:environmental';
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    const [stats] = await pool.query(
        `SELECT 
            COALESCE(SUM(weight_kg), 0) as total_kg_rescued,
            COUNT(CASE WHEN status = 'delivered' THEN 1 END) as delivered_count
         FROM donations
         WHERE status = 'delivered'`
    );

    const totalKg = stats[0].total_kg_rescued || 0;

    const co2PerKg = 1.9;
    const waterPerKg = 480;
    const landfillPerKg = 0.65;

    const response = {
        success: true,
        impact: {
            totalKgRescued: Math.round(totalKg),
            co2Prevented: Math.round(totalKg * co2PerKg * 10) / 10,
            waterSaved: Math.round(totalKg * waterPerKg),
            landfillDiverted: Math.round(totalKg * landfillPerKg * 10) / 10,
            equivalent: {
                carKm: Math.round(totalKg * co2PerKg * 4.5),
                showers: Math.round((totalKg * waterPerKg) / 65),
                trees: Math.round(totalKg * co2PerKg / 21)
            }
        }
    };

    await cacheSet(cacheKey, response, 3600);

    res.json(response);
});

const getLeaderboard = asyncHandler(async (req, res) => {
    const { type = 'donors', period = 'all', city } = req.query;
    const { startDate } = getDateRange(period);

    const cacheKey = `impact:leaderboard:${type}:${period}:${city || 'all'}`;
    const cached = await cacheGet(cacheKey);

    if (cached) {
        return res.json(cached);
    }

    let results;

    if (type === 'donors') {
        let dateFilter = '';
        let cityFilter = '';
        let queryParams = [];

        if (period !== 'all') {
            dateFilter = 'AND d.created_at >= ?';
            queryParams.push(startDate);
        }

        if (city) {
            cityFilter = 'AND d.city = ?';
            queryParams.push(city);
        }

        [results] = await pool.query(
            `SELECT 
                u.id, u.name, u.avatar, u.city,
                COUNT(d.id) as donation_count,
                COALESCE(SUM(d.weight_kg), 0) as total_kg
             FROM users u
             JOIN donations d ON u.id = d.donor_id
             WHERE u.role = 'donor' ${dateFilter} ${cityFilter}
             GROUP BY u.id, u.name, u.avatar, u.city
             ORDER BY donation_count DESC
             LIMIT 50`,
            queryParams
        );
    } else if (type === 'volunteers') {
        let dateFilter = '';
        let queryParams = [];

        if (period !== 'all') {
            dateFilter = 'AND p.delivered_at >= ?';
            queryParams.push(startDate);
        }

        [results] = await pool.query(
            `SELECT 
                v.id, v.user_id, v.points, v.deliveries_count, v.city,
                u.name, u.avatar
             FROM volunteers v
             JOIN users u ON v.user_id = u.id
             WHERE v.status = 'verified'
             ${dateFilter}
             ORDER BY v.points DESC
             LIMIT 50`,
            queryParams
        );

        results = results.map(r => ({
            ...r,
            donation_count: r.deliveries_count
        }));
    } else if (type === 'ngos') {
        [results] = await pool.query(
            `SELECT 
                n.id, n.name, n.city, n.rating,
                n.donations_received as donation_count,
                n.logo
             FROM ngos n
             WHERE n.status = 'verified'
             ORDER BY n.donations_received DESC
             LIMIT 50`
        );
    }

    const response = {
        success: true,
        leaders: results || [],
        type,
        period
    };

    await cacheSet(cacheKey, response, 300);

    res.json(response);
});

module.exports = {
    getOverviewStats,
    getCityRankings,
    getDonorImpact,
    getNgoImpact,
    getEnvironmentalImpact,
    getLeaderboard
};