<template>
	<!-- Neutral bar for the showcase pages (all heads, anatomy, about), same look as the app bar. -->
	<div class="ehs-bar">
		<div class="ehs-bar__lead">
			<p class="ehs-bar__title">{{ APP_NAME }}</p>
			<span v-if="notice" class="ehs-info" :class="{ 'is-open': open }">
				<button
					type="button"
					class="ehs-info__btn"
					aria-label="About these layouts"
					aria-describedby="ehs-page-notice"
					:aria-expanded="open"
					data-test="notice-toggle"
					@click="open = !open"
					@blur="open = false"
				>
					<Info :size="15" aria-hidden="true" />
				</button>
				<span id="ehs-page-notice" class="ehs-info__pop" role="tooltip" data-test="showcase-notice">{{ notice }}</span>
			</span>
		</div>
		<nav class="ehs-bar__links" aria-label="Showcase">
			<router-link v-if="session.isAuthenticated" :to="{ name: 'app' }">App</router-link>
			<router-link v-else :to="{ name: 'login' }">Sign in</router-link>
			<router-link v-if="session.isAuthenticated" :to="{ name: 'heads' }">All heads</router-link>
			<router-link :to="{ name: 'anatomy' }">Anatomy</router-link>
			<router-link :to="{ name: 'about' }">About</router-link>
		</nav>
	</div>
</template>

<script setup>
import { ref } from 'vue';
import { Info } from 'lucide-vue-next';
import { APP_NAME } from '../config/copy.js';
import { useSessionStore } from '../stores/session.js';

defineProps({ notice: { type: String, default: '' } });
const session = useSessionStore();
const open = ref(false);
</script>
