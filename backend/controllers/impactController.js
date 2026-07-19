const StatsService = require('../services/statsService');
const { asyncHandler } = require('../middleware/errorHandler');
const { getDateRange } = require('../utils/helpers');
const { cacheGet, cacheSet } = require('../config/redis');
const pool = require('../config/database');

// ============================================
// OVERVIEW STATS (Live Counter Data)
// ============================================
const getOverviewStats = asyncHandler(async (req, res) => {
    const forceRefresh = req.query.refresh === 'true';
    
    try {
        const stats = await StatsService.getOverviewStats(forceRefresh);
        
        res.json({
            success: true,
            stats
        });
    } catch (error) {
        console.error('Overview stats error:', error.message);
        
        // Fallback: Direct DB query
        const [donationStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalDonations,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as deliveredDonations,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as totalKgRescued,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as totalServings
            FROM donations WHERE status != 'cancelled'
        `);

        const [ngoStats] = await pool.query(
            "SELECT COUNT(*) as verifiedNgos FROM ngos WHERE status = 'verified'"
        );

        const [volunteerStats] = await pool.query(
            "SELECT COUNT(*) as activeVolunteers FROM volunteers WHERE status = 'verified'"
        );

        const [cityStats] = await pool.query(
            "SELECT COUNT(DISTINCT city) as citiesCovered FROM ngos WHERE status = 'verified'"
        );

        const totalKg = donationStats[0].totalKgRescued || 0;
        const totalServings = donationStats[0].totalServings || 0;

        res.json({
            success: true,
            stats: {
                totalDonations: donationStats[0].totalDonations,
                deliveredDonations: donationStats[0].deliveredDonations,
                mealsSaved: totalServings > 0 ? totalServings : Math.round(totalKg * 2.5),
                kgRescued: Math.round(totalKg),
                co2Saved: Math.round(totalKg * 1.9 * 10) / 10,
                waterSaved: Math.round(totalKg * 480),
                verifiedNgos: ngoStats[0].verifiedNgos,
                activeVolunteers: volunteerStats[0].activeVolunteers,
                citiesCovered: cityStats[0].citiesCovered
            }
        });
    }
});

// ============================================
// CITY RANKINGS
// ============================================
const getCityRankings = asyncHandler(async (req, res) => {
    const { period = 'all' } = req.query;
    const cacheKey = `impact:cities:${period}`;
    
    try {
        const cached = await cacheGet(cacheKey);
        if (cached && req.query.refresh !== 'true') {
            return res.json(cached);
        }
    } catch (e) {
        // Cache unavailable, continue with DB query
    }

    const { startDate } = getDateRange(period);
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
            COUNT(DISTINCT n.id) as ngo_count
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

    try {
        await cacheSet(cacheKey, response, 600);
    } catch (e) {
        // Cache set failed, continue
    }
    
    res.json(response);
});

// ============================================
// DONOR IMPACT
// ============================================
const getDonorImpact = asyncHandler(async (req, res) => {
    const donorId = req.params.donorId || req.user.id;
    
    try {
        const stats = await StatsService.getDonorStats(donorId);
        
        res.json({
            success: true,
            impact: stats
        });
    } catch (error) {
        console.error('Donor impact error:', error.message);
        
        // Fallback query
        const [donationStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalDonations,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as delivered,
                COUNT(CASE WHEN status IN ('claimed', 'in_transit') THEN 1 END) as inProgress,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as totalKg,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as totalServings
            FROM donations WHERE donor_id = ?
        `, [donorId]);

        const s = donationStats[0];
        const totalKg = s.totalKg || 0;

        res.json({
            success: true,
            impact: {
                totalDonations: s.totalDonations,
                delivered: s.delivered,
                inProgress: s.inProgress,
                mealsSaved: s.totalServings > 0 ? s.totalServings : Math.round(totalKg * 2.5),
                kgRescued: Math.round(totalKg),
                co2Saved: Math.round(totalKg * 1.9 * 10) / 10,
                waterSaved: Math.round(totalKg * 480)
            }
        });
    }
});

// ============================================
// NGO IMPACT
// ============================================
const getNgoImpact = asyncHandler(async (req, res) => {
    const ngoId = req.params.ngoId;
    
    try {
        const stats = await StatsService.getNgoStats(ngoId);
        
        res.json({
            success: true,
            impact: stats
        });
    } catch (error) {
        console.error('NGO impact error:', error.message);
        
        const [stats] = await pool.query(`
            SELECT 
                COUNT(DISTINCT dc.id) as totalClaimed,
                COUNT(DISTINCT CASE WHEN d.status = 'delivered' THEN d.id END) as totalDelivered,
                COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as totalKg
            FROM donation_claims dc
            JOIN donations d ON dc.donation_id = d.id
            WHERE dc.ngo_id = ? AND dc.status = 'accepted'
        `, [ngoId]);

        const s = stats[0];
        const totalKg = s.totalKg || 0;

        res.json({
            success: true,
            impact: {
                totalClaimed: s.totalClaimed,
                totalDelivered: s.totalDelivered,
                kgReceived: Math.round(totalKg),
                mealsProvided: Math.round(totalKg * 2.5),
                peopleServed: Math.round(totalKg * 3)
            }
        });
    }
});

