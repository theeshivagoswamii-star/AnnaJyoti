const { createClient } = require('redis');
require('dotenv').config();

let redisClient = null;
let isRedisConnected = false;

async function connectRedis() {
    try {
        redisClient = createClient({
            url: process.env.REDIS_URL || 'redis://localhost:6379',
            password: process.env.REDIS_PASSWORD || undefined,
            socket: {
                reconnectStrategy: (retries) => {
                    if (retries > 3) {
                        console.warn('⚠️ Redis connection failed after 3 retries. Continuing without cache.');
                        return false;
                    }
                    return Math.min(retries * 100, 3000);
                }
            }
        });

        redisClient.on('error', (err) => {
            console.warn('⚠️ Redis error:', err.message);
            isRedisConnected = false;
        });

        redisClient.on('connect', () => {
            console.log('✅ Redis connected successfully');
            isRedisConnected = true;
        });

        await redisClient.connect();
        
    } catch (error) {
        console.warn('⚠️ Redis not available. Running without cache:', error.message);
        isRedisConnected = false;
        redisClient = null;
    }
}

function getRedisClient() {
    return redisClient;
}

function isRedisAvailable() {
    return isRedisConnected && redisClient !== null && redisClient.isOpen;
}

async function cacheGet(key) {
    if (!isRedisAvailable()) return null;
    try {
        const data = await redisClient.get(key);
        return data ? JSON.parse(data) : null;
    } catch (error) {
        return null;
    }
}

async function cacheSet(key, value, ttl = 300) {
    if (!isRedisAvailable()) return;
    try {
        await redisClient.setEx(key, ttl, JSON.stringify(value));
    } catch (error) {
        // Silent fail - cache is optional
    }
}

async function cacheDel(key) {
    if (!isRedisAvailable()) return;
    try {
        await redisClient.del(key);
    } catch (error) {
        // Silent fail
    }
}

module.exports = {
    connectRedis,
    getRedisClient,
    isRedisAvailable,
    cacheGet,
    cacheSet,
    cacheDel
};