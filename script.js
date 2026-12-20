// Dark Mode functionality
function initDarkMode() {
    const darkModeToggle = document.getElementById('dark-mode-toggle');
    const body = document.body;
    const icon = darkModeToggle.querySelector('i');
    
    // Check for saved theme preference or default to light mode
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    // The phone browser's own bar takes the navbar's colour (the two
    // <meta name="theme-color"> tags cover the time before this runs)
    function syncThemeColor() {
        const color = body.classList.contains('dark-mode') ? '#1A1815' : '#FAF7F2';
        document.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
            meta.setAttribute('content', color);
        });
    }

    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
        body.classList.add('dark-mode');
        icon.className = 'fas fa-sun';
    } else {
        body.classList.remove('dark-mode');
        icon.className = 'fas fa-moon';
    }
    syncThemeColor();
    
    // Toggle dark mode
    darkModeToggle.addEventListener('click', function() {
        body.classList.toggle('dark-mode');
        
        if (body.classList.contains('dark-mode')) {
            icon.className = 'fas fa-sun';
            localStorage.setItem('theme', 'dark');
        } else {
            icon.className = 'fas fa-moon';
            localStorage.setItem('theme', 'light');
        }
        syncThemeColor();
    });
}

// Live previews (the paper PDFs and the project sites embedded in the two
// carousels) are for desktop only. Phones and touch screens get the static
// venue tile instead: a dozen embedded documents cost mobile data and battery,
// and Android does not draw a PDF inside a page at all. The carousels ask
// livePreviews.on() before they build an embed, and livePreviews.whenOn(fn)
// runs fn if the window later becomes a desktop one (a narrow window widened).
window.livePreviews = (function() {
    const mq = window.matchMedia('(max-width: 820px), (pointer: coarse)');
    const waiting = [];
    function sync() {
        document.documentElement.classList.toggle('static-previews', mq.matches);
        if (!mq.matches) {
            waiting.splice(0).forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
        }
    }
    if (mq.addEventListener) { mq.addEventListener('change', sync); } else { mq.addListener(sync); }
    sync();
    return {
        on: function() { return !mq.matches; },
        whenOn: function(fn) { if (!mq.matches) { fn(); } else { waiting.push(fn); } }
    };
})();

// The two carousels (papers, projects) scroll sideways inside a page that
// scrolls up and down. carouselGuard(viewport, refresh) keeps the first out of
// the way of the second:
//  - A trackpad scroll is rarely straight. The sideways part of an up/down
//    scroll made the browser hand the whole gesture to the carousel, which
//    cannot scroll up or down, so the page stood still. Up/down wheel movement
//    over a carousel now always reaches the page.
//  - A change of layout inside a carousel that is being dragged makes the
//    browser jump back to the slide the drag started on. touching() is true
//    while a finger is on the carousel, so the frame is not resized under it
//    (refresh() runs once the finger is gone), and whenAtRest() resolves when
//    the carousel has stopped moving, for text that arrives late.
// One guard per viewport: a carousel that is set up again gets the same one.
window.carouselGuard = function(viewport, refresh) {
    if (viewport._carouselGuard) {
        viewport._carouselGuard.refresh = refresh;
        return viewport._carouselGuard;
    }
    let fingers = 0;
    let sidewaysAt = -Infinity;
    let movedAt = -Infinity;
    const guard = {
        refresh: refresh,
        touching: function() { return fingers > 0; },
        whenAtRest: function() {
            return new Promise(function(resolve) {
                (function check() {
                    if (!fingers && performance.now() - movedAt > 250) { resolve(); } else { setTimeout(check, 120); }
                })();
            });
        }
    };
    viewport._carouselGuard = guard;
    viewport.addEventListener('scroll', function() { movedAt = performance.now(); }, { passive: true });

    function lifted(e) {
        fingers = e.touches.length;
        if (!fingers && guard.refresh) guard.refresh();
    }
    viewport.addEventListener('touchstart', function(e) { fingers = e.touches.length; }, { passive: true });
    viewport.addEventListener('touchend', lifted, { passive: true });
    viewport.addEventListener('touchcancel', lifted, { passive: true });

    viewport.addEventListener('wheel', function(e) {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
        // the sideways journey reads the wheel itself (journey.js)
        if (document.documentElement.classList.contains('journey-h')) return;
        const ax = Math.abs(e.deltaX);
        const ay = Math.abs(e.deltaY);
        if (ax >= ay) {
            sidewaysAt = e.timeStamp;   // a sideways swipe belongs to the carousel
            return;
        }
        // a straight notch of a mouse wheel reaches the page by itself and keeps
        // its smooth step, unless a sideways swipe has just claimed the gesture
        if (!ax && e.timeStamp - sidewaysAt > 600) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
        try {
            window.scrollBy({ top: e.deltaY * unit, left: 0, behavior: 'instant' });
        } catch (err) {
            window.scrollBy(0, e.deltaY * unit);
        }
    }, { passive: false });

    return guard;
};

