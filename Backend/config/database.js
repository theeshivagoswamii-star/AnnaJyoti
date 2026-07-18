let pool = null;
let dbAvailable = false;

try {
    const mysql = require('mysql2/promise');
    
    pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT) || 3306,
        database: process.env.DB_NAME || 'annajyoti_db',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASS || '',
        waitForConnections: true,
        connectionLimit: 5,
        connectTimeout: 5000
    });
    
    dbAvailable = true;
    console.log('✅ Database configured');
} catch (err) {
    console.warn('⚠️ Database not available, running without DB');
}

module.exports = {
    getPool: () => pool,
    isAvailable: () => dbAvailable
};
