<template>
	<div v-if="skin" class="ehs-app">
		<!-- Showcase bar: neutral chrome, identical in every skin. Carries the title rule. -->
		<div class="ehs-bar">
			<div class="ehs-bar__lead">
				<h1 class="ehs-bar__title" data-test="app-title">{{ title }}</h1>
				<!-- Showcase notice behind an info icon: shown on hover, keyboard focus or click.
				     Switching heads asks nothing; the login acknowledgement plus this notice cover
				     every skin (owner decision). The text stays in the DOM for screen readers. -->
				<span class="ehs-info" :class="{ 'is-open': noticeOpen }">
					<button
						type="button"
						class="ehs-info__btn"
						aria-label="About this layout"
						aria-describedby="ehs-showcase-notice"
						:aria-expanded="noticeOpen"
						data-test="notice-toggle"
						@click="noticeOpen = !noticeOpen"
						@blur="noticeOpen = false"
					>
						<Info :size="15" aria-hidden="true" />
					</button>
					<span id="ehs-showcase-notice" class="ehs-info__pop" role="tooltip" data-test="showcase-notice">{{ notice }}</span>
				</span>
			</div>
			<div class="ehs-bar__actions">
				<span class="ehs-bar__mode" data-test="mode">{{ modeLabel }}</span>
				<!-- Live mode: the token's sites, the first one selected at login. -->
				<label v-if="session.mode === 'live'" class="ehs-bar__switch">
					<span>Site</span>
					<select data-test="site-switch" :value="session.site" @change="switchSite($event.target.value)">
						<option v-for="s in session.sites" :key="s.name" :value="s.name">{{ s.name }}</option>
					</select>
				</label>
				<!-- Live mode: the site's attribution rules. Only channel and source change with it. -->
				<label
					v-if="session.mode === 'live' && session.attributionRules.length"
					class="ehs-bar__switch"
					title="Attribution rule: how channels and sources share the credit for visits and sales. Totals do not change."
				>
					<span>Attribution</span>
					<select data-test="attribution-switch" :value="session.attribution ?? ''" @change="session.setAttribution($event.target.value)">
						<option value="">{{ defaultRuleLabel }}</option>
						<option v-for="r in otherRules" :key="r.id" :value="r.id">{{ r.name }}</option>
					</select>
				</label>
				<label class="ehs-bar__switch">
					<span>Head</span>
					<select data-test="skin-switch" :value="skin.id" @change="go($event.target.value)">
						<option v-for="s in skins" :key="s.id" :value="s.id">{{ s.label }}</option>
					</select>
				</label>
				<nav class="ehs-bar__links" aria-label="Showcase">
					<router-link :to="{ name: 'heads' }" data-test="link-heads">All heads</router-link>
					<router-link :to="{ name: 'anatomy' }" data-test="link-anatomy">Anatomy</router-link>
					<router-link :to="{ name: 'about' }">About</router-link>
				</nav>
				<button type="button" class="ehs-bar__btn" data-test="logout" @click="onLogout">Log out</button>
			</div>
		</div>


		<!-- Live mode: calls over the per-minute limit wait their turn; say so while they do. -->
		<div v-if="apiWaitShown" class="ehs-warn ehs-warn--wait" role="status" data-test="api-wait">
			<p class="ehs-warn__text">
				<strong>Waiting for the API rate limit ({{ MAX_PER_MINUTE }} calls per minute):</strong>
				{{ apiWaitShown.waiting === 1 ? '1 call' : `${apiWaitShown.waiting} calls` }} queued<!-- The countdown is for the eye: a screen reader would hear it every second. --><span aria-hidden="true">, resuming in {{ apiWaitShown.seconds }} s</span>.
			</p>
		</div>

		<!-- Live mode: dimensions the site does not declare leave their reports empty. Neutral chrome,
		     like the bar above; dismissed per site. -->
		<div v-if="undeclaredShown.length" class="ehs-warn" role="status" data-test="dims-warning">
			<p class="ehs-warn__text">
				<strong>{{ undeclaredShown.length }} {{ undeclaredShown.length > 1 ? 'dimensions are' : 'dimension is' }} not declared on {{ session.site }}:</strong>
				{{ undeclaredShown.map((d) => DIMENSIONS[d].label).join(', ') }}. Reports that use
				{{ undeclaredShown.length > 1 ? 'them' : 'it' }} stay empty. Declare
				{{ undeclaredShown.length > 1 ? 'them' : 'it' }} in Eulerian (Dimension Explorer) to fill in the data: a dimension is
				collected from its declaration date onward.
			</p>
			<button type="button" class="ehs-warn__close" data-test="dims-warning-close" aria-label="Dismiss" @click="dismissedFor = session.site">×</button>
		</div>

		<!-- Go headless: the skin animates away but stays mounted (v-show), so its widgets keep their
		     data in the collector and the panel shows exactly what the head was drawing. -->
		<HeadlessPanel
			v-if="headless"
			:entries="screenData"
			:screen-title="screenTitle"
			:skin-label="skin.label"
			:mode="session.mode"
			@back="headless = false"
		/>

		<!-- The skin itself: everything below is styled only by skins/<id>/theme.css. -->
		<Transition name="ehs-head">
		<div v-show="!headless" class="ehs-stage">
		<div v-if="themeReady" :key="skin.id" class="ehs-skin" :data-skin="skin.id" :class="`ehs-skin--nav-${skin.shell.nav}`">
			<header class="ehs-skin__header">
				<span class="ehs-skin__brand">{{ skin.shell.brand || skin.label }}</span>
				<DateRangeCompare v-if="skin.shell.dateRange === 'header'" />
				<button type="button" class="ehs-headless-btn" data-test="go-headless" @click="headless = true">Go headless</button>
			</header>
			<div class="ehs-skin__body">
				<nav class="ehs-skin__nav" :aria-label="`${skin.label} navigation`">
					<template v-for="(n, i) in skin.nav" :key="i">
						<div v-if="n.children" class="ehs-nav__group">
							<span class="ehs-nav__heading"><NavIcon :name="n.icon" />{{ n.label }}</span>
							<router-link
								v-for="c in n.children"
								:key="c.screen"
								class="ehs-nav__item ehs-nav__item--child"
								:class="{ 'is-active': c.screen === screenId }"
								:to="{ name: 'app', params: { screen: c.screen } }"
							>
								<NavIcon :name="c.icon" />{{ c.label }}
							</router-link>
						</div>
						<router-link
							v-else
							class="ehs-nav__item"
							:class="{ 'is-active': n.screen === screenId }"
							:to="{ name: 'app', params: { screen: n.screen } }"
						>
							<NavIcon :name="n.icon" /><span>{{ n.label }}</span>
						</router-link>
					</template>
				</nav>
				<main class="ehs-skin__main">
					<div class="ehs-skin__screenhead">
						<h2 class="ehs-skin__screentitle">{{ screenTitle }}</h2>
						<DateRangeCompare v-if="skin.shell.dateRange === 'screen'" />
					</div>
					<DashboardGrid :key="`${skin.id}:${screenId}:${session.site}`" :screen="screen" />
				</main>
			</div>
			<footer class="ehs-skin__footer" data-test="footer">{{ footer }}</footer>
		</div>
		</div>
		</Transition>
	</div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DateRangeCompare from '../components/DateRangeCompare.vue';
