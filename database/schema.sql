-- ============================================
-- ANNAJYOTI - Complete Database Schema
-- ============================================

CREATE DATABASE IF NOT EXISTS annajyoti_db 
CHARACTER SET utf8mb4 
COLLATE utf8mb4_unicode_ci;

USE annajyoti_db;

-- 1. Users Table
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(15),
    role ENUM('donor','volunteer','ngo','moderator','admin','super_admin') DEFAULT 'donor',
    status ENUM('active','inactive','suspended','banned') DEFAULT 'active',
    city VARCHAR(100),
    state VARCHAR(100),
    avatar VARCHAR(500),
    email_verified BOOLEAN DEFAULT FALSE,
    google_id VARCHAR(255) UNIQUE,
    last_login TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_email (email),
    INDEX idx_role (role),
    INDEX idx_status (status),
    INDEX idx_city (city)
) ENGINE=InnoDB;

-- 2. Refresh Tokens
CREATE TABLE refresh_tokens (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_expires (expires_at)
) ENGINE=InnoDB;

-- 3. OTPs
CREATE TABLE otps (
    id INT PRIMARY KEY AUTO_INCREMENT,
    identifier VARCHAR(255) NOT NULL,
    otp VARCHAR(10) NOT NULL,
    type ENUM('email','phone') DEFAULT 'email',
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_identifier (identifier),
    INDEX idx_expires (expires_at)
) ENGINE=InnoDB;

-- 4. Password Resets
CREATE TABLE password_resets (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_token (token_hash),
    INDEX idx_user (user_id)
) ENGINE=InnoDB;

-- 5. NGOs
CREATE TABLE ngos (
    id INT PRIMARY KEY AUTO_INCREMENT,
    coordinator_id INT,
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(200) UNIQUE NOT NULL,
    registration_type VARCHAR(50),
    registration_number VARCHAR(100),
    description TEXT,
    phone VARCHAR(15),
    website VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    address TEXT,
    focus_areas JSON,
    service_radius INT DEFAULT 20,
    year_established INT,
    logo VARCHAR(500),
    documents JSON,
    bank_account VARCHAR(50),
    ifsc_code VARCHAR(20),
    status ENUM('pending','verified','rejected','suspended') DEFAULT 'pending',
    rating DECIMAL(3,2) DEFAULT 0,
    donations_received INT DEFAULT 0,
    volunteers_count INT DEFAULT 0,
    reviewed_by INT,
    reviewed_at TIMESTAMP NULL,
    rejection_reason TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (coordinator_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_slug (slug),
    INDEX idx_status (status),
    INDEX idx_city (city),
    INDEX idx_state (state)
) ENGINE=InnoDB;

-- 6. Donations
CREATE TABLE donations (
    id INT PRIMARY KEY AUTO_INCREMENT,
    donor_id INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    category ENUM('food_home','food_restaurant','food_event','food_wedding','clothes','books','furniture','electronics','hostel_items','other') NOT NULL,
    description TEXT,
    quantity INT,
    weight_kg DECIMAL(10,2),
    serving_size INT,
    pickup_address TEXT,
    pickup_lat DECIMAL(10,7),
    pickup_lng DECIMAL(10,7),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    images JSON,
    status ENUM('available','claimed','in_transit','delivered','cancelled','expired') DEFAULT 'available',
    is_urgent BOOLEAN DEFAULT FALSE,
    expires_at TIMESTAMP NULL,
    claimed_at TIMESTAMP NULL,
    delivered_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_donor (donor_id),
    INDEX idx_category (category),
    INDEX idx_status (status),
    INDEX idx_city (city),
    INDEX idx_urgent (is_urgent),
    INDEX idx_expires (expires_at)
) ENGINE=InnoDB;

-- 7. Donation Claims
CREATE TABLE donation_claims (
    id INT PRIMARY KEY AUTO_INCREMENT,
    donation_id INT NOT NULL,
    ngo_id INT NOT NULL,
    status ENUM('pending','accepted','rejected','cancelled') DEFAULT 'pending',
    scheduled_pickup_time TIMESTAMP NULL,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE,
    FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE CASCADE,
    UNIQUE KEY unique_claim (donation_id, ngo_id),
    INDEX idx_donation (donation_id),
    INDEX idx_ngo (ngo_id)
) ENGINE=InnoDB;

-- 8. Pickups
CREATE TABLE pickups (
    id INT PRIMARY KEY AUTO_INCREMENT,
    donation_id INT NOT NULL,
    ngo_id INT NOT NULL,
    volunteer_id INT,
    status ENUM('pending','assigned','in_transit','picked_up','delivered','cancelled') DEFAULT 'pending',
    scheduled_at TIMESTAMP NULL,
    assigned_at TIMESTAMP NULL,
    delivered_at TIMESTAMP NULL,
    current_lat DECIMAL(10,7),
    current_lng DECIMAL(10,7),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (donation_id) REFERENCES donations(id) ON DELETE CASCADE,
    FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE CASCADE,
    FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_donation (donation_id),
    INDEX idx_volunteer (volunteer_id),
    INDEX idx_status (status)
) ENGINE=InnoDB;

-- 9. Volunteers
CREATE TABLE volunteers (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT UNIQUE NOT NULL,
    phone VARCHAR(15),
    city VARCHAR(100),
    state VARCHAR(100),
    pincode VARCHAR(10),
    availability JSON,
    vehicle_type VARCHAR(50),
    motivation TEXT,
    status ENUM('pending','verified','rejected','suspended') DEFAULT 'pending',
    points INT DEFAULT 0,
    deliveries_count INT DEFAULT 0,
    current_lat DECIMAL(10,7),
    current_lng DECIMAL(10,7),
    location_updated_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user (user_id),
    INDEX idx_status (status),
    INDEX idx_city (city)
) ENGINE=InnoDB;

-- 10. Volunteer Points Log
CREATE TABLE volunteer_points_log (
    id INT PRIMARY KEY AUTO_INCREMENT,
    volunteer_id INT NOT NULL,
    points INT NOT NULL,
    reason VARCHAR(255),
    pickup_id INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE,
    FOREIGN KEY (pickup_id) REFERENCES pickups(id) ON DELETE SET NULL,
    INDEX idx_volunteer (volunteer_id)
) ENGINE=InnoDB;

-- 11. Stories
CREATE TABLE stories (
    id INT PRIMARY KEY AUTO_INCREMENT,
    author_id INT NOT NULL,
    ngo_id INT,
    title VARCHAR(255) NOT NULL,
    content TEXT,
    excerpt VARCHAR(500),
    images JSON,
    category VARCHAR(50),
    tags JSON,
    status ENUM('pending','published','rejected') DEFAULT 'pending',
    views INT DEFAULT 0,
    likes_count INT DEFAULT 0,
    comments_count INT DEFAULT 0,
    featured BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE SET NULL,
    INDEX idx_status (status),
    INDEX idx_category (category),
    INDEX idx_featured (featured)
) ENGINE=InnoDB;

-- 12. Story Likes
CREATE TABLE story_likes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    story_id INT NOT NULL,
    user_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_like (story_id, user_id)
) ENGINE=InnoDB;

