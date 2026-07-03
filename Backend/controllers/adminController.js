const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError, ValidationError } = require('../middleware/errorHandler');
const { paginate, paginationMeta, buildSearchQuery } = require('../utils/helpers');
const { getConnectedUsersCount } = require('../config/socket');
const { isRedisAvailable } = require('../config/redis');
const { sendToUser } = require('../config/socket');

const getDashboard = asyncHandler(async (req, res) => {
    const [userCount] = await pool.query('SELECT COUNT(*) as total FROM users');
    const [donationCount] = await pool.query('SELECT COUNT(*) as total FROM donations');
    const [ngoCount] = await pool.query('SELECT COUNT(*) as total FROM ngos');
    const [openReports] = await pool.query("SELECT COUNT(*) as total FROM reports WHERE status = 'open'");
    const [pendingNgos] = await pool.query("SELECT COUNT(*) as total FROM ngos WHERE status = 'pending'");
    const [volunteerCount] = await pool.query("SELECT COUNT(*) as total FROM volunteers WHERE status = 'verified'");
    const [recentDonations] = await pool.query(
        `SELECT d.id, d.title, d.category, d.status, d.city, d.created_at, u.name as donor_name
         FROM donations d JOIN users u ON d.donor_id = u.id
         ORDER BY d.created_at DESC LIMIT 10`
    );

    res.json({
        success: true,
        stats: {
            totalUsers: userCount[0].total,
            totalDonations: donationCount[0].total,
            totalNgos: ngoCount[0].total,
            openReports: openReports[0].total,
            pendingNgos: pendingNgos[0].total,
            verifiedVolunteers: volunteerCount[0].total
        },
        recentDonations
    });
});

const getUsers = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { search, role, status, city } = req.query;

    let whereConditions = [];
    let queryParams = [];

    if (role) {
        whereConditions.push('u.role = ?');
        queryParams.push(role);
    }

    if (status) {
        whereConditions.push('u.status = ?');
        queryParams.push(status);
    }

    if (city) {
        whereConditions.push('u.city = ?');
        queryParams.push(city);
    }

    if (search) {
        const searchFields = ['u.name', 'u.email', 'u.phone'];
        const searchQuery = buildSearchQuery(search, searchFields);
        if (searchQuery) {
            whereConditions.push(`(${searchQuery})`);
        }
    }

    const whereClause = whereConditions.length > 0 
        ? 'WHERE ' + whereConditions.join(' AND ') 
        : '';

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM users u ${whereClause}`,
        queryParams
    );

    const [users] = await pool.query(
        `SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.city, u.state, 
         u.avatar, u.email_verified, u.last_login, u.created_at
         FROM users u
         ${whereClause}
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        users,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const updateUserStatus = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['active', 'inactive', 'suspended', 'banned'];

    if (!validStatuses.includes(status)) {
        throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`);
    }

    const [users] = await pool.query('SELECT id, role FROM users WHERE id = ?', [id]);

    if (users.length === 0) {
        throw new NotFoundError('User not found');
    }

    if (users[0].role === 'super_admin' && req.user.role !== 'super_admin') {
        throw new ForbiddenError('Cannot modify super admin accounts');
    }

    await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);

    sendToUser(id, 'notification', {
        type: 'account_status',
        title: 'Account Status Updated',
        body: `Your account status has been updated to: ${status}`
    });

    await pool.query(
        'INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, 'user_status_updated', 'user', id, JSON.stringify({ status }), req.ip]
    );

    res.json({
        success: true,
        message: `User status updated to: ${status}`
    });
});

const getNgoVerificationQueue = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);

    const [countResult] = await pool.query(
        "SELECT COUNT(*) as total FROM ngos WHERE status = 'pending'"
    );

    const [ngos] = await pool.query(
        `SELECT n.*, u.name as coordinator_name, u.email as coordinator_email
         FROM ngos n
         LEFT JOIN users u ON n.coordinator_id = u.id
         WHERE n.status = 'pending'
         ORDER BY n.created_at ASC
         LIMIT ? OFFSET ?`,
        [limit, offset]
    );

    res.json({
        success: true,
        ngos,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const verifyNgo = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, rejection_reason } = req.body;

    const validStatuses = ['verified', 'rejected', 'suspended'];

    if (!validStatuses.includes(status)) {
        throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`);
    }

    const [ngos] = await pool.query('SELECT * FROM ngos WHERE id = ?', [id]);

    if (ngos.length === 0) {
        throw new NotFoundError('NGO not found');
    }

    const ngo = ngos[0];

    await pool.query(
        `UPDATE ngos SET status = ?, reviewed_by = ?, reviewed_at = NOW(), 
         rejection_reason = ? WHERE id = ?`,
        [status, req.user.id, rejection_reason || null, id]
    );

    if (ngo.coordinator_id) {
        sendToUser(ngo.coordinator_id, 'notification', {
            type: 'ngo_verified',
            title: `NGO ${status === 'verified' ? 'Approved' : status}`,
            body: status === 'verified'
                ? `Congratulations! ${ngo.name} has been verified. You can now claim donations.`
                : `Your NGO registration for ${ngo.name} has been ${status}. ${rejection_reason ? 'Reason: ' + rejection_reason : ''}`
        });
    }

    await pool.query(
        'INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, 'ngo_verified', 'ngo', id, JSON.stringify({ status, rejection_reason }), req.ip]
    );

    res.json({
        success: true,
        message: `NGO status updated to: ${status}`
    });
});

