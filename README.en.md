# UX Workbench

[日本語](README.md)

Work through a UX project step by step with your AI. The AI gathers material and drafts; you look, answer and choose on screen. It ships with UX Stack, a set of UX procedures an AI can follow.

![The road for a bike shop's booking change: six phases from left to right, the first done, the second marked “you are here”, and one next step on top](docs/images/road.png)

> The interface, the documentation below and UX Stack itself are currently in Japanese only. The content of a case can be in any language.

## Connect your AI

You need Node.js 20 or later. Nothing else is installed.

```bash
npx @unson/ux-workbench init my-case --title "Booking change"                      # an empty case
claude mcp add ux-workbench -- npx -y @unson/ux-workbench mcp "$PWD/my-case"          # connect Claude Code
```

For other MCP clients, add this (use an absolute path):

```json
{ "mcpServers": { "ux-workbench": { "command": "npx", "args": ["-y", "@unson/ux-workbench", "mcp", "/…/my-case"] } } }
```

Then repeat three things:

1. **Ask.** “Move the UX Workbench case forward from this page and these meeting notes, and open the screen.” Your AI reads the material; the tool never fetches anything itself.
2. **Look.** Open the URL it returns. Press a phase to see its items; press an item to see why it exists, the result (or a sample), what information it needs, and the next move. AI changes appear without reloading.
3. **Answer.** Only what a person alone knows is asked, as short questions. Answers, confirmations and choices are stored in the case and read by the AI next.

![The “goal” item: the artifact on the left, required information and the confirm / wrong buttons on the right](docs/images/item.png)

**Whatever the AI writes is a hypothesis.** Only a person can confirm, decide or give a reason. If a version changed in the meantime, the write is refused and nothing is overwritten.

**`npx ux-workbench` is a different package by a different author. Always include `@unson/`.**

## Try the example

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

Open <http://127.0.0.1:4173/>. Answers are written to `examples/bike-shop/case.json`; `git checkout examples` restores it. The “つながり” (connections) view shows what depends on what, and what a change would make stale. The shop, the people and all numbers are fictional.

![Four options for picking a new time](docs/images/options.png)

## Commands

```bash
npx @unson/ux-workbench init my-case --title Name # an empty case; without --title, a starter with examples
npx @unson/ux-workbench mcp my-case               # connect an AI (MCP over stdio)
npx @unson/ux-workbench serve my-case             # open without an AI; changes are saved to the case
npx @unson/ux-workbench check my-case             # shape errors, gaps, and whose turn is next
npx @unson/ux-workbench build my-case -o out.html # bundle into a single HTML file to hand over
npx @unson/ux-workbench import work.json my-case  # bring back changes made in that HTML
npx @unson/ux-workbench skills <skills folder>    # copy UX Stack and the guide for your agent
```

A case is `case.json` (versions of each artifact) plus `assets/`. Add `board.json`, `screen.js` and `screen.css` to compare working screens. See [docs/case-format.md](docs/case-format.md).

## Coming from 0.1

Cases made for 0.1 still build unchanged, with the same screen and the same saved format. To move one to the new board, run `npx @unson/ux-workbench upgrade <old> <new>`; the old folder is left as it is.

## Saving and embedding

Changes made under `serve` and `mcp` are saved to `case.json`. The built HTML makes no network requests. Opened on its own, it keeps changes in that browser. Opened in another app's sandboxed `iframe`, it saves to the host over a `MessageChannel`. See [docs/embedding.md](docs/embedding.md).

## Limitations

- The interface is Japanese only.
- It does not call an AI or fetch URLs by itself. You ask the AI you connected. Without MCP, you can copy a request and paste the answer back.
- It is not for several people editing from different machines. When two changes hit the same artifact, the first stays and the second is offered for copying.
- The checks find gaps in what was written down. They cannot notice facts nobody recorded.

## Development

[CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
