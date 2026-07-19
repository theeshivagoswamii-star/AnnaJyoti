const pool = require('../config/database');

class MatchingService {

    static toRad(degrees) {
        return degrees * (Math.PI / 180);
    }

    static haversineDistance(lat1, lng1, lat2, lng2) {
        if (!lat1 || !lng1 || !lat2 || !lng2) return Infinity;
        
        const R = 6371;
        const dLat = this.toRad(lat2 - lat1);
        const dLng = this.toRad(lng2 - lng1);
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
                  Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        
        return Math.round(R * c * 10) / 10;
    }

    static getCurrentTimeSlot() {
        const hour = new Date().getHours();
        const day = new Date().getDay();
        const isWeekend = day === 0 || day === 6;
        const prefix = isWeekend ? 'weekend' : 'weekday';
        
        if (hour >= 6 && hour < 12) return `${prefix}_morning`;
        if (hour >= 12 && hour < 17) return `${prefix}_afternoon`;
        return `${prefix}_evening`;
    }

    static async findNearbyNGOs(donationLat, donationLng, city, donationCategory = null) {
        try {
            let query = `
                SELECT n.*, u.name as coordinator_name, u.email as coordinator_email,
                       u.id as coordinator_user_id
                FROM ngos n
                JOIN users u ON n.coordinator_id = u.id
                WHERE n.status = 'verified' AND n.city = ?
            `;
            const params = [city];

            if (donationCategory) {
                const foodCategories = ['food_home', 'food_restaurant', 'food_event', 'food_wedding'];
                if (foodCategories.includes(donationCategory)) {
                    query += ` AND JSON_CONTAINS(n.focus_areas, '"Food Distribution"')`;
                }
            }

            const [ngos] = await pool.query(query, params);

            const ngosWithDistance = ngos.map(ngo => ({
                ...ngo,
                distance: donationLat && donationLng 
                    ? this.haversineDistance(donationLat, donationLng, 26.8467, 80.9462)
                    : 5
            }));

            const withinRadius = ngosWithDistance.filter(
                ngo => ngo.distance <= (ngo.service_radius || 20)
            );

            withinRadius.sort((a, b) => {
                const scoreA = (a.rating * 0.7) + (Math.max(0, 1 - a.distance / 30) * 0.3);
                const scoreB = (b.rating * 0.7) + (Math.max(0, 1 - b.distance / 30) * 0.3);
                return scoreB - scoreA;
            });

            return withinRadius;
        } catch (error) {
            console.error('NGO matching error:', error.message);
            return [];
        }
    }

    static async findBestVolunteer(pickupLat, pickupLng, city, scheduledTime = null) {
        try {
            const timeSlot = scheduledTime 
                ? this.getTimeSlotFromDate(new Date(scheduledTime))
                : this.getCurrentTimeSlot();

            const [volunteers] = await pool.query(`
                SELECT v.*, u.name, u.email as user_email,
                       COUNT(p.id) as activePickupCount
                FROM volunteers v
                JOIN users u ON v.user_id = u.id
                LEFT JOIN pickups p ON v.id = p.volunteer_id 
                    AND p.status IN ('assigned', 'in_transit')
                WHERE v.status = 'verified' AND v.city = ?
                GROUP BY v.id, u.name, u.email
            `, [city]);

            const availableVolunteers = volunteers.filter(v => {
                if (!v.availability) return true;
                const availability = typeof v.availability === 'string' 
                    ? JSON.parse(v.availability) 
                    : v.availability;
                return availability.includes(timeSlot);
            });

            if (availableVolunteers.length === 0) {
                return volunteers.length > 0 ? volunteers[0] : null;
            }

            const scored = availableVolunteers.map(v => {
                const distance = pickupLat && pickupLng && v.current_lat && v.current_lng
                    ? this.haversineDistance(pickupLat, pickupLng, v.current_lat, v.current_lng)
                    : 5;

                const distanceScore = Math.max(0, 100 - (distance * 5));
                const experienceScore = Math.min(v.deliveries_count || 0, 100);
                const loadScore = Math.max(0, 100 - ((v.activePickupCount || 0) * 25));
                const totalScore = (distanceScore * 0.4) + (experienceScore * 0.3) + (loadScore * 0.3);

                return { ...v, distance, score: totalScore, distanceScore, experienceScore, loadScore };
            });

            scored.sort((a, b) => b.score - a.score);
            return scored[0];
        } catch (error) {
            console.error('Volunteer matching error:', error.message);
            return null;
        }
    }

    static getTimeSlotFromDate(date) {
        const hour = date.getHours();
        const day = date.getDay();
        const isWeekend = day === 0 || day === 6;
        const prefix = isWeekend ? 'weekend' : 'weekday';
        
        if (hour >= 6 && hour < 12) return `${prefix}_morning`;
        if (hour >= 12 && hour < 17) return `${prefix}_afternoon`;
        return `${prefix}_evening`;
    }

    static async autoAssignVolunteer(donationId, ngoId, pickupLat, pickupLng, city) {
        try {
            const bestVolunteer = await this.findBestVolunteer(pickupLat, pickupLng, city);
            
            if (bestVolunteer) {
                const [result] = await pool.query(`
                    INSERT INTO pickups (donation_id, ngo_id, volunteer_id, status, scheduled_at, assigned_at)
                    VALUES (?, ?, ?, 'assigned', DATE_ADD(NOW(), INTERVAL 1 HOUR), NOW())
                `, [donationId, ngoId, bestVolunteer.id]);

                return {
                    success: true,
                    pickupId: result.insertId,
                    volunteer: {
                        id: bestVolunteer.id,
                        name: bestVolunteer.name,
                        distance: bestVolunteer.distance,
                        score: bestVolunteer.score
                    }
                };
            }

            const [result] = await pool.query(`
                INSERT INTO pickups (donation_id, ngo_id, status)
                VALUES (?, ?, 'pending')
            `, [donationId, ngoId]);

            return {
                success: true,
                pickupId: result.insertId,
                volunteer: null,
                message: 'No volunteer available. Pickup created as pending.'
            };
        } catch (error) {
            console.error('Auto-assign error:', error.message);
            return { success: false, error: error.message };
        }
    }
}

module.exports = MatchingService;