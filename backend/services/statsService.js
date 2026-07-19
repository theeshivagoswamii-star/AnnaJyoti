const pool = require('../config/database');
const { cacheGet, cacheSet, cacheDel, isRedisAvailable } = require('../config/redis');
const { getIO } = require('../config/socket');

class StatsService {
    
    static CACHE_KEYS = {
        OVERVIEW: 'stats:overview',
        DONOR: (id) => `stats:donor:${id}`,
        NGO: (id) => `stats:ngo:${id}`,
        VOLUNTEER: (id) => `stats:volunteer:${id}`,
        CITY_RANKINGS: 'stats:cities',
        ENVIRONMENTAL: 'stats:environmental'
    };

    static async getOverviewStats(forceRefresh = false) {
        if (!forceRefresh) {
            const cached = await cacheGet(this.CACHE_KEYS.OVERVIEW);
            if (cached) return cached;
        }

        const [donationStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalDonations,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as deliveredDonations,
                COUNT(CASE WHEN status IN ('claimed', 'in_transit') THEN 1 END) as activeDonations,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as totalKgRescued,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as totalServings
            FROM donations
            WHERE status != 'cancelled'
        `);

        const [userStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalUsers,
                COUNT(CASE WHEN role = 'donor' THEN 1 END) as donors,
                COUNT(CASE WHEN role = 'volunteer' THEN 1 END) as volunteers
            FROM users WHERE status = 'active'
        `);

        const [ngoStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalNgos,
                COUNT(CASE WHEN status = 'verified' THEN 1 END) as verifiedNgos,
                COUNT(CASE WHEN status = 'pending' THEN 1 END) as pendingNgos
            FROM ngos
        `);

        const [cityStats] = await pool.query(`
            SELECT COUNT(DISTINCT city) as totalCities 
            FROM ngos WHERE status = 'verified'
        `);

        const [volunteerStats] = await pool.query(`
            SELECT COUNT(*) as activeVolunteers 
            FROM volunteers WHERE status = 'verified'
        `);

        const totalKg = donationStats[0].totalKgRescued || 0;
        const totalServings = donationStats[0].totalServings || 0;
        const mealsSaved = totalServings > 0 ? totalServings : Math.round(totalKg * 2.5);

        const stats = {
            totalDonations: donationStats[0].totalDonations,
            deliveredDonations: donationStats[0].deliveredDonations,
            activeDonations: donationStats[0].activeDonations,
            mealsSaved: mealsSaved,
            kgRescued: Math.round(totalKg),
            co2Saved: Math.round(totalKg * 1.9 * 10) / 10,
            waterSaved: Math.round(totalKg * 480),
            verifiedNgos: ngoStats[0].verifiedNgos,
            totalNgos: ngoStats[0].totalNgos,
            activeVolunteers: volunteerStats[0].activeVolunteers,
            totalDonors: userStats[0].donors,
            citiesCovered: cityStats[0].totalCities,
            totalUsers: userStats[0].totalUsers,
            updatedAt: new Date().toISOString()
        };

        await cacheSet(this.CACHE_KEYS.OVERVIEW, stats, 300);
        return stats;
    }

    static async getDonorStats(donorId, forceRefresh = false) {
        const cacheKey = this.CACHE_KEYS.DONOR(donorId);
        
        if (!forceRefresh) {
            const cached = await cacheGet(cacheKey);
            if (cached) return cached;
        }

        const [stats] = await pool.query(`
            SELECT 
                COUNT(*) as totalDonations,
                COUNT(CASE WHEN status = 'delivered' THEN 1 END) as delivered,
                COUNT(CASE WHEN status IN ('claimed', 'in_transit') THEN 1 END) as inProgress,
                COUNT(CASE WHEN status = 'available' THEN 1 END) as available,
                COUNT(CASE WHEN status = 'cancelled' THEN 1 END) as cancelled,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN weight_kg END), 0) as totalKg,
                COALESCE(SUM(CASE WHEN status = 'delivered' THEN serving_size END), 0) as totalServings,
                COUNT(CASE WHEN is_urgent = TRUE THEN 1 END) as urgentDonations
            FROM donations
            WHERE donor_id = ?
        `, [donorId]);

        const s = stats[0];
        const totalKg = s.totalKg || 0;

        const [recentDonations] = await pool.query(`
            SELECT d.*, 
                   COALESCE(n.name, '') as claimedNgoName,
                   COALESCE(v.name, '') as volunteerName
            FROM donations d
            LEFT JOIN donation_claims dc ON d.id = dc.donation_id AND dc.status = 'accepted'
            LEFT JOIN ngos n ON dc.ngo_id = n.id
            LEFT JOIN pickups p ON d.id = p.donation_id
            LEFT JOIN users v ON p.volunteer_id = v.id
            WHERE d.donor_id = ?
            ORDER BY d.created_at DESC
            LIMIT 10
        `, [donorId]);

        const [topNgos] = await pool.query(`
            SELECT n.id, n.name, n.city, n.rating, COUNT(*) as claimCount
            FROM donation_claims dc
            JOIN ngos n ON dc.ngo_id = n.id
            JOIN donations d ON dc.donation_id = d.id
            WHERE d.donor_id = ? AND dc.status = 'accepted'
            GROUP BY n.id, n.name, n.city, n.rating
            ORDER BY claimCount DESC
            LIMIT 5
        `, [donorId]);

        const donorStats = {
            totalDonations: s.totalDonations,
            delivered: s.delivered,
            inProgress: s.inProgress,
            available: s.available,
            cancelled: s.cancelled,
            urgentDonations: s.urgentDonations,
            mealsSaved: s.totalServings > 0 ? s.totalServings : Math.round(totalKg * 2.5),
            kgRescued: Math.round(totalKg),
            co2Saved: Math.round(totalKg * 1.9 * 10) / 10,
            waterSaved: Math.round(totalKg * 480),
            peopleServed: Math.round((s.totalServings || totalKg * 2.5) * 1.1),
            recentDonations,
            topNgos,
            updatedAt: new Date().toISOString()
        };

        await cacheSet(cacheKey, donorStats, 120);
        return donorStats;
    }

    static async getNgoStats(ngoId, forceRefresh = false) {
        const cacheKey = this.CACHE_KEYS.NGO(ngoId);
        
        if (!forceRefresh) {
            const cached = await cacheGet(cacheKey);
            if (cached) return cached;
        }

        const [stats] = await pool.query(`
            SELECT 
                COUNT(DISTINCT dc.id) as totalClaimed,
                COUNT(DISTINCT CASE WHEN d.status = 'delivered' THEN d.id END) as totalDelivered,
                COUNT(DISTINCT CASE WHEN d.status IN ('claimed', 'in_transit') THEN d.id END) as activePickups,
                COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.weight_kg END), 0) as totalKgReceived,
                COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.serving_size END), 0) as totalServings
            FROM donation_claims dc
            JOIN donations d ON dc.donation_id = d.id
            WHERE dc.ngo_id = ? AND dc.status = 'accepted'
        `, [ngoId]);

        const s = stats[0];
        const totalKg = s.totalKgReceived || 0;

        const [ngoInfo] = await pool.query(`
            SELECT name, rating, donations_received, volunteers_count, city, focus_areas
            FROM ngos WHERE id = ?
        `, [ngoId]);

        const ngoStats = {
            ...ngoInfo[0],
            totalClaimed: s.totalClaimed,
            totalDelivered: s.totalDelivered,
            activePickups: s.activePickups,
            kgReceived: Math.round(totalKg),
            mealsProvided: s.totalServings > 0 ? s.totalServings : Math.round(totalKg * 2.5),
            peopleServed: Math.round((s.totalServings || totalKg * 2.5) * 1.2),
            co2Prevented: Math.round(totalKg * 1.9 * 10) / 10,
            updatedAt: new Date().toISOString()
        };

        await cacheSet(cacheKey, ngoStats, 120);
        return ngoStats;
    }

    static async getVolunteerStats(volunteerId, forceRefresh = false) {
        const cacheKey = this.CACHE_KEYS.VOLUNTEER(volunteerId);
        
        if (!forceRefresh) {
            const cached = await cacheGet(cacheKey);
            if (cached) return cached;
        }

        const [volunteer] = await pool.query(`
            SELECT v.*, u.name, u.avatar, u.email
            FROM volunteers v
            JOIN users u ON v.user_id = u.id
            WHERE v.id = ?
        `, [volunteerId]);

        if (volunteer.length === 0) return null;

        const v = volunteer[0];

        const [deliveryStats] = await pool.query(`
            SELECT 
                COUNT(*) as totalDeliveries,
                COUNT(CASE WHEN MONTH(delivered_at) = MONTH(CURRENT_DATE()) 
                    AND YEAR(delivered_at) = YEAR(CURRENT_DATE()) THEN 1 END) as monthlyDeliveries,
                COALESCE(SUM(d.weight_kg), 0) as totalKgDelivered
            FROM pickups p
            JOIN donations d ON p.donation_id = d.id
            WHERE p.volunteer_id = ? AND p.status = 'delivered'
        `, [volunteerId]);

        const [activePickups] = await pool.query(`
            SELECT COUNT(*) as count
            FROM pickups
            WHERE volunteer_id = ? AND status IN ('assigned', 'in_transit')
        `, [volunteerId]);

        const [rankResult] = await pool.query(`
            SELECT COUNT(*) + 1 as rank
            FROM volunteers
            WHERE points > ? AND status = 'verified'
        `, [v.points]);

        const levelInfo = this.getVolunteerLevel(v.points);

        const volStats = {
            id: v.id,
            name: v.name,
            avatar: v.avatar,
            city: v.city,
            totalDeliveries: v.deliveries_count,
            monthlyDeliveries: deliveryStats[0].monthlyDeliveries,
            kgDelivered: Math.round(deliveryStats[0].totalKgDelivered),
            activePickups: activePickups[0].count,
            points: v.points,
            rank: rankResult[0].rank,
            level: levelInfo,
            vehicleType: v.vehicle_type,
            joinedAt: v.created_at,
            updatedAt: new Date().toISOString()
        };

        await cacheSet(cacheKey, volStats, 120);
        return volStats;
    }

    static getVolunteerLevel(points) {
        if (points >= 500) return { level: 'oak', name: 'Oak Tree', icon: '🌳', color: '#1A3A2A', nextLevel: null, minPoints: 500 };
        if (points >= 200) return { level: 'tree', name: 'Tree', icon: '🌲', color: '#2D6A4F', nextLevel: 500, minPoints: 200 };
        if (points >= 100) return { level: 'sprout', name: 'Sprout', icon: '🌿', color: '#52B788', nextLevel: 200, minPoints: 100 };
        if (points >= 50) return { level: 'seedling', name: 'Seedling', icon: '🌱', color: '#8FAE60', nextLevel: 100, minPoints: 50 };
        return { level: 'seed', name: 'Seed', icon: '🌰', color: '#C8B870', nextLevel: 50, minPoints: 0 };
    }

    static async calculateImpact(weightKg, servingSize = null) {
        const meals = servingSize || Math.round(weightKg * 2.5);
        return {
            mealsSaved: meals,
            kgRescued: Math.round(weightKg * 10) / 10,
            co2Saved: Math.round(weightKg * 1.9 * 10) / 10,
            waterSaved: Math.round(weightKg * 480),
            landfillDiverted: Math.round(weightKg * 0.65 * 10) / 10,
            peopleServed: Math.round(meals * 1.1)
        };
    }

    static async invalidateAllCaches() {
        const keys = [
            this.CACHE_KEYS.OVERVIEW,
            this.CACHE_KEYS.CITY_RANKINGS,
            this.CACHE_KEYS.ENVIRONMENTAL
        ];
        
        for (const key of keys) {
            await cacheDel(key);
        }
    }

    static async invalidateDonorCache(donorId) {
        await cacheDel(this.CACHE_KEYS.DONOR(donorId));
    }

    static async invalidateNgoCache(ngoId) {
        await cacheDel(this.CACHE_KEYS.NGO(ngoId));
    }

    static async invalidateVolunteerCache(volunteerId) {
        await cacheDel(this.CACHE_KEYS.VOLUNTEER(volunteerId));
    }

    static async broadcastStatsUpdate() {
        try {
            const stats = await this.getOverviewStats(true);
            const io = getIO();
            io.emit('stats:updated', stats);
            console.log('📊 Stats broadcasted to all clients');
        } catch (error) {
            console.error('Stats broadcast failed:', error.message);
        }
    }

    static async broadcastDonorUpdate(donorId) {
        try {
            const stats = await this.getDonorStats(donorId, true);
            const io = getIO();
            io.to(`user:${donorId}`).emit('dashboard:updated', stats);
            console.log(`📊 Donor ${donorId} dashboard updated`);
        } catch (error) {
            console.error('Donor update broadcast failed:', error.message);
        }
    }
}

module.exports = StatsService;