import './bootstrap';
import '../css/app.css';
import './styles/reset.css';
import './styles/styles.css';

import { setupIframeResizer } from './utils/helpers';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { createInertiaApp, router } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import Layout from './Components/layout/Layout';

const appName = window.document.getElementsByTagName('title')[0]?.innerText || 'Asatte';

const hardNavigateFallback = (targetUrl) => {
    if (typeof window === 'undefined') return;
    let resolved;
    try {
        resolved = new URL(targetUrl || window.location.href, window.location.origin).href;
    } catch {
        resolved = window.location.href;
    }
    const key = 'inertia_fallback_reload';
    const now = Date.now();
    try {
        const last = JSON.parse(sessionStorage.getItem(key) || 'null');
        if (last && last.url === resolved && now - last.ts < 10000) {
            return;
        }
        sessionStorage.setItem(key, JSON.stringify({ url: resolved, ts: now }));
    } catch {
        // Ignore sessionStorage restrictions
    }
    window.location.href = resolved;
};

let activeGetVisitUrl = null;
router.on('start', (event) => {
    const visit = event.detail?.visit;
    if (visit && visit.method === 'get' && !visit.prefetch) {
        activeGetVisitUrl = visit.url?.href || null;
    }
});
router.on('finish', () => {
    activeGetVisitUrl = null;
});
router.on('networkError', (event) => {
    const error = event.detail?.error;
    // Recover from chunk-load / client-side processing errors during GET navigation
    // without looping when the user is genuinely offline.
    if (activeGetVisitUrl && error?.name !== 'HttpNetworkError') {
        const target = activeGetVisitUrl;
        activeGetVisitUrl = null;
        event.preventDefault();
        hardNavigateFallback(target);
    }
});

createInertiaApp({
    title: (title) => `${title} | ${appName}`,
    resolve: (name, page) => {
        return resolvePageComponent(`./Pages/${name}.jsx`, import.meta.glob('./Pages/**/*.jsx'))
            .then((module) => {
                if (module.default.layout === undefined) {
                    module.default.layout = pageElement => {
                        const isDash = typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard');
                        return <Layout isDashboard={isDash}>{pageElement}</Layout>;
                    };
                }
                return module;
            })
            .catch((error) => {
                hardNavigateFallback(page?.url);
                throw error;
            });
    },
    setup({ el, App, props }) {
        // Initialize global iframe resizer for Twitter embeds
        setupIframeResizer();

        if (import.meta.env.SSR) {
            hydrateRoot(el, <App {...props} />);
            return;
        }

        createRoot(el).render(<App {...props} />);
    },
    progress: {
        color: '#4B5563',
    },
});
