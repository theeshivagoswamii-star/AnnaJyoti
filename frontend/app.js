// ============================================
// ANNAJYOTI - Complete Frontend JavaScript
// "Roshni failao, Seva karo"
// VERSION 2.0 - SECURITY FIXED + LIVE STATS
// ============================================

// API Configuration
const API = window.SAHAY_API_URL || 'https://annajyoti-1.onrender.com/api';
const SOCKET_URL = 'https://annajyoti-1.onrender.com';

// ==================== AUTH (COMPLETELY FIXED) ====================
const Auth = {
  getToken() {
    const token = localStorage.getItem('annajyoti_token');
    if (!token || token === 'undefined' || token === 'null') return null;
    return token;
  },

  setToken(token) {
    if (token && token !== 'undefined' && token !== 'null' && token.length > 10) {
      localStorage.setItem('annajyoti_token', token);
    } else {
      console.warn('⚠️ Attempted to save invalid token');
    }
  },

  getRefreshToken() {
    const token = localStorage.getItem('annajyoti_refresh_token');
    if (!token || token === 'undefined' || token === 'null') return null;
    return token;
  },

  setRefreshToken(token) {
    if (token && token !== 'undefined' && token !== 'null') {
      localStorage.setItem('annajyoti_refresh_token', token);
    }
  },

  getUser() {
    try {
      const userStr = localStorage.getItem('annajyoti_user');
      if (!userStr || userStr === 'undefined' || userStr === 'null') return null;
      
      const user = JSON.parse(userStr);
      
      // VALIDATION: Real database IDs are small numbers, timestamps are huge
      if (!user || !user.id || user.id > 10000000) {
        console.warn('⚠️ Invalid user ID detected (fake login), clearing...');
        this.logout();
        return null;
      }
      
      // VALIDATION: Must have email and role
      if (!user.email || !user.role) {
        console.warn('⚠️ Incomplete user data, clearing...');
        this.logout();
        return null;
      }
      
      return user;
    } catch (error) {
      console.error('❌ Error reading user data:', error);
      this.logout();
      return null;
    }
  },

  setUser(user) {
    // VALIDATION: Only save valid user from backend
    if (!user || !user.id || !user.email || !user.role) {
      console.error('❌ Refusing to save invalid user:', user);
      return;
    }
    
    // Check if ID looks fake (timestamp = large number)
    if (user.id > 10000000) {
      console.error('❌ Fake user ID detected:', user.id);
      return;
    }
    
    const safeUser = {
      id: user.id,
      name: user.name || 'User',
      email: user.email,
      phone: user.phone || null,
      role: user.role,
      city: user.city || null,
      state: user.state || null,
      avatar: user.avatar || null
    };
    
    localStorage.setItem('annajyoti_user', JSON.stringify(safeUser));
    console.log('✅ User saved:', safeUser.email, 'Role:', safeUser.role);
  },

  isLoggedIn() {
    const token = this.getToken();
    const user = this.getUser();
    
    // BOTH valid token AND valid user required
    if (!token) return false;
    if (!user) {
      // Clean up orphaned token
      this.clearAll();
      return false;
    }
    if (user.id > 10000000) {
      this.clearAll();
      return false;
    }
    
    return true;
  },

  clearAll() {
    localStorage.removeItem('annajyoti_token');
    localStorage.removeItem('annajyoti_refresh_token');
    localStorage.removeItem('annajyoti_user');
  },

  logout() {
    console.log('🚪 Logging out...');
    this.clearAll();
    
    // Only redirect if not on public pages
    const publicPages = ['index.html', 'login.html', 'register.html', '', 'stories.html', 'impact.html', 'about.html', 'faq.html', 'privacy.html', 'terms.html'];
    const currentPage = window.location.pathname.split('/').pop() || 'index.html';
    
    if (!publicPages.includes(currentPage)) {
      window.location.href = '/login.html';
    } else {
      updateNavAuth();
      toast('Logged out successfully', 'info');
    }
  },

  requireAuth(role = null) {
    if (!this.isLoggedIn()) {
      toast('Please login to continue', 'warn');
      setTimeout(() => {
        window.location.href = '/login.html?redirect=' + encodeURIComponent(window.location.pathname);
      }, 500);
      return false;
    }

    if (role) {
      const user = this.getUser();
      if (!user || user.role !== role) {
        toast('You do not have permission to access this page', 'error');
        setTimeout(() => {
          window.location.href = '/index.html';
        }, 500);
        return false;
      }
    }

    return true;
  },

  getRedirectPath() {
    const user = this.getUser();
    if (!user) return '/login.html';
    
    switch(user.role) {
      case 'admin':
      case 'super_admin':
      case 'moderator':
        return '/admin-panel.html';
      case 'ngo':
        return '/ngo-dashboard.html';
      case 'volunteer':
        return '/volunteer-dashboard.html';
      default:
        return '/donor-dashboard.html';
    }
  }
};

