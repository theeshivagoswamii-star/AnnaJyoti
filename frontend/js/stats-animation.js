/**
 * AnnaJyoti - Stats Counter Animation
 * Smooth number counting animation for stats
 */

const StatsAnimation = {
    animatedElements: new Set(),
    observer: null,

    init() {
        this.observer = new IntersectionObserver(
            (entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        this.animateElement(entry.target);
                        this.observer.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.3 }
        );

        document.querySelectorAll('[data-count]').forEach(el => {
            this.observer.observe(el);
        });

        document.querySelectorAll('.stat-number').forEach(el => {
            this.observer.observe(el);
        });
    },

    animateElement(element) {
        const targetText = element.textContent.trim();
        const targetNumber = parseInt(targetText.replace(/[^0-9.]/g, ''));
        
        if (isNaN(targetNumber)) return;

        const suffix = targetText.replace(/[0-9.,]/g, '');
        const duration = 2000;
        const startTime = performance.now();
        const startValue = 0;

        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            const eased = 1 - Math.pow(1 - progress, 4);
            const current = Math.round(startValue + (targetNumber - startValue) * eased);
            
            element.textContent = this.formatNumber(current) + suffix;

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

    updateLive(elementId, newValue, suffix = '') {
        const element = document.getElementById(elementId);
        if (!element) return;

        const currentText = element.textContent.replace(/[^0-9.]/g, '');
        const current = parseInt(currentText) || 0;
        
        if (current === newValue) return;

        const duration = 1000;
        const startTime = performance.now();

        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const displayValue = Math.round(current + (newValue - current) * eased);
            
            element.textContent = this.formatNumber(displayValue) + suffix;

            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };

        requestAnimationFrame(animate);
    }
};

window.StatsAnimation = StatsAnimation;