// ============================================
// ENVIRONMENTAL IMPACT
// ============================================
const getEnvironmentalImpact = asyncHandler(async (req, res) => {
    const cacheKey = 'impact:environmental';
    
    try {
        const cached = await cacheGet(cacheKey);
        if (cached && req.query.refresh !== 'true') {
            return res.json(cached);
        }
    } catch (e) {
        // Cache unavailable
    }

    const [stats] = await pool.query(`
        SELECT 
            COALESCE(SUM(weight_kg), 0) as totalKgRescued,
            COUNT(*) as deliveredCount
        FROM donations WHERE status = 'delivered'
    `);

    const totalKg = stats[0].totalKgRescued || 0;
    const co2PerKg = 1.9;
    const waterPerKg = 480;

    const environmental = {
        totalKgRescued: Math.round(totalKg),
        co2Prevented: Math.round(totalKg * co2PerKg * 10) / 10,
        waterSaved: Math.round(totalKg * waterPerKg),
        mealsSaved: Math.round(totalKg * 2.5),
        deliveredCount: stats[0].deliveredCount,
        equivalent: {
            carKmOffRoad: Math.round(totalKg * co2PerKg * 4.5),
            showersWorth: Math.round((totalKg * waterPerKg) / 65),
            treesPlanted: Math.round(totalKg * co2PerKg / 21),
            mealsPerDay: Math.round((totalKg * 2.5) / 180)
        },
        updatedAt: new Date().toISOString()
    };

    const response = { success: true, environmental };

    try {
        await cacheSet(cacheKey, response, 3600);
    } catch (e) {
        // Cache set failed
    }
    
    res.json(response);
});

// ============================================
// LEADERBOARD
// ============================================
const getLeaderboard = asyncHandler(async (req, res) => {
    const { type = 'donors', period = 'all', city } = req.query;
    const cacheKey = `leaderboard:${type}:${period}:${city || 'all'}`;
    
    try {
        const cached = await cacheGet(cacheKey);
        if (cached && req.query.refresh !== 'true') {
            return res.json(cached);
        }
    } catch (e) {
        // Cache unavailable
    }

    const { startDate } = getDateRange(period);
    let results;

    if (type === 'donors') {
        let dateFilter = '';
        let cityFilter = '';
        let params = [];

        if (period !== 'all') {
            dateFilter = 'AND d.created_at >= ?';
            params.push(startDate);
        }
        if (city) {
            cityFilter = 'AND d.city = ?';
            params.push(city);
        }

        [results] = await pool.query(
            `SELECT 
                u.id, u.name, u.avatar, u.city,
                COUNT(d.id) as donation_count,
                COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as total_kg,
                COUNT(CASE WHEN d.status = 'delivered' THEN 1 END) as delivered_count
             FROM users u
             JOIN donations d ON u.id = d.donor_id
             WHERE u.role = 'donor' ${dateFilter} ${cityFilter}
             GROUP BY u.id, u.name, u.avatar, u.city
             ORDER BY donation_count DESC
             LIMIT 50`,
            params
        );
    } else if (type === 'volunteers') {
        let cityFilter = '';
        let params = [];

        if (city) {
            cityFilter = 'AND v.city = ?';
            params.push(city);
        }

        [results] = await pool.query(
            `SELECT 
                v.id, v.user_id, v.points, v.deliveries_count as donation_count, 
                v.city, u.name, u.avatar
             FROM volunteers v
             JOIN users u ON v.user_id = u.id
             WHERE v.status = 'verified' ${cityFilter}
             ORDER BY v.points DESC
             LIMIT 50`,
            params
        );
    } else if (type === 'ngos') {
        let cityFilter = '';
        let params = [];

        if (city) {
            cityFilter = 'AND city = ?';
            params.push(city);
        }

        [results] = await pool.query(
            `SELECT 
                id, name, city, rating, 
                donations_received as donation_count, 
                volunteers_count
             FROM ngos
             WHERE status = 'verified' ${cityFilter}
             ORDER BY donations_received DESC
             LIMIT 50`,
            params
        );
    }

    const response = { 
        success: true, 
        leaders: results || [], 
        type, 
        period 
    };

    try {
        await cacheSet(cacheKey, response, 300);
    } catch (e) {
        // Cache set failed
    }
    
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