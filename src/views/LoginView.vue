<template>
	<div class="login">
		<header class="head">
			<p class="brand">Eulerian <span>Headless Showcase</span></p>
			<p class="tagline">One data vault. Interchangeable heads.</p>
		</header>

		<!-- Step 1: where the data comes from. Two blocks: the demo first (no account needed), then a
		     real Eulerian account. The block in use is highlighted. -->
		<section class="card" aria-labelledby="step1-title">
			<h2 id="step1-title"><span class="step">1</span> Choose your data</h2>

			<div class="source" :class="{ active: session.mode === 'demo' }" data-test="source-demo">
				<h3>Explore demo data</h3>
				<p class="ehs-muted">A synthetic online store. No account needed, nothing is sent to Eulerian.</p>
				<p v-if="session.mode === 'demo'" class="msg ok" role="status">Demo data selected.</p>
				<button v-else type="button" data-test="demo" class="ehs-btn ehs-btn--primary" @click="chooseDemo">Explore demo data</button>
			</div>

			<p class="or" aria-hidden="true"><span>or</span></p>

			<div class="source" :class="{ active: session.mode !== 'demo' && session.verified }" data-test="source-account">
				<h3>Connect your Eulerian account</h3>
				<div v-if="session.mode === 'demo'" class="alt">
					<p class="ehs-muted">See your own site's data through every head, with your API token.</p>
					<button type="button" class="ehs-btn" data-test="use-credentials" @click="session.useCredentials()">Use my credentials instead</button>
				</div>

				<div v-else class="fields" @keydown.enter="canVerify && session.verify()">
					<fieldset class="residency">
						<legend>Data residency</legend>
						<label v-for="r in residencies" :key="r.id" class="choice">
							<input v-model="residency" type="radio" name="residency" :value="r.id" />
							{{ r.label }}
						</label>
					</fieldset>

					<label class="field">
						<span>Customer domain</span>
						<span class="host">
							<input v-model="customer" data-test="customer" type="text" autocomplete="off" spellcheck="false" autocapitalize="off" />
							<span class="ehs-muted">.api.eulerian.{{ tld }}</span>
						</span>
					</label>

					<label class="field">
						<span>API token</span>
						<!-- Shown in clear on purpose (project owner decision), so typos are visible. -->
						<input v-model="token" data-test="token" type="text" autocomplete="off" spellcheck="false" autocapitalize="off" />
						<small class="ehs-muted">Kept in this tab's memory only and sent only to the Eulerian API.</small>
					</label>

					<button type="button" data-test="verify" class="ehs-btn ehs-btn--primary" :disabled="!canVerify" @click="session.verify()">
						{{ session.check.status === 'checking' ? 'Checking…' : 'Verify credentials' }}
					</button>

					<p v-if="session.verified" data-test="check-ok" class="msg ok" role="status">
						Connected to <strong>{{ host }}</strong> ({{ residencyLabel }}).
						{{ session.sites.length === 1 ? '1 site' : `${session.sites.length} sites` }}, switchable in the header once inside.
					</p>
					<p v-if="session.check.status === 'failed'" data-test="check-error" class="msg err" role="alert">
						{{ checkMessage(session.check.result, host) }}
					</p>

					<details v-if="mockTokens" class="dev">
						<summary>Mock credentials (dev only)</summary>
						<p>Customer domains: {{ mockCustomers }}</p>
						<ul>
							<li v-for="(desc, t) in mockTokens" :key="t"><code>{{ t }}</code> {{ desc }}</li>
						</ul>
					</details>
				</div>
</div>
		</section>

		<!-- Step 2: skin and disclaimer -->
		<section class="card" :class="{ locked: !step2 }" aria-labelledby="step2-title">
			<h2 id="step2-title"><span class="step">2</span> Choose a head</h2>
			<p v-if="!step2" class="ehs-muted">Pick demo data or verify your credentials to continue.</p>

			<template v-else>
				<div class="skins" role="radiogroup" aria-label="Interface style">
					<button
						v-for="s in skins"
						:key="s.id"
						type="button"
						role="radio"
						:data-test="`skin-${s.id}`"
						:aria-checked="selected === s.id"
						class="skin"
						:class="{ selected: selected === s.id }"
						@click="pick(s.id)"
					>
						<span class="skin-label">{{ s.label }}</span>
					</button>
				</div>

				<DisclaimerAck v-model="acknowledged" data-test="ack" />

				<button type="button" data-test="enter" class="ehs-btn ehs-btn--primary enter" :disabled="!canEnterNow" @click="enter">
					Enter
				</button>
			</template>
		</section>

		<footer class="foot ehs-muted">
			<p>{{ LOGIN_DISCLAIMER }}</p>
			<router-link to="/about">About this showcase</router-link> · <router-link to="/anatomy">Anatomy of a head</router-link>
		</footer>
	</div>