// DOM Content Loaded
document.addEventListener('DOMContentLoaded', function() {
    // Initialize all functionality
    initDarkMode();
    initNavigation();
    initScrollEffects();
    initAnimations();
    initContactForm();
    // initStatsCounter(); // Removed - handled by Semantic Scholar integration
    initHeroPause();
    updateLastModified();
});

// Navigation functionality
function initNavigation() {
    const navbar = document.getElementById('navbar');
    const hamburger = document.getElementById('hamburger');
    const navMenu = document.getElementById('nav-menu');
    const navLinks = document.querySelectorAll('.nav-link');

    // Mobile menu: one place that opens and closes it, so the button's state
    // for screen readers and the scroll lock on the page behind never drift
    function setMenu(open) {
        hamburger.classList.toggle('active', open);
        navMenu.classList.toggle('active', open);
        document.body.classList.toggle('nav-open', open);
        hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
        hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }

    hamburger.addEventListener('click', function() {
        setMenu(!navMenu.classList.contains('active'));
    });

    // Close mobile menu when clicking on a link
    navLinks.forEach(link => {
        link.addEventListener('click', function() {
            setMenu(false);
        });
    });

    // ...on Escape (focus goes back to the button)...
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && navMenu.classList.contains('active')) {
            setMenu(false);
            hamburger.focus();
        }
    });

    // ...and when the window grows into the desktop navbar
    const desktopNav = window.matchMedia('(min-width: 769px)');
    const onDesktopNav = function() { if (desktopNav.matches) { setMenu(false); } };
    if (desktopNav.addEventListener) { desktopNav.addEventListener('change', onDesktopNav); } else { desktopNav.addListener(onDesktopNav); }

    // Navbar scroll effect
    window.addEventListener('scroll', function() {
        if (window.scrollY > 50) {
            navbar.classList.add('scrolled');
        } else {
            navbar.classList.remove('scrolled');
        }
    });

    // Active navigation highlighting
    window.addEventListener('scroll', updateActiveNavigation);
    
    // Smooth scrolling for navigation links
    navLinks.forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            const targetId = this.getAttribute('href').substring(1);
            const targetSection = document.getElementById(targetId);
            
            if (targetSection) {
                scrollToSection(targetSection);
            }
        });
    });
}

// The hero's orbits and shooting stars keep animating after it has scrolled
// away. Mark it while it is off screen; mobile.css pauses them there on
// phones and touch screens, where they only cost battery.
function initHeroPause() {
    const hero = document.getElementById('home');
    if (!hero || !window.IntersectionObserver) { return; }
    new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            hero.classList.toggle('is-offscreen', !entry.isIntersecting);
        });
    }, { rootMargin: '80px' }).observe(hero);
}

// Scroll a section into view (the journey owns the scroller when active)
function scrollToSection(section) {
    if (window.journey && window.journey.active) {
        window.journey.goToId(section.id);
        return;
    }
    const offsetTop = section.offsetTop - 70; // Account for navbar height
    window.scrollTo({
        top: offsetTop,
        behavior: 'smooth'
    });
}

// Update active navigation item based on scroll position
function updateActiveNavigation() {
    if (window.journey && window.journey.active) return;
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.nav-link');
    
    let currentSection = '';
    
    sections.forEach(section => {
        const sectionTop = section.offsetTop - 100;
        const sectionHeight = section.clientHeight;
        
        if (window.scrollY >= sectionTop && window.scrollY < sectionTop + sectionHeight) {
            currentSection = section.getAttribute('id');
        }
    });
    
    navLinks.forEach(link => {
        link.classList.remove('active');
        if (link.getAttribute('href') === `#${currentSection}`) {
            link.classList.add('active');
        }
    });
}

// Scroll effects and animations
function initScrollEffects() {
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, observerOptions);

    // Observe all elements that should animate on scroll
    const animatedElements = document.querySelectorAll('.research-card, .project-card, .publication-item, .highlight-item, .stat-item');
    animatedElements.forEach(el => {
        el.classList.add('fade-in');
        observer.observe(el);
    });
}

// Initialize animations
function initAnimations() {
    // Typing animation disabled - name is updated dynamically by Semantic Scholar integration

    // Parallax effect for hero section
    window.addEventListener('scroll', function() {
        if (window.journey && window.journey.active) return;
        const scrolled = window.pageYOffset;
        const hero = document.querySelector('.hero');
        if (hero) {
            const rate = scrolled * -0.5;
            hero.style.transform = `translateY(${rate}px)`;
        }
    });

    // Intersection Observer for fade-in animations
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, observerOptions);

    // Observe all fade-in elements
    const fadeInElements = document.querySelectorAll('.fade-in');
    fadeInElements.forEach(element => {
        observer.observe(element);
    });

    console.log(`Observing ${fadeInElements.length} fade-in elements for animations`);
}

