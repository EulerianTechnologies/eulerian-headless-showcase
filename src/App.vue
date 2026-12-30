<template>
	<router-view />
</template>

<script setup>
import { watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { useSkinStore } from './stores/skin.js';
import { appTitle } from './config/copy.js';

const route = useRoute();
const skin = useSkinStore();

// Browser-tab title follows the title rule inside the app, plain app name elsewhere.
watchEffect(() => {
	document.title = appTitle(route.name === 'app' ? skin.currentSkin : null);
});
</script>
