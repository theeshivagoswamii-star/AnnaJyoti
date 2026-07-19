const bcrypt = require('bcryptjs');
const pool = require('../config/database');
const { generateToken, generateRefreshToken, verifyRefreshToken } = require('../middleware/auth');
const { generateOTP, hashToken, generateSlug } = require('../utils/helpers');
const { sendWelcomeEmail, sendPasswordResetEmail, sendOTPEmail } = require('../utils/emailService');
const { sendOTPSMS } = require('../utils/smsService');
const { asyncHandler, AppError, UnauthorizedError, ValidationError, ConflictError, NotFoundError } = require('../middleware/errorHandler');

// ============================================
// VALIDATION HELPERS
// ============================================
const validateEmailFormat = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    return emailRegex.test(email);
};

const validatePhoneFormat = (phone) => {
    if (!phone) return true; // Phone is optional
    const phoneRegex = /^[6-9]\d{9}$/;
    return phoneRegex.test(phone);
};

const validatePasswordStrength = (password) => {
    const errors = [];
    if (password.length < 8) errors.push('at least 8 characters');
    if (!/[A-Z]/.test(password)) errors.push('one uppercase letter');
    if (!/[a-z]/.test(password)) errors.push('one lowercase letter');
    if (!/\d/.test(password)) errors.push('one number');
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) errors.push('one special character');
    return errors;
};

const sanitizeInput = (input) => {
    if (typeof input !== 'string') return input;
    return input.trim().replace(/<[^>]*>/g, ''); // Basic XSS prevention
};

const isValidRole = (role) => {
    const validRoles = ['donor', 'volunteer', 'ngo'];
    return validRoles.includes(role);
};

