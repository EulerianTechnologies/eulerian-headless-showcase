import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router/index.js';
import './styles/base.css';
import './styles/skin-base.css';
import './styles/showcase.css';
import 'vue-echarts/style.css';

// MSW mocks the Eulerian API in dev until the real endpoints exist. The DEV guard is a
// compile-time constant, so the whole branch (and MSW) is dropped from production builds.
// Set VITE_MOCKS=off to hit the configured base URLs instead.
async function enableMocks() {
	if (!import.meta.env.DEV || import.meta.env.VITE_MOCKS === 'off') return;
	const { worker } = await import('../mocks/browser.js');
	await worker.start({
		serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
		onUnhandledRequest: 'bypass',
		quiet: true,
	});
}

enableMocks().then(() => {
	createApp(App).use(createPinia()).use(router).mount('#app');
});
