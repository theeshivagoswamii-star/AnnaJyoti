const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
require('dotenv').config();

let io = null;
const connectedUsers = new Map();
const donationRooms = new Map();
const pickupRooms = new Map();

function initSocket(server) {
    io = new Server(server, {
        cors: {
            origin: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
            methods: ['GET', 'POST'],
            credentials: true
        },
        pingTimeout: 60000,
        pingInterval: 25000
    });

    // Authentication middleware
    io.use((socket, next) => {
        const token = socket.handshake.auth.token;
        
        if (!token) {
            return next(new Error('Authentication required'));
        }

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret');
            socket.userId = decoded.userId || decoded.id;
            socket.userRole = decoded.role;
            next();
        } catch (error) {
            next(new Error('Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        const userId = socket.userId;
        console.log(`✅ Socket connected: User ${userId} (${socket.userRole})`);

        // Store user connection
        connectedUsers.set(userId.toString(), socket.id);

        // Join user's personal room for notifications
        socket.join(`user:${userId}`);

        // Handle joining donation room
        socket.on('join_donation_room', (donationId) => {
            if (donationId) {
                socket.join(`donation:${donationId}`);
                donationRooms.set(socket.id, donationId);
                console.log(`User ${userId} joined donation room: ${donationId}`);
            }
        });

        // Handle joining pickup room
        socket.on('join_pickup_room', (pickupId) => {
            if (pickupId) {
                socket.join(`pickup:${pickupId}`);
                pickupRooms.set(socket.id, pickupId);
                console.log(`User ${userId} joined pickup room: ${pickupId}`);
            }
        });

        // Handle volunteer location updates
        socket.on('update_location', (data) => {
            if (socket.userRole === 'volunteer' && data.lat && data.lng) {
                const locationData = {
                    userId: userId,
                    lat: data.lat,
                    lng: data.lng,
                    timestamp: new Date().toISOString()
                };

                // Broadcast to relevant pickup room
                const pickupId = pickupRooms.get(socket.id);
                if (pickupId) {
                    io.to(`pickup:${pickupId}`).emit('volunteer_location', locationData);
                }
            }
        });

        // Handle notification read
        socket.on('notification_read', (notificationId) => {
            if (notificationId) {
                console.log(`User ${userId} read notification: ${notificationId}`);
            }
        });

        // Handle disconnect
        socket.on('disconnect', () => {
            console.log(`Socket disconnected: User ${userId}`);
            connectedUsers.delete(userId.toString());
            donationRooms.delete(socket.id);
            pickupRooms.delete(socket.id);
        });
    });

    console.log('✅ Socket.IO initialized');
    return io;
}

function getIO() {
    if (!io) {
        throw new Error('Socket.IO not initialized. Call initSocket first.');
    }
    return io;
}

function sendToUser(userId, event, data) {
    if (!io) return;
    const socketId = connectedUsers.get(userId.toString());
    if (socketId) {
        io.to(socketId).emit(event, data);
    }
    // Also emit to user's room
    io.to(`user:${userId}`).emit(event, data);
}

function sendToDonationRoom(donationId, event, data) {
    if (!io) return;
    io.to(`donation:${donationId}`).emit(event, data);
}

function sendToPickupRoom(pickupId, event, data) {
    if (!io) return;
    io.to(`pickup:${pickupId}`).emit(event, data);
}

function broadcastToAll(event, data) {
    if (!io) return;
    io.emit(event, data);
}

function getConnectedUsersCount() {
    return connectedUsers.size;
}

module.exports = {
    initSocket,
    getIO,
    sendToUser,
    sendToDonationRoom,
    sendToPickupRoom,
    broadcastToAll,
    getConnectedUsersCount
};