// ==================== HTTP CLIENT (FIXED + LOGGING) ====================
const http = {
  async request(url, options = {}) {
    const token = Auth.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const fullUrl = `${API}${url}`;
      
      const response = await fetch(fullUrl, {
        ...options,
        headers
      });

      // Handle 401 - Token expired
      if (response.status === 401) {
        console.warn('🔄 Token expired, attempting refresh...');
        const refreshToken = Auth.getRefreshToken();
        
        if (refreshToken) {
          try {
            const refreshResponse = await fetch(`${API}/auth/refresh`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ refreshToken })
            });

            if (refreshResponse.ok) {
              const refreshData = await refreshResponse.json();
              Auth.setToken(refreshData.accessToken);
              Auth.setRefreshToken(refreshData.refreshToken);
              
              // Retry original request
              headers['Authorization'] = `Bearer ${refreshData.accessToken}`;
              const retryResponse = await fetch(fullUrl, { ...options, headers });
              
              if (retryResponse.ok) {
                return await retryResponse.json();
              }
            }
          } catch (refreshError) {
            console.error('Token refresh failed:', refreshError);
          }
        }
        
        // Refresh failed or no refresh token
        Auth.logout();
        throw new Error('Session expired. Please login again.');
      }

      // Try to parse JSON
      let data;
      try {
        data = await response.json();
      } catch (parseError) {
        throw new Error('Invalid response from server');
      }
      
      if (!response.ok) {
        throw new Error(data.message || `Request failed (${response.status})`);
      }

      return data;
      
    } catch (error) {
      if (error.name === 'TypeError' && error.message === 'Failed to fetch') {
        throw new Error('Unable to connect to server. Please check your internet connection.');
      }
      throw error;
    }
  },

  get(url, params = {}) {
    const query = new URLSearchParams(params).toString();
    const fullUrl = query ? `${url}?${query}` : url;
    return this.request(fullUrl, { method: 'GET' });
  },

  post(url, data) {
    return this.request(url, { method: 'POST', body: JSON.stringify(data) });
  },

  put(url, data) {
    return this.request(url, { method: 'PUT', body: JSON.stringify(data) });
  },

  patch(url, data) {
    return this.request(url, { method: 'PATCH', body: JSON.stringify(data) });
  },

  del(url) {
    return this.request(url, { method: 'DELETE' });
  },

  async upload(url, formData, onProgress = null) {
    const token = Auth.getToken();
    
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      
      if (onProgress) {
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        });
      }

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error('Invalid server response'));
          }
        } else if (xhr.status === 401) {
          Auth.logout();
          reject(new Error('Session expired'));
        } else {
          try {
            const error = JSON.parse(xhr.responseText);
            reject(new Error(error.message || 'Upload failed'));
          } catch {
            reject(new Error('Upload failed'));
          }
        }
      });

      xhr.addEventListener('error', () => reject(new Error('Network error')));

      xhr.open('POST', `${API}${url}`);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });
  }
};

// ==================== TOAST NOTIFICATIONS ====================
function toast(msg, type = 'info', duration = 4000) {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const icons = {
    success: 'fa-circle-check',
    error: 'fa-circle-xmark',
    warn: 'fa-triangle-exclamation',
    info: 'fa-circle-info'
  };

  const titles = {
    success: 'Success',
    error: 'Error',
    warn: 'Warning',
    info: 'Info'
  };

  const toastEl = document.createElement('div');
  toastEl.className = `toast ${type}`;
  toastEl.innerHTML = `
    <div class="toast-icon"><i class="fa-solid ${icons[type]}"></i></div>
    <div class="toast-body">
      <div class="toast-title">${titles[type]}</div>
      <div class="toast-message">${msg}</div>
    </div>
    <button class="toast-close"><i class="fa-solid fa-xmark"></i></button>
  `;

  container.appendChild(toastEl);
  setTimeout(() => toastEl.classList.add('show'), 10);

  const closeBtn = toastEl.querySelector('.toast-close');
  const removeToast = (el) => {
    el.style.transform = 'translateX(120%)';
    setTimeout(() => el.remove(), 300);
  };
  
  closeBtn.addEventListener('click', () => removeToast(toastEl));
  if (duration > 0) setTimeout(() => removeToast(toastEl), duration);
}

