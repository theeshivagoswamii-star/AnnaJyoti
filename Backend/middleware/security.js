cd annajyoti

cat > backend/middleware/security.js << 'ENDOFFILE'
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
require('dotenv').config();

function applySecurityMiddleware(app) {
    // Helmet - Simplified
    app.use(helmet({
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
        crossOriginResourcePolicy: { policy: "cross-origin" }
    }));

    // ============================================
    // CORS - Foolproof with hardcoded fallback
    // ============================================
    const defaultOrigins = [
        'https://www.annajyoti.com',
        'https://annajyoti.com',
        'http://localhost:3000',
        'http://localhost:5000'
    ];

    let allowedOrigins = defaultOrigins;

    if (process.env.CORS_ORIGINS) {
        const envOrigins = process.env.CORS_ORIGINS
            .split(',')
            .map(o => o.trim())
            .filter(o => o.length > 0);
        
        if (envOrigins.length > 0) {
            allowedOrigins = envOrigins;
        }
    }

    console.log('CORS Allowed Origins:', allowedOrigins);

    app.use(cors({
        origin: function (origin, callback) {
            if (!origin) return callback(null, true);
            
            if (allowedOrigins.includes(origin) || process.env.NODE_ENV === 'development') {
                return callback(null, true);
            }
            
            // Log but allow (change callback to block later if needed)
            console.warn('CORS: Unlisted origin:', origin);
            return callback(null, true);
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
        exposedHeaders: ['X-Total-Count']
    }));

    // Handle preflight
    app.options('*', (req, res) => {
        res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
        res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept');
        res.header('Access-Control-Allow-Credentials', 'true');
        res.sendStatus(200);
    });

    // Compression
    app.use(compression());

    // Rate Limiting
    const globalLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 200,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, message: 'Too many requests.' }
    });
    app.use('/api/', globalLimiter);

    // Body parser
    const express = require('express');
    app.use(express.json({ limit: '5mb' }));
    app.use(express.urlencoded({ extended: true, limit: '5mb' }));

    // Sanitize
    app.use((req, res, next) => {
        if (req.body && typeof req.body === 'object') {
            Object.keys(req.body).forEach(key => {
                if (typeof req.body[key] === 'string') {
                    req.body[key] = req.body[key].trim();
                }
            });
        }
        next();
    });

    // Security headers
    app.use((req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('X-XSS-Protection', '1; mode=block');
        next();
    });

    console.log('✅ Security middleware applied');
}

module.exports = { applySecurityMiddleware };
ENDOFFILE

echo "✅ security.js updated with foolproof CORS"

# Git push
git add backend/middleware/security.js
git commit -m "Fix CORS: add hardcoded fallback origins, remove blocking"
git push origin main

echo ""
echo "✅ Done! Render redeploy hoga."