</template>

<script setup>
import { computed, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { afterLogin } from '../router/next.js';
import DisclaimerAck from '../components/DisclaimerAck.vue';
import { useSessionStore } from '../stores/session.js';
import { useSkinStore } from '../stores/skin.js';
import { usePeriodStore, liveBounds } from '../stores/period.js';
import { activateLiveSite } from '../data/activate.js';
import { skins } from '../skins/loader.js';
import { RESIDENCIES } from '../config/residency.js';
import { normalizeCustomer } from '../config/customer.js';
import { LOGIN_DISCLAIMER, checkMessage } from '../config/copy.js';
import { canVerify as canVerifyRule, canEnter } from '../auth/rules.js';

const router = useRouter();
const route = useRoute();
const session = useSessionStore();
const skinStore = useSkinStore();
const period = usePeriodStore();
const residencies = Object.values(RESIDENCIES);

// Inputs write straight into the session store: the token never sits in component state,
// and every edit goes through setField so a verified check resets.
const bind = (field) =>
	computed({
		get: () => session[field] ?? '',
		set: (v) => session.setField(field, v),
	});
const residency = bind('residency');
const customer = bind('customer');
const token = bind('token');

const residencyLabel = computed(() => RESIDENCIES[session.residency]?.label ?? '');
const tld = computed(() => RESIDENCIES[session.residency]?.tld ?? 'com');
// Shown while typing: any text, so not apiHost() (which refuses an invalid customer).
const host = computed(() => `${normalizeCustomer(session.customer) || '…'}.api.eulerian.${RESIDENCIES[session.residency]?.tld ?? 'com'}`);
const canVerify = computed(() =>
	canVerifyRule({ residency: session.residency, customer: session.customer, token: session.token, status: session.check.status }),
);
const step2 = computed(() => session.mode === 'demo' || (session.verified && Boolean(session.site)));

// The skin flagged `preselected: true` in its skin.yml starts selected (never hard-code an id here).
const selected = ref(skins.find((s) => s.preselected)?.id ?? null);
const acknowledged = ref(false);
const canEnterNow = computed(() =>
	canEnter({ mode: session.mode, verified: session.verified, site: session.site, skinId: selected.value, acknowledged: acknowledged.value }),
);

// The acknowledgement covers every skin, so changing the choice keeps the tick.
function pick(id) {
	selected.value = id;
}

function chooseDemo() {
	session.chooseDemo();
}

function enter() {
	if (!canEnterNow.value) return;
	if (session.mode === 'live') {
		// From here every widget reads the site's real aggregates; a new login builds a new source.
		activateLiveSite(session);
		period.setBounds(liveBounds());
	}
	skinStore.select(selected.value);
	session.enter();
	router.push(afterLogin(route.query.next));
}

// Dev-only hint listing the MSW scenarios. The DEV branch is stripped from production builds.
const mockTokens = shallowRef(null);
const mockCustomers = ref('');
if (import.meta.env.DEV && import.meta.env.MODE !== 'test' && import.meta.env.VITE_MOCKS !== 'off') {
	import('../../mocks/handlers.js').then((m) => {
		mockTokens.value = m.MOCK_TOKENS;
		mockCustomers.value = Object.entries(m.MOCK_CUSTOMERS)
			.map(([r, c]) => `${RESIDENCIES[r].label}: ${c.join(', ')}`)
			.join(' · ');
	});
}
</script>

<style scoped>
.login {
	max-width: 46rem;
	margin: 0 auto;
	padding: 3rem 1rem 2rem;
}
.head {
	margin-bottom: 1.5rem;
}
.brand {
	margin: 0;
	font-size: 1.6rem;
	font-weight: 700;
	letter-spacing: -0.01em;
}
.brand span {
	color: var(--ehs-accent);
}
.tagline {
	margin: 0.25rem 0 0;
	color: var(--ehs-muted);
}
.card {
	background: var(--ehs-surface);
	border: 1px solid var(--ehs-border);
	border-radius: calc(var(--ehs-radius) * 1.5);
	padding: 1.25rem 1.5rem 1.5rem;
	margin-bottom: 1rem;
}
.card.locked {
	opacity: 0.75;
}
h2 {
	display: flex;
	align-items: center;
	gap: 0.6rem;
	margin: 0 0 1rem;
	font-size: 1.1rem;
}
.step {
	display: inline-grid;
	place-items: center;
	width: 1.6rem;
	height: 1.6rem;
	border-radius: 50%;
	background: var(--ehs-accent);
	color: var(--ehs-accent-fg);
	font-size: 0.85rem;
}
.fields {
	display: grid;
	gap: 1rem;
	justify-items: start;
}
.residency {
	display: flex;
	gap: 1.25rem;
	margin: 0;
	padding: 0;
	border: 0;
}
.residency legend {
	padding: 0;
	margin-bottom: 0.35rem;
	font-weight: 600;
}
.choice {
	display: flex;
	gap: 0.35rem;
	align-items: center;
}
.host {
	display: flex;
	gap: 0.35rem;
	align-items: center;
}
.host input {
	flex: 1;
}
.field {
	display: grid;
	gap: 0.3rem;
	width: 100%;
	max-width: 26rem;
}
.field > span:first-child {
	font-weight: 600;
}
.field input {
	width: 100%;
	padding: 0.5rem 0.65rem;
	border: 1px solid var(--ehs-border);
	border-radius: var(--ehs-radius);
	background: var(--ehs-surface);
}
.msg {
	margin: 0;
	padding: 0.6rem 0.8rem;
	border-radius: var(--ehs-radius);
}
.ok {
	background: var(--ehs-ok-bg);
	color: var(--ehs-ok);
}
.err {
	background: var(--ehs-err-bg);
	color: var(--ehs-err);
}
/* The two data sources, one block each; the one in use gets the accent border. */
.source {
	display: grid;
	gap: 0.6rem;
	justify-items: start;
	padding: 1rem 1.1rem 1.1rem;
	border: 1px solid var(--ehs-border);
	border-radius: var(--ehs-radius);
}
.source.active {
	border-color: var(--ehs-accent);
	box-shadow: 0 0 0 1px var(--ehs-accent);
}
.source h3 {
	margin: 0;
	font-size: 1rem;
}
.source p {
	margin: 0;
}
.source .fields {
	width: 100%;
}
.alt {
	display: grid;
	gap: 0.6rem;
	justify-items: start;
}
/* "or" between the blocks: a centred word on a rule. */
.or {
	display: flex;
	align-items: center;
	gap: 0.75rem;
	margin: 0.9rem 0;
	color: var(--ehs-muted);
	font-size: 0.9rem;
}
.or::before,
.or::after {
	content: '';
	flex: 1;
	border-top: 1px solid var(--ehs-border);
}
.dev {
	font-size: 0.85rem;
	color: var(--ehs-muted);
}
.dev ul {
	margin: 0.4rem 0 0;
	padding-left: 1.2rem;
}
.skins {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
	gap: 0.6rem;
	margin-bottom: 1rem;
}
.skin {
	display: grid;
	gap: 0.15rem;
	padding: 0.85rem 1rem;
	text-align: left;
	border: 1px solid var(--ehs-border);
	border-radius: var(--ehs-radius);
	background: var(--ehs-surface);
	cursor: pointer;
}
.skin.selected {
	border-color: var(--ehs-accent);
	box-shadow: 0 0 0 1px var(--ehs-accent);
}
.skin small {
	color: var(--ehs-muted);
}
.skin-label {
	font-weight: 600;
}
.enter {
	margin-top: 1rem;
	min-width: 8rem;
}
.foot {
	font-size: 0.85rem;
}
.foot p {
	margin: 0 0 0.4rem;
}
</style>
