const pool = require('../config/database');
const { getIO, sendToUser, sendToDonationRoom, sendToPickupRoom } = require('../config/socket');
const StatsService = require('./statsService');

class TrackingService {

    static STATUS_FLOW = {
        'available': ['claimed'],
        'claimed': ['in_transit', 'cancelled'],
        'in_transit': ['picked_up', 'cancelled'],
        'picked_up': ['delivered', 'cancelled'],
        'delivered': [],
        'cancelled': []
    };

    static async updateDonationStatus(donationId, newStatus, metadata = {}) {
        const connection = await pool.getConnection();
        
        try {
            await connection.beginTransaction();

            const [donations] = await connection.query(
                'SELECT * FROM donations WHERE id = ? FOR UPDATE',
                [donationId]
            );

            if (donations.length === 0) {
                throw new Error('Donation not found');
            }

            const donation = donations[0];
            const currentStatus = donation.status;

            const allowedTransitions = this.STATUS_FLOW[currentStatus] || [];
            if (!allowedTransitions.includes(newStatus)) {
                throw new Error(`Invalid status transition: ${currentStatus} → ${newStatus}`);
            }

            const updates = ['status = ?'];
            const values = [newStatus];

            switch (newStatus) {
                case 'claimed':
                    updates.push('claimed_at = NOW()');
                    break;
                case 'in_transit':
                    break;
                case 'delivered':
                    updates.push('delivered_at = NOW()');
                    break;
                case 'cancelled':
                    break;
            }

            values.push(donationId);
            await connection.query(
                `UPDATE donations SET ${updates.join(', ')} WHERE id = ?`,
                values
            );

            await this.createStatusLog(connection, donationId, currentStatus, newStatus, metadata);

            await connection.commit();

            await this.broadcastStatusUpdate(donation, newStatus, metadata);

            await this.handlePostStatusActions(donation, newStatus);

            return { success: true, previousStatus: currentStatus, newStatus };

        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async createStatusLog(connection, donationId, fromStatus, toStatus, metadata) {
        await connection.query(`
            INSERT INTO audit_logs (action, target_type, target_id, details, created_at)
            VALUES ('donation_status_changed', 'donation', ?, ?, NOW())
        `, [donationId, JSON.stringify({ from: fromStatus, to: toStatus, ...metadata })]);
    }

    static async broadcastStatusUpdate(donation, newStatus, metadata) {
        const io = getIO();

        sendToDonationRoom(donation.id, 'donation:status_changed', {
            donationId: donation.id,
            title: donation.title,
            previousStatus: donation.status,
            newStatus: newStatus,
            timestamp: new Date().toISOString(),
            ...metadata
        });

        sendToUser(donation.donor_id, 'notification', {
            type: 'donation_update',
            title: this.getStatusTitle(newStatus),
            body: this.getStatusMessage(newStatus, donation.title),
            link: `/donation-detail.html?id=${donation.id}`,
            data: { donationId: donation.id, status: newStatus }
        });
    }

    static async handlePostStatusActions(donation, newStatus) {
        switch (newStatus) {
            case 'delivered':
                await this.handleDeliveryComplete(donation);
                break;
            case 'cancelled':
                await this.handleCancellation(donation);
                break;
        }
    }

    static async handleDeliveryComplete(donation) {
        const impact = await StatsService.calculateImpact(
            donation.weight_kg || 0,
            donation.serving_size
        );

        await StatsService.invalidateAllCaches();
        await StatsService.invalidateDonorCache(donation.donor_id);
        await StatsService.broadcastStatsUpdate();
        await StatsService.broadcastDonorUpdate(donation.donor_id);

        const [ngoResult] = await pool.query(
            'UPDATE ngos SET donations_received = donations_received + 1 WHERE id = ?',
            [donation.ngo_id]
        );

        const [claims] = await pool.query(
            'SELECT ngo_id FROM donation_claims WHERE donation_id = ? AND status = ?',
            [donation.id, 'accepted']
        );

        if (claims.length > 0) {
            await StatsService.invalidateNgoCache(claims[0].ngo_id);
        }

        sendToUser(donation.donor_id, 'notification', {
            type: 'impact_summary',
            title: '🎉 Impact Created!',
            body: `Your donation saved ${impact.mealsSaved} meals, prevented ${impact.co2Saved}kg CO₂, and saved ${impact.waterSaved}L water!`,
            link: `/impact.html`,
            data: { donationId: donation.id, impact }
        });
    }

    static async handleCancellation(donation) {
        await pool.query(
            'UPDATE donation_claims SET status = ? WHERE donation_id = ? AND status = ?',
            ['cancelled', donation.id, 'accepted']
        );

        await pool.query(
            'UPDATE pickups SET status = ? WHERE donation_id = ? AND status != ?',
            ['cancelled', donation.id, 'delivered']
        );

        await StatsService.invalidateAllCaches();
        await StatsService.broadcastStatsUpdate();
    }

    static async updatePickupStatus(pickupId, newStatus, locationData = null) {
        const [pickups] = await pool.query('SELECT * FROM pickups WHERE id = ?', [pickupId]);
        
        if (pickups.length === 0) {
            throw new Error('Pickup not found');
        }

        const pickup = pickups[0];
        const updates = ['status = ?'];
        const values = [newStatus];

        if (newStatus === 'delivered') {
            updates.push('delivered_at = NOW()');
            
            await this.updateDonationStatus(pickup.donation_id, 'delivered', {
                pickupId: pickupId,
                volunteerId: pickup.volunteer_id
            });

            if (pickup.volunteer_id) {
                await this.awardVolunteerPoints(pickup.volunteer_id, pickupId, pickup.donation_id);
            }
        }

        if (locationData && locationData.lat && locationData.lng) {
            updates.push('current_lat = ?, current_lng = ?');
            values.push(locationData.lat, locationData.lng);
        }

        values.push(pickupId);
        await pool.query(`UPDATE pickups SET ${updates.join(', ')} WHERE id = ?`, values);

        sendToPickupRoom(pickupId, 'pickup:status_changed', {
            pickupId: pickupId,
            donationId: pickup.donation_id,
            status: newStatus,
            location: locationData,
            timestamp: new Date().toISOString()
        });

        return { success: true, pickupId, status: newStatus };
    }

    static async awardVolunteerPoints(volunteerId, pickupId, donationId) {
        const basePoints = 10;
        const [donation] = await pool.query(
            'SELECT weight_kg, is_urgent FROM donations WHERE id = ?',
            [donationId]
        );

        let bonusPoints = 0;
        if (donation.length > 0) {
            if (donation[0].is_urgent) bonusPoints += 5;
            if (donation[0].weight_kg > 10) bonusPoints += 5;
        }

        const totalPoints = basePoints + bonusPoints;

        await pool.query(
            'UPDATE volunteers SET points = points + ?, deliveries_count = deliveries_count + 1 WHERE id = ?',
            [totalPoints, volunteerId]
        );

        await pool.query(
            'INSERT INTO volunteer_points_log (volunteer_id, points, reason, pickup_id) VALUES (?, ?, ?, ?)',
            [volunteerId, totalPoints, `Delivery completed (${basePoints} base + ${bonusPoints} bonus)`, pickupId]
        );

        await StatsService.invalidateVolunteerCache(volunteerId);

        const [volunteer] = await pool.query(
            'SELECT v.*, u.name, u.id as user_id FROM volunteers v JOIN users u ON v.user_id = u.id WHERE v.id = ?',
            [volunteerId]
        );

        if (volunteer.length > 0) {
            const levelInfo = StatsService.getVolunteerLevel(volunteer[0].points);
            
            sendToUser(volunteer[0].user_id, 'notification', {
                type: 'points_earned',
                title: '⭐ Points Earned!',
                body: `You earned ${totalPoints} points for this delivery! Current level: ${levelInfo.icon} ${levelInfo.name}`,
                data: { points: totalPoints, totalPoints: volunteer[0].points, level: levelInfo }
            });
        }
    }

    static getStatusTitle(status) {
        const titles = {
            'claimed': '📋 Donation Claimed',
            'in_transit': '🚚 Pickup in Progress',
            'picked_up': '📦 Item Picked Up',
            'delivered': '✅ Delivery Complete!',
            'cancelled': '❌ Donation Cancelled'
        };
        return titles[status] || 'Status Updated';
    }

    static getStatusMessage(status, donationTitle) {
        const messages = {
            'claimed': `An NGO has claimed your donation: "${donationTitle}"`,
            'in_transit': `A volunteer is on the way to pick up: "${donationTitle}"`,
            'picked_up': `Your donation has been picked up: "${donationTitle}"`,
            'delivered': `Your donation "${donationTitle}" has been delivered! Thank you! 🎉`,
            'cancelled': `Your donation "${donationTitle}" has been cancelled.`
        };
        return messages[status] || `Status updated for: "${donationTitle}"`;
    }
}

module.exports = TrackingService;