// ============================================
// REGISTER
// ============================================
const register = asyncHandler(async (req, res) => {
    console.log('📝 Registration attempt:', { email: req.body.email, name: req.body.name });

    let { name, email, password, phone, city, state, role = 'donor' } = req.body;

    // ============================================
    // STEP 1: SANITIZE INPUTS
    // ============================================
    name = sanitizeInput(name);
    email = email ? email.toLowerCase().trim() : '';
    password = password || '';
    phone = phone ? phone.trim() : null;
    city = city ? sanitizeInput(city) : null;
    state = state ? sanitizeInput(state) : null;
    role = role ? sanitizeInput(role) : 'donor';

    // ============================================
    // STEP 2: VALIDATE REQUIRED FIELDS
    // ============================================
    const errors = [];

    if (!name || name.length < 2) {
        errors.push('Name must be at least 2 characters');
    }
    if (name && name.length > 100) {
        errors.push('Name must not exceed 100 characters');
    }

    if (!email) {
        errors.push('Email is required');
    } else if (!validateEmailFormat(email)) {
        errors.push('Please enter a valid email address');
    }

    if (!password) {
        errors.push('Password is required');
    } else {
        const passwordErrors = validatePasswordStrength(password);
        if (passwordErrors.length > 0) {
            errors.push(`Password must contain: ${passwordErrors.join(', ')}`);
        }
    }

    if (phone && !validatePhoneFormat(phone)) {
        errors.push('Please enter a valid 10-digit Indian phone number');
    }

    if (role && !isValidRole(role)) {
        errors.push('Invalid role selected');
    }

    if (errors.length > 0) {
        throw new ValidationError(errors.join('. '));
    }

    // ============================================
    // STEP 3: CHECK EXISTING USER
    // ============================================
    try {
        // Check by email
        const [existingByEmail] = await pool.query(
            'SELECT id, email, status FROM users WHERE email = ?',
            [email]
        );

        if (existingByEmail.length > 0) {
            const existingUser = existingByEmail[0];
            if (existingUser.status === 'banned') {
                throw new ConflictError('This email is associated with a banned account');
            }
            throw new ConflictError('An account with this email already exists. Please login instead.');
        }

        // Check by phone (if provided)
        if (phone) {
            const [existingByPhone] = await pool.query(
                'SELECT id, email FROM users WHERE phone = ?',
                [phone]
            );

            if (existingByPhone.length > 0) {
                throw new ConflictError('An account with this phone number already exists');
            }
        }
    } catch (error) {
        if (error instanceof AppError) throw error;
        console.error('Database error during duplicate check:', error);
        throw new AppError('Registration failed. Please try again.', 500);
    }

    // ============================================
    // STEP 4: HASH PASSWORD
    // ============================================
    let hashedPassword;
    try {
        const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 10;
        hashedPassword = await bcrypt.hash(password, saltRounds);
    } catch (error) {
        console.error('Password hashing failed:', error);
        throw new AppError('Registration failed. Please try again.', 500);
    }

    // ============================================
    // STEP 5: INSERT USER
    // ============================================
    let userId;
    try {
        const [result] = await pool.query(
            `INSERT INTO users (name, email, password, phone, role, city, state, email_verified, status, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, FALSE, 'active', NOW())`,
            [name, email, hashedPassword, phone, role, city, state]
        );
        userId = result.insertId;
        console.log(`✅ User registered: ID=${userId}, Email=${email}, Role=${role}`);
    } catch (error) {
        console.error('User insert failed:', error);
        throw new AppError('Registration failed. Please try again.', 500);
    }

    // ============================================
    // STEP 6: FETCH CREATED USER (NO PASSWORD)
    // ============================================
    let user;
    try {
        const [users] = await pool.query(
            'SELECT id, name, email, phone, role, city, state, avatar, email_verified, created_at FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            throw new AppError('User creation failed', 500);
        }
        user = users[0];
    } catch (error) {
        if (error instanceof AppError) throw error;
        console.error('Fetch created user failed:', error);
        throw new AppError('Registration failed. Please try again.', 500);
    }

    // ============================================
    // STEP 7: GENERATE TOKENS
    // ============================================
    let accessToken, refreshToken;
    try {
        accessToken = generateToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            name: user.name
        });

        refreshToken = generateRefreshToken({ userId: user.id });

        // Save refresh token hash
        const refreshTokenHash = hashToken(refreshToken);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

        await pool.query(
            'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
            [user.id, refreshTokenHash, expiresAt]
        );
    } catch (error) {
        console.error('Token generation failed:', error);
        throw new AppError('Registration failed. Please try again.', 500);
    }

    // ============================================
    // STEP 8: SEND WELCOME EMAIL (ASYNC)
    // ============================================
    sendWelcomeEmail(user.email, user.name)
        .then(() => console.log(`Welcome email sent to ${user.email}`))
        .catch(err => console.log('Welcome email failed (non-critical):', err.message));

    // ============================================
    // STEP 9: RETURN SUCCESS
    // ============================================
    res.status(201).json({
        success: true,
        message: 'Registration successful! Welcome to AnnaJyoti.',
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
            emailVerified: user.email_verified,
            createdAt: user.created_at
        }
    });
});

