import js from '@eslint/js';
import pluginVue from 'eslint-plugin-vue';
import globals from 'globals';

export default [
	{ ignores: ['dist/', 'coverage/', 'public/demo-data/', 'mocks/public/'] },
	js.configs.recommended,
	...pluginVue.configs['flat/recommended'],
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// Formatting is left to the editor; these stylistic rules fight tab indentation.
			'vue/html-indent': 'off',
			'vue/max-attributes-per-line': 'off',
			'vue/singleline-html-element-content-newline': 'off',
			'vue/html-self-closing': 'off',
			// Guardrail: no v-html on API data. Banned outright to keep it auditable.
			'vue/no-v-html': 'error',
			'no-console': ['error', { allow: ['warn', 'error'] }],
			// Sparkline is a component name fixed by the spec (HANDOFF.md, shared components).
			'vue/multi-word-component-names': ['error', { ignores: ['Sparkline'] }],
		},
	},
];
