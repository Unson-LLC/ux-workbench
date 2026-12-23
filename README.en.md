# UX Workbench

[日本語](README.md)

See the whole UX process and everything it produces on one board. It ships with UX Stack, a set of UX procedures an AI can follow.

![The board for a bike shop's booking change: request, facts, decisions, experience, flow, screen options and screens, connected by lines](docs/images/board.png)

- **Know where you are and whose turn is next.** Human turns and AI turns are shown separately.
- **Artifacts look like what they are.** States are a diagram, the experience is a map, screens can be used. Sources, versions and what would overturn each one are kept with it.
- **See the impact before you change something.** Editing an upstream artifact first shows which ones will go stale.
- **Hand the next step to an AI.** The request includes the procedure, the inputs and what is missing. Whatever comes back is stored as a hypothesis until a person confirms it.
- **Gaps surface.** Stories missing from the flow, fields nobody owns, and things dropped without asking are listed with their location.

> The interface, the documentation below and UX Stack itself are currently in Japanese only. The content of a case can be in any language.

![The “objects” artifact: who can do what, fields nobody owns yet, and its state and sources on the right](docs/images/artifact.png)

## Open the example in five minutes

You need Node.js 20 or later. There are no dependencies to install.

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

Open <http://127.0.0.1:4173/> and try this:

1. Press “次はこれ” (next) at the top. An AI draft opens; choose “確かめた” (confirmed) or “違う” (wrong).
2. Open “画面案と決定” (options and decisions) and press “3 選び方”. Four working options appear.

   ![Four options for picking a new time](docs/images/options.png)

3. Open “事実” (facts) and press “盤面で見る” (show on board) to see what a change would make stale.

   ![The board with the artifacts affected by a change in the facts marked](docs/images/impact.png)

4. Press “見落とし” (gaps) and pick one to jump to it.
5. Press “AIに渡す” (hand to AI) for the request for the next step.

The shop, the people and all numbers are fictional.

## Make your own case

```bash
npx @unson/ux-workbench init my-case              # copy a starter case
npx @unson/ux-workbench check my-case             # shape errors, gaps, and whose turn is next
npx @unson/ux-workbench serve my-case             # open locally; reload after editing
npx @unson/ux-workbench build my-case -o out.html # bundle into a single HTML file
npx @unson/ux-workbench import work.json my-case  # bring changes made in the browser back
npx @unson/ux-workbench skills <skills folder>    # copy UX Stack and the guide for your agent
```

**`npx ux-workbench` is a different package by a different author. Always include `@unson/`.**

A case is `case.json` (versions of each artifact) plus `assets/`. Add `board.json`, `screen.js` and `screen.css` to compare working screens. See [docs/case-format.md](docs/case-format.md).

## Coming from 0.1

Cases made for 0.1 still build unchanged, with the same screen and the same saved format. To move one to the new board, run `npx @unson/ux-workbench upgrade <old> <new>`; the old folder is left as it is.

## Saving and embedding

The built HTML makes no network requests. Opened on its own, it keeps changes in that browser. Opened in another app's sandboxed `iframe`, it saves to the host over a `MessageChannel`. See [docs/embedding.md](docs/embedding.md).

## Limitations

- The interface is Japanese only.
- It does not call an AI by itself. You copy the request and paste the answer back.
- There is no live collaboration. When embedded, a version conflict stops saving; nothing is overwritten.
- The checks find gaps in what was written down. They cannot notice facts nobody recorded.

## Development

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
