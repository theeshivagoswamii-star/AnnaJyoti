/**
 * AnnaJyoti - Unified Socket Client
 * Production Version for annajyoti.com
 * Handles all real-time communication with annajyoti-1.onrender.com
 */

const SocketClient = {
    socket: null,
    isConnected: false,
    listeners: {},
    reconnectAttempts: 0,
    maxReconnectAttempts: 10,

    init() {
        if (!Auth.isLoggedIn()) {
            console.log('🔌 Socket: User not logged in, skipping connection');
            return;
        }

        // PRODUCTION: Use Render backend URL
        const isLocalhost = window.location.hostname === 'localhost' || 
                           window.location.hostname === '127.0.0.1';
        
        const socketUrl = isLocalhost 
            ? 'http://localhost:5000'
            : 'https://annajyoti-1.onrender.com';

        console.log('🔌 Socket: Connecting to', socketUrl);

        try {
            this.socket = io(socketUrl, {
                auth: { 
                    token: Auth.getToken() 
                },
                reconnection: true,
                reconnectionDelay: 1000,
                reconnectionDelayMax: 5000,
                reconnectionAttempts: this.maxReconnectAttempts,
                transports: ['websocket', 'polling'],
                secure: !isLocalhost,
                timeout: 20000,
                forceNew: false
            });

            this.setupListeners();
        } catch (error) {
            console.error('🔌 Socket: Initialization error:', error.message);
        }
    },

    setupListeners() {
        if (!this.socket) return;

        // Connection events
        this.socket.on('connect', () => {
            this.isConnected = true;
            this.reconnectAttempts = 0;
            console.log('🔌 Socket connected:', this.socket.id);
            
            // Emit ready event
            this.emit('connection:ready', { 
                socketId: this.socket.id,
                timestamp: new Date().toISOString()
            });
        });

        this.socket.on('disconnect', (reason) => {
            this.isConnected = false;
            console.log('🔌 Socket disconnected:', reason);
            
            if (reason === 'io server disconnect') {
                // Server ne disconnect kiya, reconnect try karo
                setTimeout(() => {
                    if (this.socket) {
                        this.socket.connect();
                    }
                }, 5000);
            }
        });

        this.socket.on('reconnect', (attemptNumber) => {
            this.isConnected = true;
            this.reconnectAttempts = attemptNumber;
            console.log('🔌 Socket reconnected after', attemptNumber, 'attempts');
        });

        this.socket.on('reconnect_error', (error) => {
            console.error('🔌 Socket reconnect error:', error.message);
        });

        this.socket.on('reconnect_failed', () => {
            console.error('🔌 Socket reconnect failed after max attempts');
            this.isConnected = false;
        });

        this.socket.on('connect_error', (error) => {
            console.error('🔌 Socket connection error:', error.message);
            this.isConnected = false;
        });

        // Custom events
        this.socket.on('stats:updated', (stats) => {
            console.log('📊 Stats update received');
            this.emit('stats:updated', stats);
            this.updateStatsUI(stats);
        });

        this.socket.on('dashboard:updated', (data) => {
            console.log('📊 Dashboard update received');
            this.emit('dashboard:updated', data);
        });

        this.socket.on('donation:status_changed', (data) => {
            console.log('📦 Donation status changed:', data.newStatus);
            this.emit('donation:status_changed', data);
            this.showStatusNotification(data);
        });

        this.socket.on('pickup:status_changed', (data) => {
            console.log('🚚 Pickup status changed:', data.status);
            this.emit('pickup:status_changed', data);
        });

        this.socket.on('volunteer_location', (data) => {
            this.emit('volunteer_location', data);
        });

        this.socket.on('new_donation_nearby', (data) => {
            console.log('🍚 New donation nearby:', data.title);
            this.emit('new_donation_nearby', data);
            
            if (typeof toast !== 'undefined') {
                toast(
                    `🍚 New donation: ${data.title} (${data.city})`, 
                    'info', 
                    8000
                );
            }
        });

        this.socket.on('notification', (data) => {
            console.log('🔔 Notification:', data.title);
            this.emit('notification', data);
            
            if (typeof toast !== 'undefined') {
                toast(data.body || data.title, 'info', 6000);
            }
            
            // Update notification badge
            this.updateNotificationBadge();
        });
    },

    updateStatsUI(stats) {
        if (!stats) return;

        const elements = {
            'stat-meals': stats.mealsSaved,
            'stat-ngos': stats.verifiedNgos,
            'stat-volunteers': stats.activeVolunteers,
            'stat-cities': stats.citiesCovered
        };

        Object.entries(elements).forEach(([id, value]) => {
            const el = document.getElementById(id);
            if (el && value !== undefined && value !== null) {
                const currentValue = parseInt(
                    (el.textContent || '0').replace(/[^0-9]/g, '')
                ) || 0;
                
                if (currentValue !== value) {
                    this.animateNumber(el, currentValue, value);
                }
            }
        });
    },

    animateNumber(element, start, end) {
        if (start === end || !element) return;

        const duration = 1500;
        const startTime = performance.now();

        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            const current = Math.round(start + (end - start) * eased);
            
            element.textContent = this.formatNumber(current);

            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };

        requestAnimationFrame(animate);
    },

    formatNumber(num) {
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return num.toLocaleString('en-IN');
        return num.toString();
    },

    showStatusNotification(data) {
        const statusConfig = {
            'claimed':       { emoji: '📋', label: 'Donation Claimed' },
            'in_transit':    { emoji: '🚚', label: 'Pickup in Progress' },
            'picked_up':     { emoji: '📦', label: 'Item Picked Up' },
            'delivered':     { emoji: '✅', label: 'Delivery Complete!' },
            'cancelled':     { emoji: '❌', label: 'Cancelled' },
            'available':     { emoji: '🔄', label: 'Available Again' },
            'expired':       { emoji: '⏰', label: 'Expired' }
        };

        const config = statusConfig[data.newStatus] || { emoji: '📢', label: 'Status Updated' };

        if (typeof toast !== 'undefined') {
            toast(
                `${config.emoji} ${config.label}: ${data.title || 'Donation'}`,
                data.newStatus === 'delivered' ? 'success' : 'info',
                8000
            );
        }
    },

    updateNotificationBadge() {
        const badge = document.getElementById('notification-badge');
        if (!badge) return;

        if (typeof http !== 'undefined') {
            http.get('/notifications/unread-count')
                .then(data => {
                    if (data && data.count > 0) {
                        badge.textContent = data.count > 99 ? '99+' : data.count;
                        badge.style.display = 'flex';
                    } else {
                        badge.style.display = 'none';
                    }
                })
                .catch(() => {
                    badge.style.display = 'none';
                });
        }
    },

    // Room management
    joinDonationRoom(donationId) {
        if (this.socket && this.isConnected && donationId) {
            this.socket.emit('join_donation_room', donationId);
            console.log('🏠 Joined donation room:', donationId);
        }
    },

    joinPickupRoom(pickupId) {
        if (this.socket && this.isConnected && pickupId) {
            this.socket.emit('join_pickup_room', pickupId);
            console.log('🏠 Joined pickup room:', pickupId);
        }
    },

    updateLocation(lat, lng) {
        if (this.socket && this.isConnected && lat && lng) {
            this.socket.emit('update_location', { lat, lng });
        }
    },

    // Event system
    on(event, callback) {
        if (!this.listeners[event]) {
            this.listeners[event] = [];
        }
        this.listeners[event].push(callback);
    },

    off(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
        }
    },

    emit(event, data) {
        if (this.listeners[event]) {
            this.listeners[event].forEach(callback => {
                try {
                    callback(data);
                } catch (error) {
                    console.error(`SocketClient listener error [${event}]:`, error);
                }
            });
        }
    },

    // Cleanup
    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
            this.isConnected = false;
            this.listeners = {};
        }
    },

    // Reconnect manually
    reconnect() {
        this.disconnect();
        setTimeout(() => this.init(), 1000);
    }
};

// Global access
window.SocketClient = SocketClient;