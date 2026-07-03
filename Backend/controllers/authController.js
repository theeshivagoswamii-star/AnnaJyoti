const bcrypt = require('bcryptjs');
const pool = require('../config/database');
const { generateToken, generateRefreshToken, verifyRefreshToken } = require('../middleware/auth');
const { generateOTP, hashToken, generateSlug } = require('../utils/helpers');
const { sendWelcomeEmail, sendPasswordResetEmail, sendOTPEmail } = require('../utils/emailService');
const { sendOTPSMS } = require('../utils/smsService');
const { asyncHandler, AppError, UnauthorizedError, ValidationError, ConflictError, NotFoundError } = require('../middleware/errorHandler');

const register = asyncHandler(async (req, res) => {
    const { name, email, password, phone, city, state, role = 'donor' } = req.body;

    const [existingUsers] = await pool.query(
        'SELECT id FROM users WHERE email = ?',
        [email]
    );

    if (existingUsers.length > 0) {
        throw new ConflictError('An account with this email already exists');
    }

    if (phone) {
        const [existingPhones] = await pool.query(
            'SELECT id FROM users WHERE phone = ?',
            [phone]
        );
        if (existingPhones.length > 0) {
            throw new ConflictError('An account with this phone number already exists');
        }
    }

    const salt = await bcrypt.genSalt(parseInt(process.env.BCRYPT_ROUNDS) || 10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const [result] = await pool.query(
        `INSERT INTO users (name, email, password, phone, role, city, state, email_verified) 
         VALUES (?, ?, ?, ?, ?, ?, ?, FALSE)`,
        [name, email, hashedPassword, phone || null, role, city || null, state || null]
    );

    const userId = result.insertId;

    const [users] = await pool.query(
        'SELECT id, name, email, phone, role, city, state, avatar, created_at FROM users WHERE id = ?',
        [userId]
    );

    const user = users[0];

    const accessToken = generateToken({ userId: user.id, email: user.email, role: user.role, name: user.name });
    const refreshToken = generateRefreshToken({ userId: user.id });

    const refreshTokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await pool.query(
        'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, refreshTokenHash, expiresAt]
    );

    sendWelcomeEmail(email, name).catch(err => console.log('Welcome email failed:', err.message));

    res.status(201).json({
        success: true,
        message: 'Registration successful',
        accessToken,
        refreshToken,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            city: user.city,
            state: user.state,
            avatar: user.avatar,
            createdAt: user.created_at
        }
    });
});

const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const [users] = await pool.query(
        'SELECT * FROM users WHERE email = ?',
        [email]
    );

    if (users.length === 0) {
        throw new UnauthorizedError('Invalid email or password');
    }

    const user = users[0];

    if (user.status === 'banned') {
        throw new UnauthorizedError('Your account has been banned. Please contact support.');
    }

    if (user.status === 'suspended') {
        throw new UnauthorizedError('Your account has been suspended. Please contact support.');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
        throw new UnauthorizedError('Invalid email or password');
    }

    await pool.query(
        'UPDATE users SET last_login = NOW() WHERE id = ?',
        [user.id]
    );

    const accessToken = generateToken({ userId: user.id, email: user.email, role: user.role, name: user.name });
    const refreshToken = generateRefreshToken({ userId: user.id });

    const refreshTokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await pool.query(
        'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, refreshTokenHash, expiresAt]
    );

    res.json({
        success: true,
        message: 'Login successful',
        accessToken,
        refreshToken,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            city: user.city,
            state: user.state,
            avatar: user.avatar
        }
    });
});

const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (refreshToken) {
        const tokenHash = hashToken(refreshToken);
        await pool.query(
            'DELETE FROM refresh_tokens WHERE token_hash = ?',
            [tokenHash]
        );
    }

    res.json({
        success: true,
        message: 'Logged out successfully'
    });
});

const refreshTokenHandler = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        throw new UnauthorizedError('Refresh token is required');
    }

    let decoded;
    try {
        decoded = verifyRefreshToken(refreshToken);
    } catch (error) {
        throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const tokenHash = hashToken(refreshToken);

    const [tokens] = await pool.query(
        'SELECT * FROM refresh_tokens WHERE token_hash = ? AND user_id = ? AND expires_at > NOW()',
        [tokenHash, decoded.userId]
    );

    if (tokens.length === 0) {
        throw new UnauthorizedError('Refresh token not found or expired');
    }

    await pool.query(
        'DELETE FROM refresh_tokens WHERE token_hash = ?',
        [tokenHash]
    );

    const [users] = await pool.query(
        'SELECT id, name, email, role FROM users WHERE id = ?',
        [decoded.userId]
    );

    if (users.length === 0) {
        throw new UnauthorizedError('User not found');
    }

    const user = users[0];

    const newAccessToken = generateToken({ userId: user.id, email: user.email, role: user.role, name: user.name });
    const newRefreshToken = generateRefreshToken({ userId: user.id });

    const newTokenHash = hashToken(newRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await pool.query(
        'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, newTokenHash, expiresAt]
    );

    res.json({
        success: true,
        accessToken: newAccessToken,
        refreshToken: newRefreshToken
    });
});