// ==================== MOBILE NAV ====================
function initMobileNav() {
  const toggle = document.querySelector('.mobile-toggle');
  const mobileNav = document.querySelector('.mobile-nav');
  if (!toggle || !mobileNav) return;

  toggle.addEventListener('click', () => {
    mobileNav.classList.toggle('open');
    const icon = toggle.querySelector('i');
    icon.className = mobileNav.classList.contains('open') 
      ? 'fa-solid fa-xmark' 
      : 'fa-solid fa-bars';
  });

  mobileNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      mobileNav.classList.remove('open');
      const icon = toggle.querySelector('i');
      if (icon) icon.className = 'fa-solid fa-bars';
    });
  });
}

// ==================== SIDEBAR TOGGLE ====================
function initSidebarToggle() {
  const toggleBtn = document.querySelector('.mobile-sidebar-toggle');
  const sidebar = document.querySelector('.dash-sidebar');
  if (!toggleBtn || !sidebar) return;

  toggleBtn.addEventListener('click', () => {
    sidebar.classList.toggle('mobile-open');
  });

  const main = document.querySelector('.dash-main');
  if (main) {
    main.addEventListener('click', () => sidebar.classList.remove('mobile-open'));
  }
}

// ==================== ACTIVE NAV ====================
function setActiveNav() {
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  const navLinks = document.querySelectorAll('.nav-links a, .mobile-nav a, .dash-sidebar .nav-item');
  
  navLinks.forEach(link => {
    const href = link.getAttribute('href');
    if (href && href.includes(currentPath)) {
      link.classList.add('active');
    }
  });
}

// ==================== UPDATE NAV AUTH ====================
function updateNavAuth() {
  const loginBtn = document.getElementById('nav-login-btn');
  const registerBtn = document.getElementById('nav-register-btn');
  const userMenu = document.getElementById('user-menu');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const dashboardLink = document.getElementById('dashboard-link');
  const logoutBtns = document.querySelectorAll('#nav-logout-btn, #nav-logout-btn-dash');

  if (Auth.isLoggedIn()) {
    const user = Auth.getUser();
    
    if (loginBtn) loginBtn.style.display = 'none';
    if (registerBtn) registerBtn.style.display = 'none';
    if (userMenu) userMenu.style.display = 'block';
    
    if (userAvatar && user) {
      userAvatar.textContent = (user.name || user.email || 'U').charAt(0).toUpperCase();
    }
    
    if (userName && user) {
      userName.textContent = user.name || user.email;
    }

    if (dashboardLink) {
      dashboardLink.href = Auth.getRedirectPath();
    }
  } else {
    if (loginBtn) loginBtn.style.display = 'inline-flex';
    if (registerBtn) registerBtn.style.display = 'inline-flex';
    if (userMenu) userMenu.style.display = 'none';
  }

  // Logout handlers
  logoutBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      Auth.logout();
    });
  });

  // User menu dropdown
  if (userMenu) {
    const avatarBtn = userMenu.querySelector('.avatar-btn');
    const dropdown = userMenu.querySelector('.dropdown');
    
    if (avatarBtn && dropdown) {
      avatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdown.classList.toggle('show');
      });

      document.addEventListener('click', () => {
        dropdown.classList.remove('show');
      });
    }
  }
}

// ==================== SCROLL ANIMATION ====================
function initScrollAnimation() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('fade-in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

  document.querySelectorAll('.animate-on-scroll').forEach(el => observer.observe(el));
}

// ==================== HELPERS ====================
function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function timeAgo(dateString) {
  const now = new Date();
  const date = new Date(dateString);
  const seconds = Math.floor((now - date) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return formatDate(dateString);
}

function formatCount(num) {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num?.toString() || '0';
}

function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 }).format(amount);
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => toast('Copied!', 'success')).catch(() => toast('Copy failed', 'error'));
}

function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Geolocation not supported')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => reject(new Error('Unable to get location')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function getQueryParam(param) {
  return new URLSearchParams(window.location.search).get(param);
}

// ==================== FORM VALIDATION ====================
function validateEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function validatePhone(phone) { return /^[6-9]\d{9}$/.test(phone); }

function validatePassword(password) {
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*]/.test(password);
  const strength = (hasUpper + hasLower + hasNumber + hasSpecial + (password.length >= 12 ? 1 : 0)) / 5 * 100;
  return {
    isValid: password.length >= 8 && hasUpper && hasLower && hasNumber && hasSpecial,
    strength
  };
}

function showFieldError(input, message) {
  const formGroup = input.closest('.form-group');
  if (!formGroup) return;
  input.classList.add('error');
  let errorEl = formGroup.querySelector('.form-error');
  if (!errorEl) { errorEl = document.createElement('div'); errorEl.className = 'form-error'; formGroup.appendChild(errorEl); }
  errorEl.textContent = message;
}

function clearFieldError(input) {
  input.classList.remove('error');
  const formGroup = input.closest('.form-group');
  if (formGroup) { const errorEl = formGroup.querySelector('.form-error'); if (errorEl) errorEl.remove(); }
}

