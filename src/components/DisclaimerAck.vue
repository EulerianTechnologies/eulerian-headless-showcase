<template>
	<label class="ack">
		<input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', $event.target.checked)" />
		<span>{{ DISCLAIMER_CHECKBOX }}</span>
	</label>
</template>

<script setup>
import { DISCLAIMER_CHECKBOX } from '../config/copy.js';

defineProps({ modelValue: { type: Boolean, default: false } });
defineEmits(['update:modelValue']);
</script>

<style scoped>
.ack {
	display: flex;
	gap: 0.6rem;
	align-items: flex-start;
	padding: 0.75rem 0.9rem;
	border: 1px solid var(--ehs-border);
	border-radius: var(--ehs-radius);
	background: var(--ehs-bg);
	cursor: pointer;
}
.ack input {
	margin-top: 0.2rem;
	flex: none;
}
</style>
