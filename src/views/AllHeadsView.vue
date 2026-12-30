<template>
	<div class="ehs-page">
		<ShowcaseBar :notice="notice" />
		<div class="ehs-page__body">
			<h1>All heads</h1>
			<p class="ehs-page__lede">
				Every head's overview, side by side, for the same period. Change the dates and all of them follow: one data vault,
				{{ skins.length }} interchangeable heads.
				<template v-if="session.mode === 'live'">Identical queries are sent once and shared by every head.</template>
			</p>
			<div class="ehs-heads__controls">
				<DateRangeCompare />
				<router-link :to="{ name: 'app' }" class="ehs-link" data-test="back-to-app">Back to {{ skin.currentSkin?.label ?? 'the app' }}</router-link>
			</div>
			<!-- One segment bar for every head: segments are shared, like the period. -->
			<div class="ehs-heads__segments">
				<SegmentBar />
			</div>
			<div class="ehs-heads__grid">
				<SkinTile v-for="s in skins" :key="`${s.id}:${session.site}`" :skin="s" />
			</div>
		</div>
		<ShowcaseFooter />
	</div>
</template>

<script setup>
import { computed } from 'vue';
import ShowcaseBar from '../components/ShowcaseBar.vue';
import ShowcaseFooter from '../components/ShowcaseFooter.vue';
import SkinTile from '../components/SkinTile.vue';
import DateRangeCompare from '../components/DateRangeCompare.vue';
import SegmentBar from '../components/SegmentBar.vue';
import { skins, normalizeSkin } from '../skins/loader.js';
import { provideSkin } from '../skins/context.js';
import { useSessionStore } from '../stores/session.js';
import { useSkinStore } from '../stores/skin.js';
import { allHeadsNotice } from '../config/copy.js';

const session = useSessionStore();
const skin = useSkinStore();
// The period picker sits outside any head: it gets a neutral skin context (default wording).
provideSkin(computed(() => normalizeSkin({ id: 'neutral', label: 'All heads' })));
const notice = allHeadsNotice();
</script>