-- 13. Story Comments
CREATE TABLE story_comments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    story_id INT NOT NULL,
    user_id INT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_story (story_id)
) ENGINE=InnoDB;

-- 14. Blog Posts
CREATE TABLE blog_posts (
    id INT PRIMARY KEY AUTO_INCREMENT,
    author_id INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    content TEXT,
    excerpt VARCHAR(500),
    category VARCHAR(50),
    tags JSON,
    cover_image VARCHAR(500),
    status ENUM('draft','published','archived') DEFAULT 'draft',
    views INT DEFAULT 0,
    likes_count INT DEFAULT 0,
    comments_count INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_slug (slug),
    INDEX idx_status (status),
    INDEX idx_category (category)
) ENGINE=InnoDB;

-- 15. Blog Likes
CREATE TABLE blog_likes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    post_id INT NOT NULL,
    user_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES blog_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_like (post_id, user_id)
) ENGINE=InnoDB;

-- 16. Blog Comments
CREATE TABLE blog_comments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    post_id INT NOT NULL,
    user_id INT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES blog_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_post (post_id)
) ENGINE=InnoDB;

-- 17. Payments
CREATE TABLE payments (
    id INT PRIMARY KEY AUTO_INCREMENT,
    donor_id INT,
    ngo_id INT,
    gateway ENUM('razorpay','cashfree') NOT NULL,
    gateway_order_id VARCHAR(255) UNIQUE,
    gateway_payment_id VARCHAR(255),
    amount DECIMAL(10,2) NOT NULL,
    currency VARCHAR(3) DEFAULT 'INR',
    status ENUM('pending','completed','failed','refunded') DEFAULT 'pending',
    message TEXT,
    paid_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (donor_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (ngo_id) REFERENCES ngos(id) ON DELETE SET NULL,
    INDEX idx_status (status),
    INDEX idx_order (gateway_order_id)
) ENGINE=InnoDB;

-- 18. Notifications
CREATE TABLE notifications (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    type VARCHAR(50),
    title VARCHAR(255),
    body TEXT,
    link VARCHAR(500),
    data JSON,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user (user_id, is_read),
    INDEX idx_created (created_at)
) ENGINE=InnoDB;

-- 19. Reports
CREATE TABLE reports (
    id INT PRIMARY KEY AUTO_INCREMENT,
    reporter_id INT NOT NULL,
    target_type VARCHAR(50) NOT NULL,
    target_id INT NOT NULL,
    reason VARCHAR(255),
    description TEXT,
    status ENUM('open','resolved','dismissed') DEFAULT 'open',
    resolved_by INT,
    resolved_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_status (status),
    INDEX idx_target (target_type, target_id)
) ENGINE=InnoDB;

-- 20. Audit Logs
CREATE TABLE audit_logs (
    id INT PRIMARY KEY AUTO_INCREMENT,
    actor_id INT,
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(50),
    target_id INT,
    details JSON,
    ip_address VARCHAR(45),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_actor (actor_id),
    INDEX idx_action (action),
    INDEX idx_created (created_at)
) ENGINE=InnoDB;