import DashboardGrid from '../components/DashboardGrid.vue';
import HeadlessPanel from '../components/HeadlessPanel.vue';
import { provideScreenData } from '../composables/useWidgetData.js';
import NavIcon from '../components/NavIcon.vue';
import { Info } from 'lucide-vue-next';
import { useSessionStore } from '../stores/session.js';
import { useSkinStore } from '../stores/skin.js';
import { skins, getSkin, navLeaves, firstScreen } from '../skins/loader.js';
import { normalizeCustomer } from '../config/customer.js';
import { provideSkin } from '../skins/context.js';
import { ensureTheme } from '../skins/theme.js';
import { appTitle, footerDisclaimer, showcaseNotice } from '../config/copy.js';
import { logout } from '../auth/logout.js';
import { activateLiveSite } from '../data/activate.js';
import { MAX_PER_MINUTE } from '../data/liveSource.js';
import { DIMENSIONS } from '../data/catalog.js';

// `skinOverride` renders a skin object that is not in skins/ (tests use it for a fixture skin).
const props = defineProps({ skinOverride: { type: Object, default: null } });

const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const skinStore = useSkinStore();

// Null for a moment during logout, after the stores reset and before the route changes.
const skin = computed(() => props.skinOverride ?? skinStore.currentSkin);
provideSkin(skin);

