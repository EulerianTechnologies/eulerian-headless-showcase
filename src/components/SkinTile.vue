<template>
	<article class="ehs-tile" :data-test="`tile-${skin.id}`">
		<h2 class="ehs-tile__label">{{ skin.label }}</h2>
		<!-- A real skin: its own context, theme and overview screen, at its native layout. -->
		<div v-if="themeReady" class="ehs-skin" :data-skin="skin.id">
			<div class="ehs-skin__main">
				<DashboardGrid :screen="skin.screens.overview" :segment-bar="false" />
			</div>
		</div>
	</article>
</template>

<script setup>
import { computed, ref } from 'vue';
import DashboardGrid from './DashboardGrid.vue';
import { provideSkin } from '../skins/context.js';
import { ensureTheme } from '../skins/theme.js';

const props = defineProps({ skin: { type: Object, required: true } });
provideSkin(computed(() => props.skin));

// Render once the theme is in, so charts read the skin's colours.
const themeReady = ref(false);
ensureTheme(props.skin).then(() => (themeReady.value = true));
</script>
