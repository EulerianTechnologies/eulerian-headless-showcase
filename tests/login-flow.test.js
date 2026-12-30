import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { server } from '../mocks/node.js';
import App from '../src/App.vue';
import { routes, installGuards } from '../src/router/index.js';
import { useSessionStore } from '../src/stores/session.js';
import { skins } from '../src/skins/loader.js';
import { normalizeQuery } from '../src/data/query.js';
import { setSource, activeSource } from '../src/data/source.js';
import { ChartStub } from './skin-harness.js';

vi.mock('../src/components/echarts.js', () => ({ VChart: ChartStub }));
vi.mock('../src/skins/theme.js', () => ({ ensureTheme: () => Promise.resolve() }));

// The app view queries data on mount; a stub source keeps this test about the login flow.
const stubSource = { id: 'stub', query: async (q) => ({ columns: [], rows: [], totals: {}, meta: { source: 'stub', query: normalizeQuery(q), request: null } }) };

const TOKEN = 'mock-valid';
let requests;
let consoleCalls;

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
	requests = [];
	server.events.on('request:start', ({ request }) => requests.push({ url: request.url, auth: request.headers.get('Authorization') }));
	consoleCalls = [];
	for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
		vi.spyOn(console, level).mockImplementation((...args) => consoleCalls.push(args));
	}
	localStorage.clear();
	sessionStorage.clear();
	setSource(stubSource);
});
afterEach(() => {
	server.events.removeAllListeners();
	server.resetHandlers();
	vi.restoreAllMocks();
	setSource(null);
});

async function mountApp() {
	setActivePinia(createPinia());
	const pinia = createPinia();
	const router = installGuards(createRouter({ history: createMemoryHistory(), routes }));
	router.push('/');
	const wrapper = mount(App, { global: { plugins: [pinia, router] }, attachTo: document.body });
	await router.isReady();
	await flushPromises();
	return { wrapper, router, session: useSessionStore(pinia) };
}

async function fill(wrapper, { residency = 'eu', customer = 'demo-eu', token = TOKEN } = {}) {
	if (residency) await wrapper.find(`input[value="${residency}"]`).setValue(true);
	await wrapper.find('[data-test=customer]').setValue(customer);
	await wrapper.find('[data-test=token]').setValue(token);
}


async function verify(wrapper) {
	await wrapper.find('[data-test=verify]').trigger('click');
	// The mock answers asynchronously; poll until the check settles.
	await vi.waitFor(async () => {
		await flushPromises();
		expect(wrapper.find('[data-test=verify]').text()).not.toBe('Checking…');
	});
}

// Route components are lazy-loaded: wait for the navigation and the view to render.
async function arrive(router, name) {
	await vi.waitFor(async () => {
		await flushPromises();
		expect(router.currentRoute.value.name).toBe(name);
	});
	await flushPromises();
}

const verifyDisabled = (w) => w.find('[data-test=verify]').attributes('disabled') !== undefined;
const enterDisabled = (w) => w.find('[data-test=enter]').attributes('disabled') !== undefined;