// ============================================
// LOGIN
// ============================================
const login = asyncHandler(async (req, res) => {
    console.log('🔑 Login attempt:', { email: req.body.email });

    const { email, password } = req.body;

    // ============================================
    // STEP 1: VALIDATE INPUT
    // ============================================
    if (!email || !password) {
        throw new ValidationError('Email and password are required');
    }

    if (!validateEmailFormat(email)) {
        throw new ValidationError('Please enter a valid email address');
    }

    if (password.length < 6) {
        throw new UnauthorizedError('Invalid email or password');
    }

    const normalizedEmail = email.toLowerCase().trim();

    // ============================================
    // STEP 2: FIND USER
    // ============================================
    let user;
    try {
        const [users] = await pool.query(
            'SELECT * FROM users WHERE email = ?',
            [normalizedEmail]
        );

        if (users.length === 0) {
            console.warn(`Login failed - no user found: ${normalizedEmail}`);
            throw new UnauthorizedError('Invalid email or password');
        }

        user = users[0];
    } catch (error) {
        if (error instanceof AppError) throw error;
        console.error('Database error during login:', error);
        throw new AppError('Login failed. Please try again.', 500);
    }

    // ============================================
    // STEP 3: CHECK ACCOUNT STATUS
    // ============================================
    const statusMessages = {
        'banned': 'Your account has been permanently banned. Please contact support@annajyoti.com for assistance.',
        'suspended': 'Your account has been temporarily suspended. Please contact support for more information.',
        'inactive': 'Your account is not active. Please verify your email address first.',
        'pending': 'Your account is pending verification. Please wait for admin approval.'
    };

    if (user.status !== 'active') {
        const message = statusMessages[user.status] || `Account status: ${user.status}. Please contact support.`;
        console.warn(`Login blocked - ${user.status}: ${normalizedEmail}`);
        throw new UnauthorizedError(message);
    }

    // ============================================
    // STEP 4: VERIFY PASSWORD
    // ============================================
    let isPasswordValid;
    try {
        isPasswordValid = await bcrypt.compare(password, user.password);
    } catch (error) {
        console.error('Password comparison failed:', error);
        throw new AppError('Login failed. Please try again.', 500);
    }

    if (!isPasswordValid) {
        console.warn(`Login failed - wrong password: ${normalizedEmail}`);
        throw new UnauthorizedError('Invalid email or password');
    }

    // ============================================
    // STEP 5: UPDATE LAST LOGIN
    // ============================================
    try {
        await pool.query(
            'UPDATE users SET last_login = NOW() WHERE id = ?',
            [user.id]
        );
        console.log(`✅ User logged in: ID=${user.id}, Email=${user.email}, Role=${user.role}`);
    } catch (error) {
        console.warn('Failed to update last_login (non-critical):', error.message);
    }

    // ============================================
    // STEP 6: GENERATE TOKENS
    // ============================================
    let accessToken, refreshToken;
    try {
        accessToken = generateToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            name: user.name
        });

        refreshToken = generateRefreshToken({ userId: user.id });

        const refreshTokenHash = hashToken(refreshToken);
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        await pool.query(
            'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
            [user.id, refreshTokenHash, expiresAt]
        );
    } catch (error) {
        console.error('Token generation failed:', error);
        throw new AppError('Login failed. Please try again.', 500);
    }

    // ============================================
    // STEP 7: CLEANUP OLD EXPIRED TOKENS (ASYNC)
    // ============================================
    pool.query('DELETE FROM refresh_tokens WHERE expires_at < NOW()')
        .catch(err => console.warn('Token cleanup failed (non-critical):', err.message));

    // ============================================
    // STEP 8: RETURN USER (NO PASSWORD)
    // ============================================
    res.json({
        success: true,
        message: `Welcome back, ${user.name || 'friend'}!`,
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
            emailVerified: user.email_verified,
            lastLogin: user.last_login
        }
    });
});

// ============================================
// LOGOUT
// ============================================
const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (refreshToken) {
        try {
            const tokenHash = hashToken(refreshToken);
            await pool.query(
                'DELETE FROM refresh_tokens WHERE token_hash = ?',
                [tokenHash]
            );
            console.log('User logged out, refresh token removed');
        } catch (error) {
            console.warn('Token deletion failed (non-critical):', error.message);
        }
    }

    res.json({
        success: true,
        message: 'Logged out successfully'
    });
});

// ============================================
// REFRESH TOKEN
// ============================================
const refreshTokenHandler = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        throw new UnauthorizedError('Refresh token is required');
    }

    // Verify token signature
    let decoded;
    try {
        decoded = verifyRefreshToken(refreshToken);
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            throw new UnauthorizedError('Refresh token expired. Please login again.');
        }
        throw new UnauthorizedError('Invalid refresh token');
    }

    // Check if token exists in database
    const tokenHash = hashToken(refreshToken);
    try {
        const [tokens] = await pool.query(
            'SELECT * FROM refresh_tokens WHERE token_hash = ? AND user_id = ? AND expires_at > NOW()',
            [tokenHash, decoded.userId]
        );

        if (tokens.length === 0) {
            throw new UnauthorizedError('Refresh token not found or expired. Please login again.');
        }
    } catch (error) {
        if (error instanceof AppError) throw error;
        console.error('Token lookup failed:', error);
        throw new AppError('Token refresh failed. Please login again.', 500);
    }

    // Delete old token
    await pool.query('DELETE FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);

    // Get user
    let user;
    try {
        const [users] = await pool.query(
            'SELECT id, name, email, role, status FROM users WHERE id = ?',
            [decoded.userId]
        );

        if (users.length === 0) {
            throw new UnauthorizedError('User not found. Please login again.');
        }

        user = users[0];

        if (user.status !== 'active') {
            throw new UnauthorizedError('Account is not active. Please login again.');
        }
    } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError('Token refresh failed. Please login again.', 500);
    }

    // Generate new tokens
    const newAccessToken = generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name
    });

    const newRefreshToken = generateRefreshToken({ userId: user.id });

    // Save new refresh token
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