const sendOTP = asyncHandler(async (req, res) => {
    const { identifier } = req.body;

    if (!identifier) {
        throw new ValidationError('Email or phone is required');
    }

    const otp = generateOTP(6);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const isEmail = identifier.includes('@');

    await pool.query(
        'INSERT INTO otps (identifier, otp, type, expires_at) VALUES (?, ?, ?, ?)',
        [identifier, otp, isEmail ? 'email' : 'phone', expiresAt]
    );

    if (isEmail) {
        await sendOTPEmail(identifier, otp);
    } else {
        await sendOTPSMS(identifier, otp);
    }

    res.json({
        success: true,
        message: `OTP sent to ${identifier}`
    });
});

const verifyOTP = asyncHandler(async (req, res) => {
    const { identifier, otp } = req.body;

    if (!identifier || !otp) {
        throw new ValidationError('Identifier and OTP are required');
    }

    const [otps] = await pool.query(
        'SELECT * FROM otps WHERE identifier = ? AND otp = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
        [identifier, otp]
    );

    if (otps.length === 0) {
        throw new UnauthorizedError('Invalid or expired OTP');
    }

    await pool.query(
        'DELETE FROM otps WHERE identifier = ?',
        [identifier]
    );

    const isEmail = identifier.includes('@');
    let user;

    if (isEmail) {
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [identifier]);
        user = users[0];
    } else {
        const [users] = await pool.query('SELECT * FROM users WHERE phone = ?', [identifier]);
        user = users[0];
    }

    if (!user) {
        const tempName = isEmail ? identifier.split('@')[0] : 'User';
        const salt = await bcrypt.genSalt(10);
        const tempPassword = await bcrypt.hash(generateOTP(12), salt);

        const [result] = await pool.query(
            `INSERT INTO users (name, email, phone, password, role, email_verified) 
             VALUES (?, ?, ?, ?, 'donor', TRUE)`,
            [tempName, isEmail ? identifier : null, !isEmail ? identifier : null, tempPassword]
        );

        const [newUsers] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
        user = newUsers[0];
    }

    const accessToken = generateToken({ userId: user.id, email: user.email, role: user.role, name: user.name });
    const refreshToken = generateRefreshToken({ userId: user.id });

    const refreshTokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await pool.query(
        'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, refreshTokenHash, expiresAt]
    );

    res.json({
        success: true,
        message: 'OTP verified successfully',
        accessToken,
        refreshToken,
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role
        }
    });
});

const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;

    if (!email) {
        throw new ValidationError('Email is required');
    }

    const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);

    if (users.length === 0) {
        return res.json({
            success: true,
            message: 'If an account exists with this email, a reset link has been sent.'
        });
    }

    const user = users[0];
    const resetToken = hashToken(generateToken());
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await pool.query(
        'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, resetToken, expiresAt]
    );

    await sendPasswordResetEmail(email, resetToken);

    res.json({
        success: true,
        message: 'If an account exists with this email, a reset link has been sent.'
    });
});

const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;

    if (!token || !password) {
        throw new ValidationError('Token and new password are required');
    }

    const tokenHash = hashToken(token);

    const [resets] = await pool.query(
        'SELECT * FROM password_resets WHERE token_hash = ? AND expires_at > NOW() AND used = FALSE',
        [tokenHash]
    );

    if (resets.length === 0) {
        throw new UnauthorizedError('Invalid or expired reset token');
    }

    const reset = resets[0];
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, reset.user_id]);
    await pool.query('UPDATE password_resets SET used = TRUE WHERE id = ?', [reset.id]);

    res.json({
        success: true,
        message: 'Password reset successfully'
    });
});

const getProfile = asyncHandler(async (req, res) => {
    const [users] = await pool.query(
        'SELECT id, name, email, phone, role, city, state, avatar, email_verified, created_at FROM users WHERE id = ?',
        [req.user.id]
    );

    if (users.length === 0) {
        throw new NotFoundError('User not found');
    }

    res.json({
        success: true,
        user: users[0]
    });
});

const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone, city, state } = req.body;
    const updates = [];
    const values = [];

    if (name !== undefined) { updates.push('name = ?'); values.push(name); }
    if (phone !== undefined) { updates.push('phone = ?'); values.push(phone); }
    if (city !== undefined) { updates.push('city = ?'); values.push(city); }
    if (state !== undefined) { updates.push('state = ?'); values.push(state); }

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(req.user.id);
    await pool.query(
        `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
        values
    );

    res.json({
        success: true,
        message: 'Profile updated successfully'
    });
});

const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        throw new ValidationError('Current password and new password are required');
    }

    const [users] = await pool.query('SELECT password FROM users WHERE id = ?', [req.user.id]);

    if (users.length === 0) {
        throw new NotFoundError('User not found');
    }

    const isMatch = await bcrypt.compare(currentPassword, users[0].password);
    if (!isMatch) {
        throw new UnauthorizedError('Current password is incorrect');
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.user.id]);

    res.json({
        success: true,
        message: 'Password changed successfully'
    });
});

module.exports = {
    register,
    login,
    logout,
    refreshToken: refreshTokenHandler,
    sendOTP,
    verifyOTP,
    forgotPassword,
    resetPassword,
    getProfile,
    updateProfile,
    changePassword
};