describe('step 1: credentials', () => {
	it('Europe is pre-selected', async () => {
		const { wrapper, session } = await mountApp();
		expect(session.residency).toBe('eu');
		expect(wrapper.find('input[value="eu"]').element.checked).toBe(true);
		wrapper.unmount();
	});

	it('Verify stays disabled until a valid customer domain and a token are filled', async () => {
		const { wrapper } = await mountApp();
		expect(verifyDisabled(wrapper)).toBe(true);
		await wrapper.find('[data-test=customer]').setValue('dem');
		expect(verifyDisabled(wrapper)).toBe(true);
		await wrapper.find('[data-test=token]').setValue('t');
		expect(verifyDisabled(wrapper)).toBe(false);
		await wrapper.find('[data-test=customer]').setValue('dem.api.eulerian.com');
		expect(verifyDisabled(wrapper)).toBe(true);
		wrapper.unmount();
	});

	it('shows the API host the customer domain points to', async () => {
		const { wrapper } = await mountApp();
		expect(wrapper.text()).toContain('.api.eulerian.com');
		await wrapper.find('input[value="ca"]').setValue(true);
		expect(wrapper.text()).toContain('.api.eulerian.ca');
		wrapper.unmount();
	});

	it('shows the token in clear, with no show/hide toggle', async () => {
		const { wrapper } = await mountApp();
		expect(wrapper.find('[data-test=token]').attributes('type')).toBe('text');
		expect(wrapper.findAll('button').some((b) => /^(Show|Hide)$/.test(b.text()))).toBe(false);
		wrapper.unmount();
	});

	const cases = [
		['mock-valid', 'eu', 'demo-eu', 'check-ok', 'Connected to demo-eu.api.eulerian.com (Europe).'],
		['nope', 'eu', 'demo-eu', 'check-error', 'Token is invalid or expired.'],
		['mock-nosites', 'eu', 'demo-eu', 'check-error', 'This token has no access to any site.'],
		['mock-valid', 'ca', 'demo-eu', 'check-error', 'Could not reach demo-eu.api.eulerian.ca. Check the customer domain and the residency, or try again later.'],
		['mock-valid', 'eu', 'nobody', 'check-error', 'Could not reach nobody.api.eulerian.com.'],
		['mock-ratelimit', 'eu', 'demo-eu', 'check-error', 'Too many attempts. Retry in 30 seconds.'],
		['mock-500', 'ca', 'demo-ca', 'check-error', 'Could not reach demo-ca.api.eulerian.ca.'],
	];
	for (const [token, residency, customer, testId, message] of cases) {
		it(`${token} on ${residency}/${customer} → "${message}"`, async () => {
			const { wrapper } = await mountApp();
			await fill(wrapper, { residency, customer, token });
			await verify(wrapper);
			expect(wrapper.find(`[data-test=${testId}]`).text()).toContain(message);
			wrapper.unmount();
		});
	}

	it('selects the first site automatically and opens step 2', async () => {
		const { wrapper, session } = await mountApp();
		await fill(wrapper);
		await verify(wrapper);
		expect(session.site).toBe('atelier-boreal-fr');
		expect(wrapper.find('[data-test=check-ok]').text()).toContain('2 sites');
		expect(wrapper.find('[data-test=site]').exists()).toBe(false); // chosen in the header, not here
		expect(wrapper.find('[data-test=skin-style-2]').exists()).toBe(true);
		wrapper.unmount();
	});

	it('editing any field after a successful check resets to unverified', async () => {
		const { wrapper, session } = await mountApp();
		for (const edit of [
			() => wrapper.find('[data-test=customer]').setValue('demo-ca'),
			() => wrapper.find('[data-test=token]').setValue('mock-validx'),
			() => wrapper.find('input[value="ca"]').setValue(true),
		]) {
			await fill(wrapper);
			await verify(wrapper);
			expect(session.verified).toBe(true);
			expect(wrapper.find('[data-test=skin-style-2]').exists()).toBe(true);
			await edit();
			expect(session.verified).toBe(false);
			expect(session.site).toBe('');
			expect(wrapper.find('[data-test=check-ok]').exists()).toBe(false);
			expect(wrapper.find('[data-test=skin-style-2]').exists()).toBe(false);
		}
		wrapper.unmount();
	});
});

describe('step 2: skin and disclaimer', () => {
	it('is locked until credentials are verified', async () => {
		const { wrapper } = await mountApp();
		expect(wrapper.find('[data-test=skin-style-2]').exists()).toBe(false);
		expect(wrapper.find('[data-test=enter]').exists()).toBe(false);
		wrapper.unmount();
	});

	it('Style #1 is pre-selected, the checkbox is always shown, and one tick covers every skin', async () => {
		const { wrapper } = await mountApp();
		await fill(wrapper);
		await verify(wrapper);
		expect(wrapper.findAll('.skin[aria-checked=true]').map((b) => b.attributes('data-test'))).toEqual(['skin-style-1']);
		expect(wrapper.find('[data-test=ack]').text()).toContain('educational showcase');
		expect(enterDisabled(wrapper)).toBe(true); // skin chosen, not ticked yet
		await wrapper.find('[data-test=ack] input').setValue(true);
		expect(enterDisabled(wrapper)).toBe(false);
		await wrapper.find('[data-test=skin-style-2]').trigger('click');
		expect(wrapper.find('[data-test=ack] input').element.checked).toBe(true);
		expect(enterDisabled(wrapper)).toBe(false);
		wrapper.unmount();
	});

	it('skin cards are text only, no images', async () => {
		const { wrapper } = await mountApp();
		await wrapper.find('[data-test=demo]').trigger('click');
		expect(wrapper.findAll('.skin')).toHaveLength(skins.length);
		expect(wrapper.find('.skins img, .skins svg').exists()).toBe(false);
		wrapper.unmount();
	});
});

describe('demo shortcut', () => {
	it('skips credentials but still requires skin and disclaimer, with no API call', async () => {
		const { wrapper, router, session } = await mountApp();
		await wrapper.find('[data-test=demo]').trigger('click');
		expect(enterDisabled(wrapper)).toBe(true);
		await wrapper.find('[data-test=skin-style-5]').trigger('click');
		expect(enterDisabled(wrapper)).toBe(true); // skin chosen, disclaimer not ticked yet
		await wrapper.find('[data-test=ack] input').setValue(true);
		await wrapper.find('[data-test=enter]').trigger('click');
		await arrive(router, 'app');
		expect(session.mode).toBe('demo');
		expect(requests).toHaveLength(0);
		expect(document.title).toBe('Eulerian Headless Showcase · Style #5');
		expect(wrapper.find('[data-test=footer]').text()).toContain('not endorsed by, sponsored by or affiliated with any analytics vendor');
		wrapper.unmount();
	});

	it('drops a token typed before choosing demo', async () => {
		const { wrapper, session } = await mountApp();
		await fill(wrapper);
		await wrapper.find('[data-test=demo]').trigger('click');
		expect(session.token).toBe('');
		wrapper.unmount();
	});
});

