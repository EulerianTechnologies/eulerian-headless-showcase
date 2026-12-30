<template>
	<div class="ehs-page">
		<ShowcaseBar />
		<main class="ehs-page__body about">
			<h1>About this showcase</h1>
			<section v-for="s in ABOUT.sections" :key="s.title">
				<h2>{{ s.title }}</h2>
				<p v-for="(p, i) in s.paragraphs" :key="i">{{ p }}</p>
			</section>
			<section>
				<h2>Disclaimer</h2>
				<p data-test="about-disclaimer">{{ LOGIN_DISCLAIMER }}</p>
			</section>
			<section>
				<h2>Open source</h2>
				<p>
					MIT licensed. Source, skin tutorial and documentation:
					<a :href="REPO_URL" rel="noopener noreferrer" data-test="repo-link">{{ REPO_URL }}</a>
				</p>
			</section>
		</main>
		<ShowcaseFooter />
	</div>
</template>

<script setup>
import ShowcaseBar from '../components/ShowcaseBar.vue';
import ShowcaseFooter from '../components/ShowcaseFooter.vue';
import { ABOUT, LOGIN_DISCLAIMER, REPO_URL } from '../config/copy.js';
</script>

<style scoped>
.about {
	max-width: 46rem;
}
.about h2 {
	margin: 1.5rem 0 0.4rem;
	font-size: 1.1rem;
}
.about p {
	line-height: 1.6;
}
</style>
