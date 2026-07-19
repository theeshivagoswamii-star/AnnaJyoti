const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'your_jwt_secret_here';

function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        
        if (!authHeader) {
            return res.status(401).json({
                success: false,
                message: 'Access denied. No token provided.'
            });
        }

        const parts = authHeader.split(' ');
        
        if (parts.length !== 2 || parts[0] !== 'Bearer') {
            return res.status(401).json({
                success: false,
                message: 'Invalid token format. Use: Bearer <token>'
            });
        }

        const token = parts[1];

        const decoded = jwt.verify(token, JWT_SECRET);
        
        req.user = {
            id: decoded.userId || decoded.id,
            email: decoded.email,
            role: decoded.role,
            name: decoded.name
        };

        next();
        
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                message: 'Token expired. Please refresh your token.',
                code: 'TOKEN_EXPIRED'
            });
        }
        
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({
                success: false,
                message: 'Invalid token.',
                code: 'INVALID_TOKEN'
            });
        }

        return res.status(500).json({
            success: false,
            message: 'Authentication error.'
        });
    }
}

function optionalAuth(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        
        if (!authHeader) {
            req.user = null;
            return next();
        }

        const parts = authHeader.split(' ');
        
        if (parts.length !== 2 || parts[0] !== 'Bearer') {
            req.user = null;
            return next();
        }

        const token = parts[1];
        const decoded = jwt.verify(token, JWT_SECRET);
        
        req.user = {
            id: decoded.userId || decoded.id,
            email: decoded.email,
            role: decoded.role,
            name: decoded.name
        };

        next();
        
    } catch (error) {
        req.user = null;
        next();
    }
}

function authorize(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required.'
            });
        }

        if (roles.length === 0) {
            return next();
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to perform this action.',
                requiredRoles: roles,
                yourRole: req.user.role
            });
        }

        next();
    };
}

function isAdmin(req, res, next) {
    return authorize('admin', 'super_admin', 'moderator')(req, res, next);
}

function isSuperAdmin(req, res, next) {
    return authorize('super_admin')(req, res, next);
}

function isNgo(req, res, next) {
    return authorize('ngo')(req, res, next);
}

function isVolunteer(req, res, next) {
    return authorize('volunteer')(req, res, next);
}

function isDonor(req, res, next) {
    return authorize('donor')(req, res, next);
}

function generateToken(payload, expiresIn = '15m') {
    return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

function generateRefreshToken(payload, expiresIn = '7d') {
    const refreshSecret = process.env.JWT_REFRESH_SECRET || 'your_jwt_refresh_secret';
    return jwt.sign(payload, refreshSecret, { expiresIn });
}

function verifyRefreshToken(token) {
    const refreshSecret = process.env.JWT_REFRESH_SECRET || 'your_jwt_refresh_secret';
    return jwt.verify(token, refreshSecret);
}

module.exports = {
    authenticate,
    optionalAuth,
    authorize,
    isAdmin,
    isSuperAdmin,
    isNgo,
    isVolunteer,
    isDonor,
    generateToken,
    generateRefreshToken,
    verifyRefreshToken
};