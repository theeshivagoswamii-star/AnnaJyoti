const StatsService = require('../services/statsService');

class StatsSyncJob {

    static INTERVAL_MS = 5 * 60 * 1000;

    static isRunning = false;
    static intervalId = null;

    static start() {
        if (this.isRunning) {
            console.log('Stats sync job already running');
            return;
        }

        console.log('📊 Starting stats sync job (every 5 minutes)');
        this.isRunning = true;

        this.sync();

        this.intervalId = setInterval(() => {
            this.sync();
        }, this.INTERVAL_MS);
    }

    static stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        this.isRunning = false;
        console.log('Stats sync job stopped');
    }

    static async sync() {
        try {
            console.log('🔄 Syncing stats...');
            
            const stats = await StatsService.getOverviewStats(true);
            
            await StatsService.broadcastStatsUpdate();
            
            console.log(`✅ Stats synced: ${stats.mealsSaved} meals, ${stats.verifiedNgos} NGOs, ${stats.activeVolunteers} volunteers`);
            
        } catch (error) {
            console.error('Stats sync failed:', error.message);
        }
    }
}

module.exports = StatsSyncJob;