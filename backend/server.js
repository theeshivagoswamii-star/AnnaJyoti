require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const morgan = require('morgan');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { connectRedis } = require('./config/redis');
const { initSocket } = require('./config/socket');
const StatsSyncJob = require('./jobs/statsSync');

const apiRoutes = require('./routes/api');
const paymentRoutes = require('./routes/payment');
const blogRoutes = require('./routes/blog');
const volunteerRoutes = require('./routes/volunteer');
const notificationRoutes = require('./routes/notification');
const impactRoutes = require('./routes/impact');
const searchRoutes = require('./routes/search');
const adminRoutes = require('./routes/admin');
const miscRoutes = require('./routes/misc');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';

// ============================================
// SECURITY MIDDLEWARE
// ============================================

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://cdn.socket.io"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
            imgSrc: ["'self'", "data:", "https:", "blob:"],
            connectSrc: ["'self'", "ws:", "wss:", "https://cdn.socket.io", "https://annajyoti-1.onrender.com"],
            frameSrc: ["'self'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: []
        }
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// ============================================
// CORS CONFIGURATION (UPDATED FOR annajyoti.com)
// ============================================
const allowedOrigins = [
    'https://www.annajyoti.com',
    'https://annajyoti.com',
    'http://localhost:3000',
    'http://localhost:5000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5000'
];

app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (mobile apps, curl, Postman)
        if (!origin) {
            return callback(null, true);
        }
        
        // Check if origin is allowed
        if (allowedOrigins.includes(origin)) {
            callback(null, true);
        } else if (NODE_ENV === 'development') {
            // Development mein sab allow karo
            callback(null, true);
        } else {
            console.warn(`CORS blocked origin: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
        'Content-Type', 
        'Authorization', 
        'X-Requested-With',
        'Accept',
        'Origin'
    ],
    exposedHeaders: [
        'X-Total-Count', 
        'X-RateLimit-Limit', 
        'X-RateLimit-Remaining'
    ],
    maxAge: 86400 // 24 hours
}));

// ============================================
// COMPRESSION
// ============================================
app.use(compression({
    level: 6,
    threshold: 1024,
    filter: (req, res) => {
        if (req.headers['x-no-compression']) {
            return false;
        }
        return compression.filter(req, res);
    }
}));

// ============================================
// RATE LIMITING
// ============================================
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many requests. Please try again after 15 minutes.'
    }
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: 'Too many authentication attempts. Please try again later.'
    }
});

app.use('/api/', globalLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/otp/send', authLimiter);

// ============================================
// BODY PARSING
// ============================================
app.use(express.json({ 
    limit: '5mb',
    verify: (req, res, buf, encoding) => {
        // Store raw body for webhook verification
        if (req.originalUrl && req.originalUrl.includes('/webhook')) {
            req.rawBody = buf.toString(encoding || 'utf8');
        }
    }
}));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// ============================================
// LOGGING
// ============================================
if (NODE_ENV === 'development') {
    app.use(morgan('dev'));
} else {
    app.use(morgan('combined'));
}

// ============================================
// STATIC FILES
// ============================================
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ============================================
// SECURITY HEADERS
// ============================================
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
    next();
});

// ============================================
// INPUT SANITIZATION
// ============================================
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

// ============================================
// ROUTES
// ============================================
app.use('/api', apiRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/volunteers', volunteerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/impact', impactRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', miscRoutes);

// ============================================
// HEALTH CHECK
// ============================================
app.get('/api/health', (req, res) => {
    const pool = require('./config/database');
    const { isRedisAvailable } = require('./config/redis');
    
    res.json({
        success: true,
        message: 'AnnaJyoti API is running - Roshni failao, Seva karo',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        environment: NODE_ENV,
        uptime: Math.floor(process.uptime()),
        services: {
            database: 'connected',
            redis: isRedisAvailable() ? 'connected' : 'unavailable',
            socketIO: 'running'
        },
        urls: {
            frontend: process.env.FRONTEND_URL || 'https://www.annajyoti.com',
            backend: process.env.BACKEND_URL || 'https://annajyoti-1.onrender.com'
        }
    });
});

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        name: 'AnnaJyoti API',
        tagline: 'Roshni failao, Seva karo',
        version: '1.0.0',
        frontend: 'https://www.annajyoti.com',
        documentation: '/api/health'
    });
});

// ============================================
// ERROR HANDLERS
// ============================================
app.use(notFoundHandler);
app.use(errorHandler);

// ============================================
// SOCKET.IO INITIALIZATION
// ============================================
const io = initSocket(server);

// ============================================
// SERVER START
// ============================================
async function startServer() {
    try {
        await connectRedis();
        
        server.listen(PORT, () => {
            console.log('═══════════════════════════════════════════');
            console.log('  🌾  AnnaJyoti API Server');
            console.log('  "Roshni failao, Seva karo"');
            console.log('═══════════════════════════════════════════');
            console.log(`  Environment : ${NODE_ENV}`);
            console.log(`  Port        : ${PORT}`);
            console.log(`  Backend     : ${process.env.BACKEND_URL || `http://localhost:${PORT}`}`);
            console.log(`  Frontend    : ${process.env.FRONTEND_URL || 'http://localhost:3000'}`);
            console.log(`  Health      : /api/health`);
            console.log(`  Socket.IO   : enabled`);
            console.log('═══════════════════════════════════════════');
            
            // Start stats sync job
            StatsSyncJob.start();
        });

    } catch (error) {
        console.warn('⚠️  Starting in fallback mode:', error.message);
        
        server.listen(PORT, () => {
            console.log('═══════════════════════════════════════════');
            console.log('  🌾  AnnaJyoti API (Fallback Mode)');
            console.log(`  Port: ${PORT}`);
            console.log('═══════════════════════════════════════════');
            
            StatsSyncJob.start();
        });
    }
}

// ============================================
// GRACEFUL SHUTDOWN
// ============================================
function gracefulShutdown(signal) {
    console.log(`\n🛑 ${signal} received. Shutting down gracefully...`);
    
    StatsSyncJob.stop();
    
    server.close(() => {
        console.log('✅ HTTP server closed.');
        
        const pool = require('./config/database');
        pool.end()
            .then(() => {
                console.log('✅ Database connections closed.');
                process.exit(0);
            })
            .catch((err) => {
                console.error('❌ Error closing database:', err.message);
                process.exit(1);
            });
    });

    setTimeout(() => {
        console.error('❌ Forced shutdown after timeout.');
        process.exit(1);
    }, 15000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (error) => {
    console.error('❌ Uncaught Exception:', error);
    if (error.code !== 'EADDRINUSE') {
        process.exit(1);
    }
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});

startServer();

module.exports = { app, server };