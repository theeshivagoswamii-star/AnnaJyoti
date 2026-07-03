const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

function generateSlug(text) {
    if (!text) return '';
    return text
        .toString()
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^\w\-]+/g, '')
        .replace(/\-\-+/g, '-')
        .replace(/^-+/, '')
        .replace(/-+$/, '');
}

function generateOTP(length = 6) {
    const digits = '0123456789';
    let otp = '';
    for (let i = 0; i < length; i++) {
        otp += digits[Math.floor(Math.random() * 10)];
    }
    return otp;
}

function generateToken(length = 32) {
    return crypto.randomBytes(length).toString('hex');
}

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

function generateUniqueId() {
    return uuidv4();
}

function calculateDistance(lat1, lng1, lat2, lng2) {
    if (!lat1 || !lng1 || !lat2 || !lng2) return null;
    
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;
    
    return Math.round(distance * 10) / 10;
}

function toRad(degrees) {
    return degrees * (Math.PI / 180);
}

function calculateMealsSaved(weightKg) {
    return Math.round(weightKg * 2.5);
}

function calculateCO2Saved(weightKg) {
    return Math.round(weightKg * 1.9 * 10) / 10;
}

function calculateWaterSaved(weightKg) {
    return Math.round(weightKg * 480);
}

function sanitizeOutput(obj) {
    if (!obj) return obj;
    
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
        if (key === 'password' || key === 'token_hash') {
            sanitized[key] = '[REDACTED]';
        } else if (value instanceof Date) {
            sanitized[key] = value.toISOString();
        } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            sanitized[key] = sanitizeOutput(value);
        } else {
            sanitized[key] = value;
        }
    }
    return sanitized;
}

function paginate(query = {}) {
    const page = Math.max(1, parseInt(query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
    const offset = (page - 1) * limit;
    
    return { page, limit, offset };
}

function paginationMeta(total, page, limit) {
    return {
        total: total,
        page: page,
        limit: limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1
    };
}

function buildSearchQuery(search, fields) {
    if (!search || !fields || fields.length === 0) return '';
    
    const searchTerms = search.trim().split(/\s+/);
    const conditions = [];
    
    for (const term of searchTerms) {
        const fieldConditions = fields.map(field => 
            `${field} LIKE '%${term.replace(/'/g, "''")}%'`
        );
        conditions.push(`(${fieldConditions.join(' OR ')})`);
    }
    
    return conditions.join(' AND ');
}

function formatIndianNumber(num) {
    if (!num && num !== 0) return '0';
    
    const numStr = num.toString();
    const lastThree = numStr.substring(numStr.length - 3);
    const otherNumbers = numStr.substring(0, numStr.length - 3);
    
    if (otherNumbers !== '') {
        return otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree;
    }
    return lastThree;
}

function getDateRange(period) {
    const now = new Date();
    let startDate;
    
    switch (period) {
        case 'week':
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            break;
        case 'month':
            startDate = new Date(now.getFullYear(), now.getMonth(), 1);
            break;
        case 'year':
            startDate = new Date(now.getFullYear(), 0, 1);
            break;
        case 'all':
        default:
            startDate = new Date(0);
            break;
    }
    
    return { startDate, endDate: now };
}

function getVolunteerLevel(points) {
    if (points >= 200) return { level: 'tree', name: 'Tree', icon: '🌳', nextLevel: null };
    if (points >= 51) return { level: 'sprout', name: 'Sprout', icon: '🌿', nextLevel: 200 };
    return { level: 'sapling', name: 'Sapling', icon: '🌱', nextLevel: 51 };
}

module.exports = {
    generateSlug,
    generateOTP,
    generateToken,
    hashToken,
    generateUniqueId,
    calculateDistance,
    calculateMealsSaved,
    calculateCO2Saved,
    calculateWaterSaved,
    sanitizeOutput,
    paginate,
    paginationMeta,
    buildSearchQuery,
    formatIndianNumber,
    getDateRange,
    getVolunteerLevel
};