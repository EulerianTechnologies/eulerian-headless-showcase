import { createRouter, createWebHashHistory } from 'vue-router';
import { useSessionStore } from '../stores/session.js';

// Hash history: GitHub Pages has no SPA fallback, so path URLs would 404 on reload.
export const routes = [
	{ path: '/', name: 'login', component: () => import('../views/LoginView.vue') },
	{ path: '/app/:screen?', name: 'app', component: () => import('../views/SkinShell.vue'), meta: { requiresAuth: true } },
	{ path: '/heads', name: 'heads', component: () => import('../views/AllHeadsView.vue'), meta: { requiresAuth: true } },
	{ path: '/anatomy', name: 'anatomy', component: () => import('../views/AnatomyView.vue') },
	{ path: '/about', name: 'about', component: () => import('../views/AboutView.vue') },
	{ path: '/:pathMatch(.*)*', redirect: '/' },
];

/** Auth guard: the token is memory-only, so a reload lands back on the login panel. */
export function installGuards(router) {
	router.beforeEach((to) => {
		const session = useSessionStore();
		// A shared link (query builder) survives the login: the login panel returns to it.
		if (to.meta.requiresAuth && !session.isAuthenticated) return { name: 'login', query: to.query.q ? { next: to.fullPath } : {} };
		if (to.name === 'login' && session.isAuthenticated) return { name: 'app' };
		return true;
	});
	// After a redeploy, an open tab asks for chunk hashes that no longer exist. Reload into the
	// target route so the new index.html and chunks load (the session is lost, as on any reload).
	router.onError((err, to) => {
		if (/dynamically imported module|Importing a module script failed/i.test(err?.message ?? '')) {
			window.location.assign(`${window.location.pathname}#${to.fullPath}`);
			window.location.reload();
		}
	});
	return router;
}

export const router = installGuards(
	createRouter({
		history: createWebHashHistory(),
		routes,
	}),
);