// The current screen's widgets register their queries and results here (see HeadlessPanel).
const screenData = provideScreenData();
const headless = ref(false);

// Wait for the theme stylesheet before rendering, so charts read the skin's colours, not defaults.
const themeReady = ref(false);
watch(
	skin,
	async (s) => {
		if (!s) return;
		themeReady.value = false;
		await ensureTheme(s);
		themeReady.value = true;
	},
	{ immediate: true },
);

// A shared link names its head (?skin=): open it, when that head exists.
watch(
	() => route.query.skin,
	(id) => {
		if (typeof id === 'string' && id !== skinStore.currentSkin?.id && getSkin(id)) skinStore.select(id);
	},
	{ immediate: true },
);

const screenId = computed(() => {
	if (!skin.value) return null;
	const wanted = route.params.screen;
	return wanted && skin.value.screens[wanted] ? wanted : firstScreen(skin.value);
});
const screen = computed(() => skin.value?.screens[screenId.value] ?? { widgets: [], columns: 12 });
const screenTitle = computed(() => screen.value.title ?? navLeaves(skin.value).find((n) => n.screen === screenId.value)?.label ?? '');

const title = computed(() => appTitle(skin.value));
const footer = computed(() => footerDisclaimer(skin.value));
const notice = computed(() => showcaseNotice(skin.value));
const noticeOpen = ref(false);
const modeLabel = computed(() =>
	session.mode === 'live' ? `Live · ${normalizeCustomer(session.customer)}` : 'Demo data · synthetic store',
);

// The default rule is the empty option (no rule sent); the others follow by id.
const defaultRuleLabel = computed(() => {
	const d = session.attributionRules.find((r) => r.isDefault);
	return d ? `${d.name} (default)` : 'Site default';
});
const otherRules = computed(() => session.attributionRules.filter((r) => !r.isDefault));

// Rate limit wait, with a countdown refreshed every second while calls wait.
const nowTick = ref(Date.now());
let ticker = null;
watch(
	() => session.apiWait,
	(w) => {
		if (w && !ticker) ticker = setInterval(() => (nowTick.value = Date.now()), 1000);
		if (!w && ticker) ticker = (clearInterval(ticker), null);
		nowTick.value = Date.now();
	},
	{ immediate: true },
);
onBeforeUnmount(() => ticker && clearInterval(ticker));
const apiWaitShown = computed(() => {
	const w = session.mode === 'live' ? session.apiWait : null;
	return w && { waiting: w.waiting, seconds: Math.max(1, Math.ceil((w.resumeAt - nowTick.value) / 1000)) };
});

// Undeclared dimensions of the live site, until dismissed (a new site shows its own list).
const dismissedFor = ref(null);
const undeclaredShown = computed(() => (session.mode === 'live' && dismissedFor.value !== session.site ? session.undeclared : []));

function go(id) {
	headless.value = false;
	skinStore.select(id);
	// Keep the same screen when the new skin has one with that id (every skin has "overview").
	const next = getSkin(id);
	if (!next.screens[screenId.value]) router.replace({ name: 'app', params: { screen: firstScreen(next) } });
}

/** New site: a fresh live source, and the grid remounts (keyed on the site) to query it. */
function switchSite(name) {
	session.selectSite(name);
	activateLiveSite(session);
}

function onLogout() {
	logout();
	router.push({ name: 'login' });
}
</script>