const getReports = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { status } = req.query;

    let whereClause = '';
    let queryParams = [];

    if (status) {
        whereClause = 'WHERE r.status = ?';
        queryParams.push(status);
    }

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM reports r ${whereClause}`,
        queryParams
    );

    const [reports] = await pool.query(
        `SELECT r.*, u.name as reporter_name
         FROM reports r
         JOIN users u ON r.reporter_id = u.id
         ${whereClause}
         ORDER BY r.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        reports,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const resolveReport = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['resolved', 'dismissed'];

    if (!validStatuses.includes(status)) {
        throw new ValidationError(`Status must be one of: ${validStatuses.join(', ')}`);
    }

    const [reports] = await pool.query('SELECT * FROM reports WHERE id = ?', [id]);

    if (reports.length === 0) {
        throw new NotFoundError('Report not found');
    }

    await pool.query(
        'UPDATE reports SET status = ?, resolved_by = ?, resolved_at = NOW() WHERE id = ?',
        [status, req.user.id, id]
    );

    await pool.query(
        'INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
        [req.user.id, 'report_resolved', 'report', id, JSON.stringify({ status }), req.ip]
    );

    res.json({
        success: true,
        message: `Report ${status}`
    });
});

const getAuditLogs = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { action, target_type } = req.query;

    let whereConditions = [];
    let queryParams = [];

    if (action) {
        whereConditions.push('al.action = ?');
        queryParams.push(action);
    }

    if (target_type) {
        whereConditions.push('al.target_type = ?');
        queryParams.push(target_type);
    }

    const whereClause = whereConditions.length > 0 
        ? 'WHERE ' + whereConditions.join(' AND ') 
        : '';

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM audit_logs al ${whereClause}`,
        queryParams
    );

    const [logs] = await pool.query(
        `SELECT al.*, u.name as actor_name
         FROM audit_logs al
         LEFT JOIN users u ON al.actor_id = u.id
         ${whereClause}
         ORDER BY al.created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        logs,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getSystemHealth = asyncHandler(async (req, res) => {
    let dbStatus = 'healthy';
    let dbResponseTime = 0;

    try {
        const start = Date.now();
        await pool.query('SELECT 1');
        dbResponseTime = Date.now() - start;
    } catch (error) {
        dbStatus = 'unhealthy';
    }

    const redisStatus = isRedisAvailable() ? 'healthy' : 'unavailable';
    const socketConnections = getConnectedUsersCount();
    const uptime = process.uptime();

    const uptimeDays = Math.floor(uptime / 86400);
    const uptimeHours = Math.floor((uptime % 86400) / 3600);
    const uptimeMinutes = Math.floor((uptime % 3600) / 60);

    res.json({
        success: true,
        health: {
            database: {
                status: dbStatus,
                responseTime: `${dbResponseTime}ms`,
                provider: 'MySQL (Railway)'
            },
            redis: {
                status: redisStatus,
                provider: 'Redis'
            },
            socket: {
                status: 'running',
                connections: socketConnections
            },
            server: {
                uptime: `${uptimeDays}d ${uptimeHours}h ${uptimeMinutes}m`,
                uptimeSeconds: Math.floor(uptime),
                nodeVersion: process.version,
                memory: process.memoryUsage()
            }
        }
    });
});

module.exports = {
    getDashboard,
    getUsers,
    updateUserStatus,
    getNgoVerificationQueue,
    verifyNgo,
    getReports,
    resolveReport,
    getAuditLogs,
    getSystemHealth
};