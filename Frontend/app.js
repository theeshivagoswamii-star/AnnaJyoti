// ============================================
// ANNAJYOTI - Complete Frontend JavaScript
// "Roshni failao, Seva karo"
// ============================================

// API Configuration
const API = window.SAHAY_API_URL || 'https://annajyoti-1.onrender.com/api';

// ==================== AUTH ====================
const Auth = {
  getToken() {
    return localStorage.getItem('annajyoti_token');
  },

  setToken(token) {
    localStorage.setItem('annajyoti_token', token);
  },

  getRefreshToken() {
    return localStorage.getItem('annajyoti_refresh_token');
  },

  setRefreshToken(token) {
    localStorage.setItem('annajyoti_refresh_token', token);
  },

  getUser() {
    const user = localStorage.getItem('annajyoti_user');
    return user ? JSON.parse(user) : null;
  },

  setUser(user) {
    localStorage.setItem('annajyoti_user', JSON.stringify(user));
  },

  isLoggedIn() {
    return !!this.getToken();
  },

  logout() {
    localStorage.removeItem('annajyoti_token');
    localStorage.removeItem('annajyoti_refresh_token');
    localStorage.removeItem('annajyoti_user');
    window.location.href = '/login.html';
  },

  requireAuth(role = null) {
    if (!this.isLoggedIn()) {
      window.location.href = '/login.html?redirect=' + encodeURIComponent(window.location.pathname);
      return false;
    }

    if (role) {
      const user = this.getUser();
      if (!user || user.role !== role) {
        window.location.href = '/login.html';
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

// ==================== HTTP CLIENT ====================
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
      const response = await fetch(`${API}${url}`, {
        ...options,
        headers
      });

      // Handle 401 - try token refresh
      if (response.status === 401 && Auth.getRefreshToken()) {
        const refreshResponse = await fetch(`${API}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: Auth.getRefreshToken() })
        });

        if (refreshResponse.ok) {
          const data = await refreshResponse.json();
          Auth.setToken(data.accessToken);
          Auth.setRefreshToken(data.refreshToken);
          
          headers['Authorization'] = `Bearer ${data.accessToken}`;
          const retryResponse = await fetch(`${API}${url}`, {
            ...options,
            headers
          });
          return await retryResponse.json();
        } else {
          Auth.logout();
        }
      }

      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.message || 'Something went wrong');
      }

      return data;
    } catch (error) {
      if (error.name === 'TypeError' && error.message === 'Failed to fetch') {
        throw new Error('Network error. Please check your connection.');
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
    return this.request(url, {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  put(url, data) {
    return this.request(url, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  patch(url, data) {
    return this.request(url, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
  },

  del(url) {
    return this.request(url, { method: 'DELETE' });
  },

  async upload(url, formData, onProgress = null) {
    const token = Auth.getToken();
    
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      
      xhr.upload.addEventListener('progress', (e) => {
        if (onProgress && e.lengthComputable) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          try {
            const error = JSON.parse(xhr.responseText);
            reject(new Error(error.message || 'Upload failed'));
          } catch {
            reject(new Error('Upload failed'));
          }
        }
      });

      xhr.addEventListener('error', () => reject(new Error('Upload failed')));

      xhr.open('POST', `${API}${url}`);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });
  }
};

// ==================== TOAST ====================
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
    <div class="toast-icon">
      <i class="fa-solid ${icons[type]}"></i>
    </div>
    <div class="toast-body">
      <div class="toast-title">${titles[type]}</div>
      <div class="toast-message">${msg}</div>
    </div>
    <button class="toast-close">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;

  container.appendChild(toastEl);

  setTimeout(() => toastEl.classList.add('show'), 10);

  const closeBtn = toastEl.querySelector('.toast-close');
  closeBtn.addEventListener('click', () => removeToast(toastEl));

  if (duration > 0) {
    setTimeout(() => removeToast(toastEl), duration);
  }

  function removeToast(el) {
    el.style.transform = 'translateX(120%)';
    setTimeout(() => el.remove(), 300);
  }
}

// ==================== MOBILE NAV ====================
function initMobileNav() {
  const toggle = document.querySelector('.mobile-toggle');
  const mobileNav = document.querySelector('.mobile-nav');

  if (!toggle || !mobileNav) return;

  toggle.addEventListener('click', () => {
    mobileNav.classList.toggle('open');
    const icon = toggle.querySelector('i');
    if (mobileNav.classList.contains('open')) {
      icon.className = 'fa-solid fa-xmark';
    } else {
      icon.className = 'fa-solid fa-bars';
    }
  });

  // Close on link click
  mobileNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      mobileNav.classList.remove('open');
      toggle.querySelector('i').className = 'fa-solid fa-bars';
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

  // Close on main content click
  const main = document.querySelector('.dash-main');
  if (main) {
    main.addEventListener('click', () => {
      sidebar.classList.remove('mobile-open');
    });
  }
}

// ==================== ACTIVE NAV ====================
function setActiveNav() {
  const currentPath = window.location.pathname.split('/').pop();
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
  const logoutBtn = document.getElementById('nav-logout-btn');

  if (Auth.isLoggedIn()) {
    const user = Auth.getUser();
    
    if (loginBtn) loginBtn.style.display = 'none';
    if (registerBtn) registerBtn.style.display = 'none';
    if (userMenu) userMenu.style.display = 'block';
    
    if (userAvatar && user) {
      userAvatar.textContent = (user.name || user.email).charAt(0).toUpperCase();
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

  // Logout handler
  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      Auth.logout();
    });
  }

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
  }, {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
  });

  document.querySelectorAll('.animate-on-scroll').forEach(el => {
    observer.observe(el);
  });
}

// ==================== HELPERS ====================
function formatDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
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
  return num.toString();
}

function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0
  }).format(amount);
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => {
    toast('Copied to clipboard!', 'success');
  }).catch(() => {
    toast('Failed to copy', 'error');
  });
}

function getCurrentLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
      },
      (error) => {
        reject(new Error('Unable to get location'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function getQueryParam(param) {
  const params = new URLSearchParams(window.location.search);
  return params.get(param);
}

// ==================== FORM VALIDATION ====================
function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePhone(phone) {
  return /^[6-9]\d{9}$/.test(phone);
}

function validatePassword(password) {
  const minLength = 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[!@#$%^&*]/.test(password);
  
  return {
    isValid: password.length >= minLength && hasUpper && hasLower && hasNumber && hasSpecial,
    strength: (hasUpper + hasLower + hasNumber + hasSpecial + (password.length >= 12 ? 1 : 0)) / 5 * 100
  };
}

function showFieldError(input, message) {
  const formGroup = input.closest('.form-group');
  if (!formGroup) return;
  
  input.classList.add('error');
  
  let errorEl = formGroup.querySelector('.form-error');
  if (!errorEl) {
    errorEl = document.createElement('div');
    errorEl.className = 'form-error';
    formGroup.appendChild(errorEl);
  }
  
  errorEl.textContent = message;
}

function clearFieldError(input) {
  input.classList.remove('error');
  
  const formGroup = input.closest('.form-group');
  if (formGroup) {
    const errorEl = formGroup.querySelector('.form-error');
    if (errorEl) errorEl.remove();
  }
}

// ==================== PASSWORD STRENGTH ====================
function initPasswordStrength(inputId, barId) {
  const input = document.getElementById(inputId);
  const bar = document.getElementById(barId);
  
  if (!input || !bar) return;
  
  input.addEventListener('input', () => {
    const { strength } = validatePassword(input.value);
    bar.style.width = strength + '%';
    
    if (strength < 40) bar.style.background = '#E63946';
    else if (strength < 70) bar.style.background = '#E8A040';
    else bar.style.background = '#52B788';
  });
}

// ==================== LOADING STATE ====================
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

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initSidebarToggle();
  setActiveNav();
  updateNavAuth();
  initScrollAnimation();
  
  // Auto-hide flash messages
  document.querySelectorAll('.flash-message').forEach(msg => {
    setTimeout(() => {
      msg.style.opacity = '0';
      setTimeout(() => msg.remove(), 300);
    }, 5000);
  });
});

// ==================== SOCKET.IO ====================
let socket = null;

function initSocket() {
  if (!Auth.isLoggedIn()) return;
  
  const socketUrl = window.SAHAY_API_URL 
    ? window.SAHAY_API_URL.replace('/api', '') 
    : 'https://annajyoti-1.onrender.com/api';
  
  socket = io(socketUrl, {
    auth: {
      token: Auth.getToken()
    }
  });

  socket.on('connect', () => {
    console.log('Socket connected');
  });

  socket.on('notification', (data) => {
    toast(data.body, 'info', 6000);
    updateNotificationBadge();
  });

  socket.on('donation_status_updated', (data) => {
    toast(`Donation #${data.donationId} status updated to ${data.status}`, 'info');
  });

  socket.on('disconnect', () => {
    console.log('Socket disconnected');
  });
}

function updateNotificationBadge() {
  const badge = document.getElementById('notification-badge');
  if (!badge) return;
  
  http.get('/notifications/unread-count')
    .then(data => {
      if (data.count > 0) {
        badge.textContent = data.count;
        badge.style.display = 'flex';
      } else {
        badge.style.display = 'none';
      }
    })
    .catch(() => {});
}

// Initialize socket on auth pages
if (Auth.isLoggedIn()) {
  initSocket();
}
