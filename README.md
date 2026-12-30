# Personal Website

Zhanchao Yang

Source for [zhanchaoyang.com](https://zhanchaoyang.com): research, professional work, writing, and a small 3D city.

The site is plain HTML, CSS, and JavaScript, served from GitHub Pages. There is no framework and no build step. The npm packages are only for linting.

## Pages

| Page | File |
| --- | --- |
| Home | [`index.html`](index.html) |
| Research | [`pages/research.html`](pages/research.html) |
| Work | [`pages/professional-work.html`](pages/professional-work.html) |
| Thoughts | [`pages/blog.html`](pages/blog.html) |
| CV | [`pages/cv.html`](pages/cv.html) |
| Awards | [`pages/awards.html`](pages/awards.html) |
| About | [`pages/about-me.html`](pages/about-me.html) |
| Contact | [`pages/contact.html`](pages/contact.html) |

The other files in `pages/` are individual projects, essays, and reading notes.

The About page includes two interactive 3D scenes, Little Zhanchao's World ([`js/about-world.js`](js/about-world.js)) and Zhanchao Mind City ([`js/mind-city.js`](js/mind-city.js)). Both are procedural and drawn directly in WebGL, with no 3D library or model files.

## Run locally

With Node.js 20 or later:

```bash
node .claude/serve.mjs
```

Then open <http://localhost:8931>. Set `PORT` to use another port.

## Lint

```bash
npm ci
npm run lint   # stylelint and ESLint
npm run fix    # auto-fix what can be fixed
```

Both linters also run in GitHub Actions on pull requests to `main` and pushes to `main`.

## Preview and deploy

- **Production:** GitHub Pages serves the site at the domain in [`CNAME`](CNAME).
- **Pull requests:** each PR from a branch in this repository gets a Vercel preview, with the link posted as a comment. PRs from forks are skipped.
- **Manual preview:** `./scripts/preview.sh` deploys the current working tree to a Vercel preview URL. Add `--open` to open it in the browser. This needs a Vercel account.

## Structure

```text
index.html    Home page
pages/        All other pages
css/          Shared styles (home.css) and per-page styles
js/           Shared scripts (home.js, analytics.js) and per-page scripts
assets/       Images, CV PDF, map data, and essay text in Markdown
scripts/      Vercel preview script
.claude/      Local server and map asset generators
```

The generators in `.claude/` only need re-running when a map changes. Run them from the repository root:

| Script | Output |
| --- | --- |
| `build-globe.mjs` | `assets/globe-land.json` |
| `build-puzzle.mjs` | `assets/about/puzzle-map.svg` (run `build-globe.mjs` first) |
| `build-map.mjs` | `assets/philly-map.svg` |

## License

This repository uses a [custom license](LICENSE) with two parts, effective December 29, 2026:

- **Code** (HTML markup, CSS, JavaScript, and scripts): open source under the MIT License. You may reuse it if you keep the copyright and license notice.
- **Content** (text, images, PDFs, and everything in `assets/`): [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). You may share it unmodified, with credit, for noncommercial purposes.

Third-party material stays under its owners' terms.
