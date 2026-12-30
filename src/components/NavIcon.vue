<template>
	<component :is="icon" v-if="icon" class="ehs-icon" :size="size" :stroke-width="1.75" aria-hidden="true" />
</template>

<script setup>
import { computed } from 'vue';
import { ICONS } from './icons.js';

// Unknown names render nothing rather than failing (the skin validator reports them).
const props = defineProps({ name: { type: String, default: '' }, size: { type: Number, default: 18 } });
const icon = computed(() => ICONS[props.name] ?? null);
</script>
