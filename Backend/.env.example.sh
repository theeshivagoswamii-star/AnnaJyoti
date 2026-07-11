# ============================================
# PRODUCTION ENVIRONMENT VARIABLES
# Render Dashboard mein ye set karo
# ============================================

NODE_ENV=production
PORT=5000
FRONTEND_URL=https://www.annajyoti.com
BACKEND_URL=https://annajyoti-1.onrender.com

# Database - Railway se copy karo
DB_HOST=your_railway_mysql_host.railway.app
DB_PORT=3306
DB_NAME=annajyoti_db
DB_USER=root
DB_PASS=your_railway_mysql_password

# JWT - Generate karo (niche command di hai)
JWT_SECRET=a7f3c9e1b2d4f6a8c0e2d4f6a8b0c2e4d6f8a0b2c4e6f8a0b2c4e6f8a0b2c4
JWT_REFRESH_SECRET=b8d4f6a8c0e2d4f6a8b0c2e4d6f8a0b2c4e6f8a0b2c4e6f8a0b2c4e6f8
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES=7d

# Security
BCRYPT_ROUNDS=10
CORS_ORIGINS=https://www.annajyoti.com,https://annajyoti.com,http://localhost:3000
RATE_LIMIT_MAX=100
PLATFORM_FEE_PERCENT=0

# Redis, Email, SMS, Payments - Optional (blank chhod do)
REDIS_URL=
REDIS_PASSWORD=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_MESSAGING_SERVICE_SID=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
CASHFREE_APP_ID=
CASHFREE_SECRET_KEY=
CASHFREE_ENV=sandbox
SUPABASE_URL=
SUPABASE_SERVICE_KEY=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=
