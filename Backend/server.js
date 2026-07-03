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

applySecurityMiddleware(app);

if (NODE_ENV === 'development') {
    app.use(morgan('dev'));
} else {
    app.use(morgan('combined'));
}

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api', apiRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/blog', blogRoutes);
app.use('/api/volunteers', volunteerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/impact', impactRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', miscRoutes);

app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'AnnaJyoti API is running',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        environment: NODE_ENV,
        uptime: process.uptime()
    });
});

app.get('/', (req, res) => {
    res.json({
        name: 'AnnaJyoti API',
        tagline: 'Roshni failao, Seva karo',
        version: '1.0.0',
        documentation: '/api/health',
        endpoints: {
            auth: '/api/auth',
            donations: '/api/donations',
            ngos: '/api/ngos',
            volunteers: '/api/volunteers',
            payments: '/api/payments',
            blog: '/api/blog',
            stories: '/api/stories',
            impact: '/api/impact',
            search: '/api/search',
            admin: '/api/admin',
            notifications: '/api/notifications'
        }
    });
});

app.use(notFoundHandler);

app.use(errorHandler);

const io = initSocket(server);

async function startServer() {
    try {
        await connectRedis();

        server.listen(PORT, () => {
            console.log('============================================');
            console.log('  🌾  AnnaJyoti API Server');
            console.log('  "Roshni failao, Seva karo"');
            console.log('============================================');
            console.log(`  Environment : ${NODE_ENV}`);
            console.log(`  Port        : ${PORT}`);
            console.log(`  URL         : http://localhost:${PORT}`);
            console.log(`  API         : http://localhost:${PORT}/api`);
            console.log(`  Health      : http://localhost:${PORT}/api/health`);
            console.log(`  Socket.IO   : enabled`);
            console.log('============================================');
        });

    } catch (error) {
        console.error('Failed to start server:', error.message);
        
        server.listen(PORT, () => {
            console.log('============================================');
            console.log('  🌾  AnnaJyoti API Server (Fallback Mode)');
            console.log('============================================');
            console.log(`  Port        : ${PORT}`);
            console.log(`  Redis       : unavailable (running without cache)`);
            console.log('============================================');
        });
    }
}

function gracefulShutdown(signal) {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    
    server.close(() => {
        console.log('HTTP server closed.');
        
        const pool = require('./config/database');
        pool.end()
            .then(() => {
                console.log('Database connections closed.');
                process.exit(0);
            })
            .catch((err) => {
                console.error('Error closing database:', err.message);
                process.exit(1);
            });
    });

    setTimeout(() => {
        console.error('Forced shutdown after timeout.');
        process.exit(1);
    }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('uncaughtException', (error) => {
    console.error('Uncaught Exception:', error);
    if (error.code !== 'EADDRINUSE') {
        process.exit(1);
    }
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

startServer();

module.exports = { app, server };