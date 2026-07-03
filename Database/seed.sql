-- ============================================
-- ANNAJYOTI - Seed Data
-- ============================================

USE annajyoti_db;

-- ============================================
-- USERS
-- ============================================

-- Super Admin
INSERT INTO users (name, email, password, phone, role, status, city, state, email_verified) VALUES
('Super Admin', 'admin@annajyoti.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543210', 'super_admin', 'active', 'Lucknow', 'Uttar Pradesh', TRUE);

-- Donors
INSERT INTO users (name, email, password, phone, role, status, city, state, email_verified) VALUES
('Priya Sharma', 'priya@example.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543211', 'donor', 'active', 'Lucknow', 'Uttar Pradesh', TRUE),
('Rahul Verma', 'rahul@example.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543212', 'volunteer', 'active', 'Lucknow', 'Uttar Pradesh', TRUE),
('Meera Gupta', 'meera@example.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543213', 'donor', 'active', 'Varanasi', 'Uttar Pradesh', TRUE);

-- NGO Coordinator
INSERT INTO users (name, email, password, phone, role, status, city, state, email_verified) VALUES
('Amit Kumar', 'ngo@hopefoundation.org', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543214', 'ngo', 'active', 'Lucknow', 'Uttar Pradesh', TRUE),
('Sunita Devi', 'ngo@helpinghands.org', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543215', 'ngo', 'active', 'Varanasi', 'Uttar Pradesh', TRUE);

-- Volunteers (users with volunteer role)
INSERT INTO users (name, email, password, phone, role, status, city, state, email_verified) VALUES
('Vikram Patel', 'vikram@example.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543216', 'volunteer', 'active', 'Kanpur', 'Uttar Pradesh', TRUE),
('Anita Singh', 'anita@example.com', '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfMQkf9kD4Gq0KxHQOjMBkE5LJVq5PCy', '9876543217', 'volunteer', 'active', 'Varanasi', 'Uttar Pradesh', TRUE);

-- ============================================
-- NGOs
-- ============================================

INSERT INTO ngos (coordinator_id, name, slug, registration_type, registration_number, description, phone, website, city, state, pincode, address, focus_areas, service_radius, year_established, status, rating, donations_received, volunteers_count) VALUES
(5, 'Hope Foundation', 'hope-foundation', 'trust', 'LUC/2015/00123', 'Working for underprivileged communities since 2015. We focus on food distribution, child education, and women empowerment across Lucknow.', '9876543214', 'https://www.hopefoundation.org', 'Lucknow', 'Uttar Pradesh', '226001', '123, Civil Lines, Lucknow - 226001', '["Food Distribution","Child Education","Women Empowerment","Skill Development"]', 20, 2015, 'verified', 4.80, 1200, 45),
(6, 'Helping Hands Varanasi', 'helping-hands-varanasi', 'society', 'VNS/2018/00456', 'Dedicated to serving the elderly and homeless in Varanasi. We rescue surplus food, run a clothes bank, and provide shelter to those in need.', '9876543215', 'https://www.helpinghandsvns.org', 'Varanasi', 'Uttar Pradesh', '221005', '45, Assi Ghat, Varanasi - 221005', '["Elderly Care","Food Rescue","Clothes Bank","Shelter"]', 15, 2018, 'verified', 4.70, 850, 32);

-- ============================================
-- VOLUNTEERS
-- ============================================

INSERT INTO volunteers (user_id, phone, city, state, pincode, availability, vehicle_type, motivation, status, points, deliveries_count) VALUES
(3, '9876543212', 'Lucknow', 'Uttar Pradesh', '226001', '["weekday_morning","weekday_evening","weekend_morning"]', 'bike', 'I want to help feed hungry people in my city. Every meal saved matters.', 'verified', 850, 105),
(7, '9876543216', 'Kanpur', 'Uttar Pradesh', '208001', '["weekday_afternoon","weekend_morning","weekend_afternoon"]', 'car', 'Giving back to society through service.', 'verified', 620, 58),
(8, '9876543217', 'Varanasi', 'Uttar Pradesh', '221005', '["weekday_morning","weekday_afternoon","weekend_evening"]', 'bike', 'I believe in zero food waste and want to contribute.', 'verified', 980, 87);

-- ============================================
-- DONATIONS
-- ============================================

INSERT INTO donations (donor_id, title, category, description, quantity, weight_kg, serving_size, pickup_address, city, state, pincode, status, is_urgent, expires_at, claimed_at, delivered_at) VALUES
(2, 'Fresh Vegetable Biryani - 20 servings', 'food_home', 'Freshly prepared vegetable biryani with raita from family dinner. Packed in sealed containers.', 20, 5.20, 20, '123, Gomti Nagar, Lucknow', 'Lucknow', 'Uttar Pradesh', '226010', 'delivered', TRUE, '2024-07-01 02:00:00', '2024-06-30 22:30:00', '2024-06-30 23:30:00'),
(2, 'Winter Clothes Bundle - 50 pieces', 'clothes', 'Gently used winter clothes including sweaters, jackets, and shawls. All washed and packed.', 50, 8.00, NULL, '456, Aliganj, Lucknow', 'Lucknow', 'Uttar Pradesh', '226024', 'delivered', FALSE, NULL, '2024-06-28 16:00:00', '2024-06-28 18:30:00'),
(4, 'School Books - 100 books', 'books', 'NCERT and reference books for classes 6-10. Good condition, some with notes.', 100, 15.50, NULL, '789, Assi Road, Varanasi', 'Varanasi', 'Uttar Pradesh', '221005', 'claimed', FALSE, NULL, '2024-06-25 10:15:00', NULL),
(2, 'Restaurant Surplus - 30 meals', 'food_restaurant', 'Surplus food from Spice Garden Restaurant. Includes dal makhani, naan, rice, and mix veg.', 30, 7.80, 30, '321, Hazratganj, Lucknow', 'Lucknow', 'Uttar Pradesh', '226001', 'available', FALSE, '2024-07-01 22:00:00', NULL, NULL),
(4, 'Furniture Set - Study Table & Chair', 'furniture', 'Wooden study table and chair in good condition. Minor scratches but fully functional.', 2, 12.00, NULL, '567, Lanka, Varanasi', 'Varanasi', 'Uttar Pradesh', '221005', 'available', FALSE, NULL, NULL, NULL);

-- ============================================
-- DONATION CLAIMS
-- ============================================

INSERT INTO donation_claims (donation_id, ngo_id, status, scheduled_pickup_time, notes) VALUES
(1, 1, 'accepted', '2024-06-30 22:45:00', 'We can distribute this to Asha Kiran Orphanage tonight.'),
(2, 1, 'accepted', '2024-06-28 16:30:00', 'Winter clothes will be distributed to homeless shelters.'),
(3, 2, 'accepted', '2024-06-25 11:00:00', 'Books will be used for our community library project.');

-- ============================================
-- PICKUPS
-- ============================================

INSERT INTO pickups (donation_id, ngo_id, volunteer_id, status, scheduled_at, assigned_at, delivered_at) VALUES
(1, 1, 3, 'delivered', '2024-06-30 22:45:00', '2024-06-30 22:30:00', '2024-06-30 23:30:00'),
(2, 1, 3, 'delivered', '2024-06-28 16:30:00', '2024-06-28 16:00:00', '2024-06-28 18:30:00'),
(3, 2, 8, 'in_transit', '2024-06-25 11:00:00', '2024-06-25 10:15:00', NULL);

-- ============================================
-- VOLUNTEER POINTS LOG
-- ============================================

INSERT INTO volunteer_points_log (volunteer_id, points, reason, pickup_id) VALUES
(1, 10, 'Delivery completed - Pickup #1', 1),
(1, 10, 'Delivery completed - Pickup #2', 2),
(3, 10, 'Pickup accepted - Pickup #3', 3);

-- ============================================
-- STORIES
-- ============================================

INSERT INTO stories (author_id, ngo_id, title, content, excerpt, category, tags, status, views, likes_count, comments_count, featured) VALUES
(2, NULL, 'Wedding Food Feeds 200 Children in Lucknow Orphanage', 'It was the night of my sister''s wedding in Lucknow. Like most Indian weddings, we had arranged food for about 500 guests. However, due to unexpected rains, only about 350 guests could make it. We were left with food for almost 150 people, and the thought of it going to waste was heartbreaking.\n\nMy cousin told me about AnnaJyoti. At 10 PM, I quickly created an account and posted the details. Within 30 minutes, Hope Foundation claimed the donation. A volunteer named Rahul arrived at 10:45 PM with proper containers. By 11:30 PM, he sent photos of 200 smiling children at Asha Kiran Orphanage enjoying the meal.\n\nThis platform is truly a blessing. It connects those who have surplus with those who have need, seamlessly and quickly.', 'Excess wedding food picked up within 30 minutes and distributed to 200 children.', 'Food', '["wedding","food-donation","lucknow"]', 'published', 1245, 89, 12, TRUE),
(1, 1, 'Books Create a Library for Slum Children', 'Hope Foundation received 500+ books through AnnaJyoti in just two weeks. Donors from across Lucknow contributed textbooks, storybooks, and reference materials. With these books, we have started a small community library in the Daliganj slum area that now serves 80 children daily.\n\nThe children come every evening after school to read and study. Many of them had never owned a book before. The joy on their faces when they open a new book is indescribable. Thank you to all the donors who made this possible!', '500+ books received through AnnaJyoti, serving 80 children daily in a community library.', 'Books', '["books","education","community-library"]', 'published', 890, 67, 8, FALSE);

-- ============================================
-- BLOG POSTS
-- ============================================

INSERT INTO blog_posts (author_id, title, slug, content, excerpt, category, tags, status, views, likes_count, comments_count) VALUES
(1, 'How AnnaJyoti Saved 10,000 Meals in 6 Months', 'how-annajyoti-saved-10000-meals', 'In January 2024, AnnaJyoti was launched in Lucknow with a simple mission: connect those who have surplus food with those who need it most. What started as a small initiative with just 5 partner NGOs has now grown into a movement spanning 48+ cities across India.\n\nIn our first 6 months, we have achieved remarkable milestones: 12,847 meals saved, 8,420 kg of food rescued from landfills, 156 verified NGO partners onboarded, and 2,340 active volunteers registered. Each number represents real impact in real communities.', 'A look at our journey from a small initiative in Lucknow to a growing movement across India.', 'impact', '["impact","milestones","growth"]', 'published', 1230, 47, 8),
(1, '5 Tips for Safe Food Donation', '5-tips-safe-food-donation', 'Donating food is a noble act, but it is important to ensure the food is safe for consumption. Here are 5 tips to keep in mind:\n\n1. Donate fresh food that has been stored properly\n2. Use clean, sealed containers for packaging\n3. Label with preparation time and contents\n4. Keep hot food hot and cold food cold\n5. Donate within 2 hours of cooking if unrefrigerated\n\nBy following these simple guidelines, you can ensure your donation brings joy, not illness.', 'Learn how to ensure your food donation is safe, hygienic, and ready for distribution.', 'tips', '["food-safety","donation-tips","guidelines"]', 'published', 890, 34, 5);

-- ============================================
-- NOTIFICATIONS
-- ============================================

INSERT INTO notifications (user_id, type, title, body, link, is_read) VALUES
(2, 'donation_claimed', 'Donation Claimed!', 'Hope Foundation has claimed your food donation. A volunteer will pick it up soon.', '/donation-detail.html?id=1', FALSE),
(2, 'donation_delivered', 'Donation Delivered!', 'Your food donation has been delivered to Hope Foundation. 20 people will be fed tonight!', '/donation-detail.html?id=1', TRUE),
(3, 'pickup_request', 'New Pickup Available', 'A food donation near Gomti Nagar needs pickup. 3.2 km from your location.', '/volunteer-dashboard.html', FALSE),
(5, 'ngo_verified', 'NGO Verified!', 'Congratulations! Hope Foundation has been verified. You can now claim donations.', '/ngo-dashboard.html', TRUE);

-- ============================================
-- REPORTS (Sample)
-- ============================================

INSERT INTO reports (reporter_id, target_type, target_id, reason, description, status) VALUES
(2, 'donation', 4, 'inappropriate_content', 'The description contains inaccurate quantity information.', 'open');

-- ============================================
-- AUDIT LOGS
-- ============================================

INSERT INTO audit_logs (actor_id, action, target_type, target_id, details, ip_address) VALUES
(1, 'ngo_verified', 'ngo', 1, '{"status":"verified","reviewed_by":"Super Admin"}', '192.168.1.1'),
(1, 'ngo_verified', 'ngo', 2, '{"status":"verified","reviewed_by":"Super Admin"}', '192.168.1.1'),
(1, 'user_created', 'user', 2, '{"role":"donor","email":"priya@example.com"}', '192.168.1.1');