/* ============================================================
   The two carousels (papers, projects).
   The slides are plain HTML, written into index.html by the scripts in
   scripts/. This file adds the arrows, dots, counter and arrow keys, and
   keeps the sideways scrolling out of the way of the page's own.
   ============================================================ */
(function () {
    'use strict';

    /* One-column layout (phones), the same condition as in mobile.css: the frame
       takes the height of the slide on show, so a short entry does not sit above
       a hole left by the longest one. Wider layouts share one height. */
    const ONE_COLUMN = '(max-width: 820px), (max-height: 560px) and (orientation: landscape)';

    function initCarousel(root) {
        const name = root.dataset.carousel;                 /* 'publications' | 'github' */
        const part = (suffix) => root.querySelector(`.${name}-carousel-${suffix}`);
        const viewport = root.querySelector('.publications-viewport, .github-projects-viewport');
        const slides = Array.from(viewport.children);
        const total = slides.length;
        const prev = part('prev');
        const next = part('next');
        const dots = part('dots');
        const counter = part('counter');
        const what = name === 'github' ? 'project' : 'publication';
        const oneColumn = window.matchMedia(ONE_COLUMN);

        if (total <= 1) {
            root.classList.add(`${name}-carousel-single`);
        }
        if (!total) { return; }

        const width = () => viewport.clientWidth || 1;
        const current = () => Math.min(total - 1, Math.max(0, Math.round(viewport.scrollLeft / width())));
        const goTo = (i) => {
            viewport.scrollTo({ left: Math.max(0, Math.min(total - 1, i)) * width(), behavior: 'smooth' });
        };

        dots.innerHTML = slides.map((_, i) =>
            `<button type="button" class="${name}-carousel-dot" aria-label="Go to ${what} ${i + 1}"></button>`).join('');
        const marks = Array.from(dots.children);
        marks.forEach((dot, i) => dot.addEventListener('click', () => goTo(i)));
        prev.addEventListener('click', () => goTo(current() - 1));
        next.addEventListener('click', () => goTo(current() + 1));

        let fingers = 0;

        function fitHeight() {
            /* not under a dragging finger: a layout change inside a snapping
               scroller makes the browser jump back to where the drag began */
            if (fingers) { return; }
            viewport.style.height = oneColumn.matches
                ? (slides[current()].offsetHeight + viewport.offsetHeight - viewport.clientHeight) + 'px'
                : '';
        }

        function update(refit) {
            const i = current();
            if (refit) { fitHeight(); }
            prev.disabled = i <= 0;
            next.disabled = i >= total - 1;
            counter.textContent = `${i + 1} / ${total}`;
            marks.forEach((dot, k) => {
                dot.classList.toggle(`${name}-carousel-dot-active`, k === i);
                dot.setAttribute('aria-current', k === i ? 'true' : 'false');
            });
        }

        /* The dots follow the scroll after a short pause. The frame is refitted only
           when the scroll has really ended (a pause in the middle of a drag is not
           the end), where the browser can tell us. */
        const hasScrollEnd = 'onscrollend' in window;
        let timer;
        const later = (refit) => {
            clearTimeout(timer);
            timer = setTimeout(() => update(refit), 80);
        };
        viewport.addEventListener('scroll', () => later(!hasScrollEnd), { passive: true });
        if (hasScrollEnd) {
            viewport.addEventListener('scrollend', () => update(true));
        }

        const lifted = (e) => {
            fingers = e.touches.length;
            if (!fingers) { later(true); }
        };
        viewport.addEventListener('touchstart', (e) => { fingers = e.touches.length; }, { passive: true });
        viewport.addEventListener('touchend', lifted, { passive: true });
        viewport.addEventListener('touchcancel', lifted, { passive: true });

        if (window.ResizeObserver) {
            const sizes = new ResizeObserver(fitHeight);
            slides.forEach((slide) => sizes.observe(slide));
        }

        let index = 0;
        let resizeTimer;
        viewport.addEventListener('scroll', () => { if (!resizeTimer) { index = current(); } }, { passive: true });
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                viewport.scrollTo({ left: index * width(), behavior: 'instant' });
                resizeTimer = 0;
                update(true);
            }, 100);
        });

        root.addEventListener('keydown', (e) => {
            const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            if (!step) { return; }
            e.preventDefault();
            goTo(current() + step);
        });

        passScrollThrough(viewport);
        update(true);
    }

    /* A trackpad scroll is rarely straight. The sideways part of an up/down scroll
       made the browser hand the whole gesture to the carousel, which cannot scroll
       up or down, so the page stood still. Up/down wheel movement over a carousel
       always reaches the page. */
    function passScrollThrough(viewport) {
        let sidewaysAt = -Infinity;
        viewport.addEventListener('wheel', (e) => {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey) { return; }
            /* the sideways journey reads the wheel itself (journey.js) */
            if (document.documentElement.classList.contains('journey-h')) { return; }
            const ax = Math.abs(e.deltaX);
            const ay = Math.abs(e.deltaY);
            if (ax >= ay) {
                sidewaysAt = e.timeStamp;   /* a sideways swipe belongs to the carousel */
                return;
            }
            /* a straight notch of a mouse wheel reaches the page by itself and keeps
               its smooth step, unless a sideways swipe has just claimed the gesture */
            if (!ax && e.timeStamp - sidewaysAt > 600) { return; }
            e.preventDefault();
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
            window.scrollBy({ top: e.deltaY * unit, left: 0, behavior: 'instant' });
        }, { passive: false });
    }

    document.querySelectorAll('[data-carousel]').forEach(initCarousel);
})();