// Contact form functionality
function initContactForm() {
    const contactForm = document.getElementById('contact-form');
    
    if (contactForm) {
        contactForm.addEventListener('submit', function(e) {
            e.preventDefault();
            
            // Get form data
            const formData = new FormData(contactForm);
            const name = formData.get('name');
            const email = formData.get('email');
            const subject = formData.get('subject');
            const message = formData.get('message');
            
            // Basic validation
            if (!name || !email || !subject || !message) {
                showNotification('Please fill in all fields.', 'error');
                return;
            }
            
            if (!isValidEmail(email)) {
                showNotification('Please enter a valid email address.', 'error');
                return;
            }
            
            // Create mailto link with form data
            const recipientEmail = 'niklas.bubeck@gmail.com';
            const mailtoLink = `mailto:${recipientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
                `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`
            )}`;
            
            // Open email client
            window.location.href = mailtoLink;
            
            // Show success notification
            showNotification('Opening your email client to send the message...', 'success');
            contactForm.reset();
        });
    }
}

// Email validation
function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
}

// Show notification
function showNotification(message, type) {
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.textContent = message;
    
    // Style the notification
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: ${type === 'success' ? '#10b981' : '#ef4444'};
        color: white;
        padding: 1rem 1.5rem;
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
        z-index: 10000;
        transform: translateX(100%);
        transition: transform 0.3s ease;
        max-width: 300px;
        word-wrap: break-word;
    `;
    
    // Add to body
    document.body.appendChild(notification);
    
    // Animate in
    setTimeout(() => {
        notification.style.transform = 'translateX(0)';
    }, 10);
    
    // Remove after 5 seconds
    setTimeout(() => {
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, 5000);
}

// Stats counter animation
function initStatsCounter() {
    const statNumbers = document.querySelectorAll('.stat-number');
    let hasAnimated = false;
    
    const animateStats = function() {
        if (hasAnimated) return;
        
        statNumbers.forEach(stat => {
            const target = parseInt(stat.getAttribute('data-count'));
            const increment = target / 100;
            let current = 0;
            
            const updateCount = function() {
                if (current < target) {
                    current += increment;
                    stat.textContent = Math.floor(current);
                    requestAnimationFrame(updateCount);
                } else {
                    stat.textContent = target;
                }
            };
            
            updateCount();
        });
        
        hasAnimated = true;
    };
    
    // Trigger animation when stats section is visible
    const statsSection = document.querySelector('.about-stats');
    if (statsSection) {
        const observer = new IntersectionObserver(function(entries) {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    animateStats();
                }
            });
        }, { threshold: 0.5 });
        
        observer.observe(statsSection);
    }
}

// Update last modified date
function updateLastModified() {
    const lastUpdatedElement = document.getElementById('last-updated');
    if (lastUpdatedElement) {
        const today = new Date();
        const options = { 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        };
        lastUpdatedElement.textContent = today.toLocaleDateString('en-US', options);
    }
}

// Utility functions
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Add smooth reveal animation for sections
function addRevealAnimation() {
    if (window.journey && window.journey.active) return;
    const revealElements = document.querySelectorAll('section:not(.beyond)'); // the footer's section never hides
    
    const revealObserver = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.transform = 'translateY(0)';
            }
        });
    }, { threshold: 0.1 });
    
    revealElements.forEach(element => {
        element.style.opacity = '0';
        element.style.transform = 'translateY(50px)';
        element.style.transition = 'opacity 0.8s ease, transform 0.8s ease';
        revealObserver.observe(element);
    });
}

// Initialize reveal animation after DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(addRevealAnimation, 500);
});

// Enhanced smooth scrolling for older browsers
function smoothScrollTo(element, duration = 1000) {
    const targetPosition = element.offsetTop - 70;
    const startPosition = window.pageYOffset;
    const distance = targetPosition - startPosition;
    let startTime = null;
    
    function animation(currentTime) {
        if (startTime === null) startTime = currentTime;
        const timeElapsed = currentTime - startTime;
        const run = ease(timeElapsed, startPosition, distance, duration);
        window.scrollTo(0, run);
        if (timeElapsed < duration) requestAnimationFrame(animation);
    }
    
    function ease(t, b, c, d) {
        t /= d / 2;
        if (t < 1) return c / 2 * t * t + b;
        t--;
        return -c / 2 * (t * (t - 2) - 1) + b;
    }
    
    requestAnimationFrame(animation);
}



// Research card tilt effect
document.addEventListener('DOMContentLoaded', function() {
    const researchCards = document.querySelectorAll('.research-card');
    
    researchCards.forEach(card => {
        card.addEventListener('mousemove', function(e) {
            const rect = this.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            
            const centerX = rect.width / 2;
            const centerY = rect.height / 2;
            
            const rotateX = (y - centerY) / 10;
            const rotateY = (centerX - x) / 10;
            
            this.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateZ(10px)`;
        });
        
        card.addEventListener('mouseleave', function() {
            this.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) translateZ(0)';
        });
    });
});

// Add loading animation
window.addEventListener('load', function() {
    document.body.classList.add('loaded');
});

// Performance optimization: Lazy load images
document.addEventListener('DOMContentLoaded', function() {
    if ('IntersectionObserver' in window) {
        const imageObserver = new IntersectionObserver(function(entries) {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const img = entry.target;
                    img.src = img.dataset.src;
                    img.classList.remove('lazy');
                    imageObserver.unobserve(img);
                }
            });
        });
        
        const lazyImages = document.querySelectorAll('img[data-src]');
        lazyImages.forEach(img => imageObserver.observe(img));
    }
});

