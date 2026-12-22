# UX Workbench

[日本語](README.md)

Lay out UX options as working screens on one canvas, let a person choose, and hand the decisions back to an AI.

![The canvas: facts from the field, ways of working, scope, the current screen, screen options, and the resulting design, left to right](docs/images/bike-shop-all.png)

- **One view, from upstream to downstream.** Facts, ways of working, scope, screen options and the resulting design are connected.
- **Options you can use.** Every option can be clicked through to the end. Upstream decisions show up in the downstream screens immediately.
- **Conflicts surface.** You are told when a decision rests on an unverified assumption, or on something left out of scope.
- **Only decisions are handed over.** Export them as text or JSON for the AI that does the next step.

Cases are mostly written by an AI. The guide for it is [skills/ux-workbench/SKILL.md](skills/ux-workbench/SKILL.md) (in Japanese).

> The tool's own interface is currently Japanese only. The content of a case can be in any language.

## Open an example in five minutes

You need Node.js 20 or later. There are no dependencies to install.

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

Open <http://127.0.0.1:4173/> and try this:

1. Press “3 選び方” in the top bar. Four options for picking a new time appear.
2. Press the buttons inside an option and change the booking.
3. Press “これにする” (choose this) under the one you like.
4. Press “決まった形” (result) to see the chosen options combined.
5. Press “結果を渡す” (hand over) at the top right to get the decisions as text or JSON.

![Four options for picking a new time](docs/images/bike-shop-options.png)

There is a desktop example too: `node bin/ux-workbench.js serve examples/library-desk`

![Two options for a library desk screen](docs/images/library-desk-options.png)

The shop, the library and all numbers in the examples are fictional.

## Make your own case

```bash
npx @unson/ux-workbench init my-case              # copy a starter case
npx @unson/ux-workbench check my-case             # check shape, references, missing text
npx @unson/ux-workbench serve my-case             # open locally; reload after editing
npx @unson/ux-workbench build my-case -o out.html # bundle into a single HTML file
```

The package is not on npm yet. Until it is, run `node bin/ux-workbench.js` in this folder instead of `npx @unson/ux-workbench`.

A case is three files: `case.json` (facts, scope, questions and options, consistency rules), `screen.js` (screens and behaviour) and `screen.css`. The format is documented in [docs/case-format.md](docs/case-format.md) (in Japanese).

## Controls

| To | Mouse and touch | Key |
|---|---|---|
| Pan, zoom | Drag, wheel, pinch | |
| All / upstream / downstream | Top bar | `0` / `u` / `d` |
| Go to a question / the result | Top bar | `1`–`9` / `r` |
| Previous, next option | Arrows at the bottom left on phones | `←` `→` |
| Choose / rule out / note | Buttons under an option | `a` / `x` / `m` |

## Saving and embedding

The built HTML makes no network requests. Opened on its own, it keeps decisions in that browser.

Opened in another app's sandboxed `iframe`, it saves decisions to the host over a `MessageChannel`. See [docs/embedding.md](docs/embedding.md) (in Japanese).

## Limitations

- The interface is Japanese only.
- There is no live collaboration. When embedded, a version conflict stops saving; nothing is overwritten.

## Development

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
