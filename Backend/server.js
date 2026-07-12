require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const morgan = require('morgan');

const { applySecurityMiddleware } = require('./middleware/security');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { connectRedis } = require('./config/redis');
const { initSocket } = require('./config/socket');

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
const BACKEND_URL = process.env.BACKEND_URL || `http://localhost:${PORT}`;

// Raw body parser for payment webhooks (BEFORE json parser)
app.use('/api/payments/razorpay/webhook', express.raw({ type: 'application/json' }));

// Security middleware (CORS, helmet, rate limiting, json parser)
applySecurityMiddleware(app);

// HTTP request logging
app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev'));

// Static files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// API Routes - Order matters: specific before generic
app.use('/api/payments', paymentRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/volunteers', volunteerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/impact', impactRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', miscRoutes);
app.use('/api', apiRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'AnnaJyoti API is running',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        environment: NODE_ENV,
        uptime: Math.floor(process.uptime())
    });
});

// Root endpoint
app.get('/', (req, res) => {
    res.status(200).json({
        name: 'AnnaJyoti API',
        tagline: 'Roshni failao, Seva karo',
        version: '1.0.0',
        docs: `${BACKEND_URL}/api/health`
    });
});

// 404 handler - must be after all routes
app.use(notFoundHandler);

// Global error handler - must be last
app.use(errorHandler);

// Initialize Socket.IO
const io = initSocket(server);

// Start server
async function startServer() {
    try {
        await connectRedis();
        console.log('Redis connected');
    } catch (err) {
        console.warn('Redis unavailable, running without cache');
    }

    server.listen(PORT, () => {
        console.log(`\n🌾 AnnaJyoti API Server Ready`);
        console.log(`   Environment : ${NODE_ENV}`);
        console.log(`   URL         : ${BACKEND_URL}`);
        console.log(`   Health      : ${BACKEND_URL}/api/health\n`);
    });
}

// Graceful shutdown
function shutdown(signal) {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    
    server.close(async () => {
        try {
            const pool = require('./config/database');
            await pool.end();
            console.log('Database connections closed');
        } catch (err) {
            console.error('Error closing database:', err.message);
        }
        process.exit(0);
    });

    setTimeout(() => {
        console.error('Forced shutdown after 10s timeout');
        process.exit(1);
    }, 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err.message);
    if (err.code !== 'EADDRINUSE') process.exit(1);
});

process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Rejection:', reason);
});

startServer();

module.exports = { app, server };