describe('after entering', () => {
	async function enterLive(skinId = 'style-2') {
		const ctx = await mountApp();
		await fill(ctx.wrapper);
		await verify(ctx.wrapper);
		await ctx.wrapper.find(`[data-test=skin-${skinId}]`).trigger('click');
		await ctx.wrapper.find('[data-test=ack] input').setValue(true);
		await ctx.wrapper.find('[data-test=enter]').trigger('click');
		await arrive(ctx.router, 'app');
		return ctx;
	}

	it('title rule in the header and the tab', async () => {
		const { wrapper } = await enterLive('style-2');
		expect(wrapper.find('[data-test=app-title]').text()).toBe('Eulerian Headless Showcase · Style #2');
		expect(document.title).toBe('Eulerian Headless Showcase · Style #2');
		wrapper.unmount();
	});

	it('switching heads asks nothing; the showcase notice is always shown and names no vendor', async () => {
		const { wrapper } = await enterLive('style-2');
		const notice = () => wrapper.find('[data-test=showcase-notice]').text();
		expect(notice()).toContain('Showcase layout');
		expect(notice()).toContain('affiliated with any analytics vendor');
		await wrapper.find('[data-test=skin-switch]').setValue('style-3');
		await flushPromises();
		expect(wrapper.find('[data-test=switch-gate]').exists()).toBe(false);
		expect(document.title).toContain('Style #3');
		expect(notice()).toContain('affiliated with any analytics vendor');
		wrapper.unmount();
	});

	it('the header lists the sites and switches the live source', async () => {
		const { wrapper, session } = await enterLive();
		const select = wrapper.find('[data-test=site-switch]');
		expect(select.findAll('option').map((o) => o.element.value)).toEqual(['atelier-boreal-fr', 'atelier-boreal-ca']);
		expect(select.element.value).toBe('atelier-boreal-fr');
		expect(activeSource()).toMatchObject({ id: 'live', site: 'atelier-boreal-fr' });
		await select.setValue('atelier-boreal-ca');
		expect(session.site).toBe('atelier-boreal-ca');
		expect(activeSource()).toMatchObject({ id: 'live', site: 'atelier-boreal-ca' });
		wrapper.unmount();
	});

	it('the header offers the site attribution rules, default first; a pick reaches the session', async () => {
		const { wrapper, session } = await enterLive();
		await vi.waitFor(async () => {
			await flushPromises();
			expect(wrapper.find('[data-test=attribution-switch]').exists()).toBe(true);
		});
		const select = wrapper.find('[data-test=attribution-switch]');
		expect(select.findAll('option').map((o) => o.text())).toEqual(['Last paid channel (default)', 'Last click', 'First channel', 'Data-driven']);
		await select.setValue('7');
		expect(session.attribution).toBe(7);
		await select.setValue('');
		expect(session.attribution).toBeNull();
		wrapper.unmount();
	});

	it('demo mode has no site switch', async () => {
		const { wrapper, router } = await mountApp();
		await wrapper.find('[data-test=demo]').trigger('click');
		await wrapper.find('[data-test=ack] input').setValue(true);
		await wrapper.find('[data-test=enter]').trigger('click');
		await arrive(router, 'app');
		expect(wrapper.find('[data-test=site-switch]').exists()).toBe(false);
		expect(wrapper.find('[data-test=attribution-switch]').exists()).toBe(false);
		wrapper.unmount();
	});

	it('logout clears the token and returns to the login panel', async () => {
		const { wrapper, router, session } = await enterLive();
		await wrapper.find('[data-test=logout]').trigger('click');
		await arrive(router, 'login');
		expect(session.token).toBe('');
		expect(session.isAuthenticated).toBe(false);
		expect(document.title).toBe('Eulerian Headless Showcase');
		wrapper.unmount();
	});

	it('the app route is guarded: a fresh session (reload) lands on login', async () => {
		const { router, wrapper } = await mountApp();
		await router.push('/app');
		expect(router.currentRoute.value.name).toBe('login');
		wrapper.unmount();
	});

	it('the token never reaches storage, cookies, URLs, the DOM or the console', async () => {
		const { wrapper, router } = await enterLive();
		const leaks = [
			JSON.stringify({ ...localStorage }),
			JSON.stringify({ ...sessionStorage }),
			document.cookie,
			window.location.href,
			router.currentRoute.value.fullPath,
			document.title,
			document.body.innerHTML,
			JSON.stringify(consoleCalls),
		];
		for (const place of leaks) expect(place).not.toContain(TOKEN);
		// Every request went to the customer's API host, with the token only in the header.
		expect(requests.length).toBeGreaterThan(0);
		for (const r of requests) {
			expect(new URL(r.url).origin).toBe('https://demo-eu.api.eulerian.com');
			expect(r.url).not.toContain(TOKEN);
			expect(r.auth).toBe(`Bearer ${TOKEN}`);
		}
		wrapper.unmount();
	});
});
