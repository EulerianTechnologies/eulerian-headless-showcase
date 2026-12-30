# CLAUDE.md

Read HANDOFF.md first. It is the spec for this repo.

- Stack: Vue 3, Vite, Pinia, vue-router (hash history), vue-echarts. Perl only in tools/.
- Skins are skins/<id>/skin.yml + theme.css. Never branch on a skin id in code.
- Only src/data/translate.js knows dedimension syntax.
- Token: Pinia memory only. Never persisted, logged or put in a URL.
- No vendor logos, fonts, icons or copied CSS. Skins are "Style #N" (ids style-N): no product or vendor name in any tracked file. The mapping is in git-ignored CLAUDE.local.md only.
- Commands: npm run dev | npm test | npm run build | npm run check-dist | npm run new-skin [-- <id>] | npm run check-skins | perl tools/make-demo-data.pl