function initPasswordStrength(inputId, barId) {
  const input = document.getElementById(inputId);
  const bar = document.getElementById(barId);
  if (!input || !bar) return;
  input.addEventListener('input', () => {
    const { strength } = validatePassword(input.value);
    bar.style.width = strength + '%';
    bar.style.background = strength < 40 ? '#E63946' : strength < 70 ? '#E8A040' : '#52B788';
  });
}

function setLoading(button, loading = true) {
  if (loading) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = 'Loading...';
    button.classList.add('btn-loading');
  } else {
    button.disabled = false;
    button.textContent = button.dataset.originalText || button.textContent;
    button.classList.remove('btn-loading');
  }
}

// ==================== LIVE STATS UPDATE ====================
function updateLiveStats(stats) {
  if (!stats) return;
  
  const elements = {
    'stat-meals': stats.mealsSaved,
    'stat-ngos': stats.ngoCount,
    'stat-volunteers': stats.volunteers || stats.volunteerCount,
    'stat-cities': stats.cityCount
  };
  
  Object.entries(elements).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el && value !== undefined) {
      animateNumber(el, value);
    }
  });
}

function animateNumber(element, targetValue) {
  const currentText = element.textContent.replace(/[^0-9.]/g, '');
  const currentValue = parseFloat(currentText) || 0;
  
  if (currentValue === targetValue) return;
  
  const duration = 1000;
  const startTime = performance.now();
  
  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = currentValue + (targetValue - currentValue) * eased;
    
    element.textContent = formatCount(Math.round(current));
    
    if (progress < 1) {
      requestAnimationFrame(update);
    } else {
      element.textContent = formatCount(targetValue);
    }
  }
  
  requestAnimationFrame(update);
}

// ==================== SOCKET.IO (FIXED) ====================
let socket = null;

function initSocket() {
  if (!Auth.isLoggedIn()) return;
  
  if (socket && socket.connected) {
    console.log('Socket already connected');
    return;
  }
  
  console.log('🔌 Connecting to Socket.IO:', SOCKET_URL);
  
  socket = io(SOCKET_URL, {
    auth: { token: Auth.getToken() },
    transports: ['websocket', 'polling'],
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000
  });

  socket.on('connect', () => {
    console.log('✅ Socket connected:', socket.id);
  });

  socket.on('connect_error', (error) => {
    console.error('Socket connection error:', error.message);
  });

  socket.on('notification', (data) => {
    toast(data.body || data.message, 'info', 6000);
    updateNotificationBadge();
  });

  socket.on('stats:updated', (data) => {
    console.log('📊 Live stats received:', data);
    updateLiveStats(data);
  });

  socket.on('donation_status_updated', (data) => {
    toast(`Donation status: ${data.status}`, 'info');
    refreshCurrentPageData();
  });

  socket.on('dashboard:updated', (data) => {
    console.log('Dashboard update:', data);
    refreshCurrentPageData();
  });

  socket.on('disconnect', (reason) => {
    console.log('Socket disconnected:', reason);
  });
  
  socket.on('reconnect', (attemptNumber) => {
    console.log('Socket reconnected after', attemptNumber, 'attempts');
  });
}

function updateNotificationBadge() {
  const badge = document.getElementById('notification-badge');
  if (!badge) return;
  
  if (!Auth.isLoggedIn()) {
    badge.style.display = 'none';
    return;
  }
  
  http.get('/notifications/unread-count')
    .then(data => {
      if (data.count > 0) {
        badge.textContent = data.count > 99 ? '99+' : data.count;
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    })
    .catch(() => { badge.style.display = 'none'; });
}

function refreshCurrentPageData() {
  // Trigger any page-specific refresh functions
  if (typeof loadStats === 'function') loadStats();
  if (typeof loadDashboardStats === 'function') loadDashboardStats();
  if (typeof loadDonations === 'function') loadDonations();
}

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
  console.log('🌾 AnnaJyoti initializing...');
  
  initMobileNav();
  initSidebarToggle();
  setActiveNav();
  updateNavAuth();
  initScrollAnimation();
  
  // Auto-hide flash messages
  document.querySelectorAll('.flash-message').forEach(msg => {
    setTimeout(() => { msg.style.opacity = '0'; setTimeout(() => msg.remove(), 300); }, 5000);
  });
  
  // Initialize socket if logged in
  if (Auth.isLoggedIn()) {
    initSocket();
    updateNotificationBadge();
  }
  
  console.log('✅ AnnaJyoti initialized');
  console.log('   API:', API);
  console.log('   Socket:', SOCKET_URL);
  console.log('   Logged in:', Auth.isLoggedIn());
});