// ============================================
// SEND OTP
// ============================================
const sendOTP = asyncHandler(async (req, res) => {
    const { identifier } = req.body;

    if (!identifier || identifier.trim().length < 5) {
        throw new ValidationError('Valid email or phone number is required');
    }

    const cleanIdentifier = identifier.trim();
    const isEmail = cleanIdentifier.includes('@');

    if (isEmail && !validateEmailFormat(cleanIdentifier)) {
        throw new ValidationError('Invalid email format');
    }

    if (!isEmail && !validatePhoneFormat(cleanIdentifier)) {
        throw new ValidationError('Invalid phone number format');
    }

    // Rate limit: max 3 OTPs in 5 minutes
    const [recentOtps] = await pool.query(
        'SELECT COUNT(*) as count FROM otps WHERE identifier = ? AND created_at > DATE_SUB(NOW(), INTERVAL 5 MINUTE)',
        [cleanIdentifier]
    );

    if (recentOtps[0].count >= 3) {
        throw new AppError('Too many OTP requests. Please wait 5 minutes.', 429);
    }

    // Generate and save OTP
    const otp = generateOTP(6);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await pool.query(
        'INSERT INTO otps (identifier, otp, type, expires_at) VALUES (?, ?, ?, ?)',
        [cleanIdentifier, otp, isEmail ? 'email' : 'phone', expiresAt]
    );

    // Send OTP
    if (isEmail) {
        await sendOTPEmail(cleanIdentifier, otp);
    } else {
        await sendOTPSMS(cleanIdentifier, otp);
    }

    res.json({
        success: true,
        message: `OTP sent to ${cleanIdentifier}. Valid for 5 minutes.`
    });
});

// ============================================
// VERIFY OTP
// ============================================
const verifyOTP = asyncHandler(async (req, res) => {
    const { identifier, otp } = req.body;

    if (!identifier || !otp) {
        throw new ValidationError('Identifier and OTP are required');
    }

    if (otp.length !== 6 || !/^\d{6}$/.test(otp)) {
        throw new ValidationError('OTP must be 6 digits');
    }

    const cleanIdentifier = identifier.trim();

    // Verify OTP
    const [otps] = await pool.query(
        'SELECT * FROM otps WHERE identifier = ? AND otp = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
        [cleanIdentifier, otp]
    );

    if (otps.length === 0) {
        // Check if expired
        const [expiredOtps] = await pool.query(
            'SELECT COUNT(*) as count FROM otps WHERE identifier = ? AND otp = ? AND expires_at <= NOW()',
            [cleanIdentifier, otp]
        );

        if (expiredOtps[0].count > 0) {
            throw new UnauthorizedError('OTP has expired. Please request a new one.');
        }

        throw new UnauthorizedError('Invalid OTP. Please check and try again.');
    }

    // Delete used OTP
    await pool.query('DELETE FROM otps WHERE identifier = ?', [cleanIdentifier]);

    // Find or create user
    const isEmail = cleanIdentifier.includes('@');
    let user;

    if (isEmail) {
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [cleanIdentifier]);
        user = users[0];
    } else {
        const [users] = await pool.query('SELECT * FROM users WHERE phone = ?', [cleanIdentifier]);
        user = users[0];
    }

    // If user doesn't exist, create one
    if (!user) {
        const tempName = isEmail ? cleanIdentifier.split('@')[0] : 'User';
        const salt = await bcrypt.genSalt(10);
        const tempPassword = await bcrypt.hash(generateOTP(16), salt);

        const [result] = await pool.query(
            `INSERT INTO users (name, email, phone, password, role, status, email_verified) 
             VALUES (?, ?, ?, ?, 'donor', 'active', TRUE)`,
            [tempName, isEmail ? cleanIdentifier : null, !isEmail ? cleanIdentifier : null, tempPassword]
        );

        const [newUsers] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
        user = newUsers[0];
    }

    // Check status
    if (user.status === 'banned') {
        throw new UnauthorizedError('Your account has been banned.');
    }

    // Generate tokens
    const accessToken = generateToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        name: user.name
    });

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

