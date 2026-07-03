const pool = require('../config/database');
const { asyncHandler, NotFoundError, ForbiddenError } = require('../middleware/errorHandler');
const { paginate, paginationMeta } = require('../utils/helpers');
const { sendToUser, broadcastToAll } = require('../config/socket');

const getNotifications = asyncHandler(async (req, res) => {
    const { page, limit, offset } = paginate(req.query);
    const { is_read } = req.query;

    let whereClause = 'WHERE user_id = ?';
    let queryParams = [req.user.id];

    if (is_read !== undefined) {
        whereClause += ' AND is_read = ?';
        queryParams.push(is_read === 'true' ? 1 : 0);
    }

    const [countResult] = await pool.query(
        `SELECT COUNT(*) as total FROM notifications ${whereClause}`,
        queryParams
    );

    const [notifications] = await pool.query(
        `SELECT * FROM notifications ${whereClause}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [...queryParams, limit, offset]
    );

    res.json({
        success: true,
        notifications,
        pagination: paginationMeta(countResult[0].total, page, limit)
    });
});

const getUnreadCount = asyncHandler(async (req, res) => {
    const [result] = await pool.query(
        'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = FALSE',
        [req.user.id]
    );

    res.json({
        success: true,
        count: result[0].count
    });
});

const markAsRead = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [notifications] = await pool.query(
        'SELECT * FROM notifications WHERE id = ? AND user_id = ?',
        [id, req.user.id]
    );

    if (notifications.length === 0) {
        throw new NotFoundError('Notification not found');
    }

    await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
        [id, req.user.id]
    );

    res.json({
        success: true,
        message: 'Notification marked as read'
    });
});

const markAllAsRead = asyncHandler(async (req, res) => {
    await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE',
        [req.user.id]
    );

    res.json({
        success: true,
        message: 'All notifications marked as read'
    });
});

const deleteNotification = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [notifications] = await pool.query(
        'SELECT * FROM notifications WHERE id = ? AND user_id = ?',
        [id, req.user.id]
    );

    if (notifications.length === 0) {
        throw new NotFoundError('Notification not found');
    }

    await pool.query(
        'DELETE FROM notifications WHERE id = ? AND user_id = ?',
        [id, req.user.id]
    );

    res.json({
        success: true,
        message: 'Notification deleted'
    });
});

const createNotification = async (userId, type, title, body, link = null, data = null) => {
    try {
        const [result] = await pool.query(
            `INSERT INTO notifications (user_id, type, title, body, link, data)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [userId, type, title, body, link, data ? JSON.stringify(data) : null]
        );

        sendToUser(userId, 'notification', {
            id: result.insertId,
            type,
            title,
            body,
            link,
            data
        });

        return result.insertId;
    } catch (error) {
        console.error('Failed to create notification:', error.message);
        return null;
    }
};

const broadcastNotification = asyncHandler(async (req, res) => {
    if (!['admin', 'super_admin'].includes(req.user.role)) {
        throw new ForbiddenError('Only admins can broadcast notifications');
    }

    const { title, body, link, roles } = req.body;

    if (!title || !body) {
        return res.status(400).json({
            success: false,
            message: 'Title and body are required'
        });
    }

    let targetUsers;

    if (roles && roles.length > 0) {
        const placeholders = roles.map(() => '?').join(',');
        const [users] = await pool.query(
            `SELECT id FROM users WHERE role IN (${placeholders}) AND status = 'active'`,
            roles
        );
        targetUsers = users;
    } else {
        const [users] = await pool.query(
            "SELECT id FROM users WHERE status = 'active'"
        );
        targetUsers = users;
    }

    const notificationPromises = targetUsers.map(user =>
        createNotification(user.id, 'broadcast', title, body, link)
    );

    await Promise.all(notificationPromises);

    broadcastToAll('notification', {
        type: 'broadcast',
        title,
        body,
        link
    });

    res.json({
        success: true,
        message: `Notification broadcast to ${targetUsers.length} users`
    });
});

module.exports = {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    createNotification,
    broadcastNotification
};