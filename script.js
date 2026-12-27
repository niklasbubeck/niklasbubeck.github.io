// Dark mode. In the planet journey the sky is always night, so the switch is
// only shown on the plain page (journey.css hides it there).
function initDarkMode() {
    const toggle = document.getElementById('dark-mode-toggle');
    const icon = toggle.querySelector('i');
    const root = document.documentElement;
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (e) { /* storage blocked */ }

    function apply(dark) {
        document.body.classList.toggle('dark-mode', dark);
        icon.className = dark ? 'fas fa-sun' : 'fas fa-moon';
        toggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
        // the phone browser's own bar takes the navbar's colour (the two
        // <meta name="theme-color"> tags cover the time before this runs)
        const color = root.classList.contains('journey') ? '#0E0E12' : dark ? '#1A1815' : '#FAF7F2';
        document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute('content', color));
    }

    apply(saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches);
    toggle.addEventListener('click', function() {
        const dark = !document.body.classList.contains('dark-mode');
        apply(dark);
        try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* storage blocked */ }
    });
}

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

    navLinks.forEach(link => {
        link.addEventListener('click', function(e) {
            e.preventDefault();
            setMenu(false);
            const section = document.getElementById(this.getAttribute('href').substring(1));
            if (section) scrollToSection(section);
        });
    });

    // Escape closes the menu and gives the focus back to the button
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && navMenu.classList.contains('active')) {
            setMenu(false);
            hamburger.focus();
        }
    });

    // ...and so does a window that grows into the desktop navbar
    const desktopNav = window.matchMedia('(min-width: 769px)');
    const onDesktopNav = function() { if (desktopNav.matches) { setMenu(false); } };
    if (desktopNav.addEventListener) { desktopNav.addEventListener('change', onDesktopNav); } else { desktopNav.addListener(onDesktopNav); }

    const hero = document.getElementById('home');
    window.addEventListener('scroll', function() {
        navbar.classList.toggle('scrolled', window.scrollY > 50);
        if (window.journey && window.journey.active) return;
        updateActiveNavigation(navLinks);
        // the plain page's hero drifts away at half speed
        hero.style.transform = `translateY(${window.scrollY * -0.5}px)`;
    }, { passive: true });
}

// Scroll a section into view (the journey owns the scroller when active)
function scrollToSection(section) {
    if (window.journey && window.journey.active) {
        window.journey.goToId(section.id);
        return;
    }
    window.scrollTo({ top: section.offsetTop - 70, behavior: 'smooth' }); // 70: the navbar's height
}

// The plain page marks the section on screen in the menu (the journey does its own)
function updateActiveNavigation(navLinks) {
    let current = '';
    document.querySelectorAll('section[id]').forEach(section => {
        const top = section.offsetTop - 100;
        if (window.scrollY >= top && window.scrollY < top + section.clientHeight) current = section.id;
    });
    navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === `#${current}`));
}

// The hero's orbits and shooting stars keep animating after it has scrolled
// away. Mark it while it is off screen; mobile.css pauses them there on
// phones and touch screens, where they only cost battery.
function initHeroPause() {
    const hero = document.getElementById('home');
    if (!hero || !window.IntersectionObserver) { return; }
    new IntersectionObserver(function(entries) {
        entries.forEach(entry => hero.classList.toggle('is-offscreen', !entry.isIntersecting));
    }, { rootMargin: '80px' }).observe(hero);
}

// Items fade in as they come on screen; on the plain page whole sections do too
function initReveal() {
    if (!window.IntersectionObserver) { return; }
    const items = new IntersectionObserver(function(entries) {
        entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('visible'); });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });
    document.querySelectorAll('.research-card, .stat-item').forEach(el => {
        el.classList.add('fade-in');
        items.observe(el);
    });

    setTimeout(function() {
        if (window.journey && window.journey.active) return;
        const sections = new IntersectionObserver(function(entries) {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                entry.target.style.opacity = '1';
                entry.target.style.transform = 'translateY(0)';
            });
        }, { threshold: 0.1 });
        document.querySelectorAll('section:not(.beyond)').forEach(section => { // the footer's section never hides
            section.style.opacity = '0';
            section.style.transform = 'translateY(50px)';
            section.style.transition = 'opacity 0.8s ease, transform 0.8s ease';
            sections.observe(section);
        });
    }, 500);
}

// The news list scrolls on desktop: it fades out at the bottom until its last
// item is on screen (styles.css draws the fade)
function initNews() {
    const list = document.querySelector('.about-news ul');
    if (!list || !window.IntersectionObserver) { return; }
    new IntersectionObserver(function(entries) {
        list.classList.toggle('more-below', !entries[entries.length - 1].isIntersecting);
    }, { root: list, threshold: 0.9 }).observe(list.lastElementChild);
}

// The site has no server to send mail, so the form opens the visitor's own mail
// program with everything filled in. Nothing is cleared: if no mail program
// opens, the text is still there and can be copied.
function initContactForm() {
    const form = document.getElementById('contact-form');
    const status = document.getElementById('contact-status');
    const address = 'niklas.bubeck@tum.de';
    if (!form) { return; }

    form.addEventListener('submit', function(e) {
        e.preventDefault();
        const data = new FormData(form);
        const subject = data.get('subject').trim();
        const text = `${data.get('message').trim()}\n\n${data.get('name').trim()}`;
        window.location.href = `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

        status.innerHTML = `<p>Nothing opened? Copy your message and send it to <a href="mailto:${address}">${address}</a>.</p>
            <button type="button" class="contact-copy">Copy message</button>`;
        const copy = status.querySelector('.contact-copy');
        copy.addEventListener('click', async function() {
            try {
                await navigator.clipboard.writeText(`To: ${address}\nSubject: ${subject}\n\n${text}`);
                copy.textContent = 'Copied';
            } catch (err) {
                const field = document.getElementById('message');
                field.focus();
                field.select();
                copy.textContent = 'Press Ctrl or ⌘ + C to copy';
            }
        });
    });
}

// Research cards tilt under the pointer (plain page only: the journey keeps them flat)
function initCardTilt() {
    document.querySelectorAll('.research-card').forEach(card => {
        card.addEventListener('mousemove', function(e) {
            const box = this.getBoundingClientRect();
            const x = (box.width / 2 - (e.clientX - box.left)) / 10;
            const y = ((e.clientY - box.top) - box.height / 2) / 10;
            this.style.transform = `perspective(1000px) rotateX(${y}deg) rotateY(${x}deg) translateZ(10px)`;
        });
        card.addEventListener('mouseleave', function() {
            this.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) translateZ(0)';
        });
    });
}

document.addEventListener('DOMContentLoaded', function() {
    initDarkMode();
    initNavigation();
    initHeroPause();
    initReveal();
    initNews();
    initContactForm();
    initCardTilt();
});
