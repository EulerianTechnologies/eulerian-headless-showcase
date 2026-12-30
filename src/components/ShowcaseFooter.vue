<template>
	<!-- Footer of the showcase pages (all heads, anatomy, about): the disclaimer appears on every screen (HANDOFF guardrail). -->
	<footer class="ehs-page__footer" data-test="footer">{{ LOGIN_DISCLAIMER }}</footer>
</template>

<script setup>
import { LOGIN_DISCLAIMER } from '../config/copy.js';
</script>