// ============================================
// FORGOT PASSWORD
// ============================================
const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;

    if (!email || !validateEmailFormat(email)) {
        throw new ValidationError('Valid email address is required');
    }

    const normalizedEmail = email.toLowerCase().trim();

    const [users] = await pool.query('SELECT id, name FROM users WHERE email = ?', [normalizedEmail]);

    // Always return success to prevent email enumeration
    if (users.length === 0) {
        return res.json({
            success: true,
            message: 'If an account exists with this email, a reset link has been sent.'
        });
    }

    const user = users[0];
    const resetToken = generateOTP(32);
    const tokenHash = hashToken(resetToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await pool.query(
        'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, tokenHash, expiresAt]
    );

    await sendPasswordResetEmail(normalizedEmail, resetToken);

    res.json({
        success: true,
        message: 'If an account exists with this email, a reset link has been sent.'
    });
});

// ============================================
// RESET PASSWORD
// ============================================
const resetPassword = asyncHandler(async (req, res) => {
    const { token, password } = req.body;

    if (!token || !password) {
        throw new ValidationError('Reset token and new password are required');
    }

    const passwordErrors = validatePasswordStrength(password);
    if (passwordErrors.length > 0) {
        throw new ValidationError(`Password must contain: ${passwordErrors.join(', ')}`);
    }

    const tokenHash = hashToken(token);

    const [resets] = await pool.query(
        'SELECT * FROM password_resets WHERE token_hash = ? AND expires_at > NOW() AND used = FALSE',
        [tokenHash]
    );

    if (resets.length === 0) {
        throw new UnauthorizedError('Invalid or expired reset token. Please request a new one.');
    }

    const reset = resets[0];
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, reset.user_id]);
    await pool.query('UPDATE password_resets SET used = TRUE WHERE id = ?', [reset.id]);

    // Invalidate all existing tokens for security
    await pool.query('DELETE FROM refresh_tokens WHERE user_id = ?', [reset.user_id]);

    res.json({
        success: true,
        message: 'Password reset successfully. Please login with your new password.'
    });
});

// ============================================
// GET PROFILE
// ============================================
const getProfile = asyncHandler(async (req, res) => {
    const [users] = await pool.query(
        'SELECT id, name, email, phone, role, city, state, avatar, email_verified, created_at, last_login FROM users WHERE id = ?',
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

// ============================================
// UPDATE PROFILE
// ============================================
const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone, city, state } = req.body;
    const updates = [];
    const values = [];

    if (name !== undefined) {
        const cleanName = sanitizeInput(name);
        if (cleanName.length < 2) throw new ValidationError('Name must be at least 2 characters');
        if (cleanName.length > 100) throw new ValidationError('Name must not exceed 100 characters');
        updates.push('name = ?');
        values.push(cleanName);
    }

    if (phone !== undefined) {
        if (phone && !validatePhoneFormat(phone)) throw new ValidationError('Invalid phone number');
        updates.push('phone = ?');
        values.push(phone || null);
    }

    if (city !== undefined) {
        updates.push('city = ?');
        values.push(city ? sanitizeInput(city) : null);
    }

    if (state !== undefined) {
        updates.push('state = ?');
        values.push(state ? sanitizeInput(state) : null);
    }

    if (updates.length === 0) {
        throw new ValidationError('No fields to update');
    }

    values.push(req.user.id);
    await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);

    res.json({
        success: true,
        message: 'Profile updated successfully'
    });
});

// ============================================
// CHANGE PASSWORD
// ============================================
const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
        throw new ValidationError('Current password and new password are required');
    }

    if (currentPassword === newPassword) {
        throw new ValidationError('New password must be different from current password');
    }

    const passwordErrors = validatePasswordStrength(newPassword);
    if (passwordErrors.length > 0) {
        throw new ValidationError(`New password must contain: ${passwordErrors.join(', ')}`);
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

    // Invalidate all sessions for security
    await pool.query('DELETE FROM refresh_tokens WHERE user_id = ?', [req.user.id]);

    res.json({
        success: true,
        message: 'Password changed successfully. Please login again.'
    });
});

// ============================================
// EXPORT
// ============================================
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
