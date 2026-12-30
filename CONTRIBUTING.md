# Contributing

Issues and pull requests are welcome. [HANDOFF.md](HANDOFF.md) is the spec; read its Guardrails section first.

## Adding a head

Follow the [skin tutorial](docs/skin-tutorial.md):

```bash
npm run new-skin
npm run check-skins
```

A head is data only: `skins/<id>/skin.yml` and `skins/<id>/theme.css`. Code never branches on a skin id.

## Trademark rules (every head)

- No vendor logos, wordmarks, icon sets, proprietary fonts or screenshots in the repo.
- Recreate the look from scratch. Never copy third-party CSS, HTML or JavaScript (some analytics front ends are GPL: copied code would pull GPL terms into this MIT repo).
- Skins are labelled "Style #N". Never name the product a skin evokes: not in the label, code, comments, docs, commit messages or pull requests.

## Before opening a pull request

```bash
npm run lint
npm test
npm run build && npm run check-dist
```

If you change the demo generator, run `perl tools/make-demo-data.pl` and commit `public/demo-data`. Never commit a token or an `.env*.local` file.
