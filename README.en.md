# UX Workbench

[日本語](README.md)

Work through a UX project step by step with your AI. The AI gathers material and drafts; you look, answer and choose on screen. It ships with UX Stack, a set of UX procedures an AI can follow.

![The road for a bike shop's booking change: six phases from left to right, the first done, the second marked “you are here”, and one next step on top](docs/images/road.png)

> The interface, the documentation below and UX Stack itself are currently in Japanese only. The content of a case can be in any language.

## Start

You need Node.js 20 or later. Nothing else is installed.

```bash
npx @unson/ux-workbench
```

A page opens with two choices.

- **Try the example.** No AI needed. Notice something overlooked, compare options you can operate, and end with one page to hand over.
- **Start with your own topic.** Write one sentence about what is wrong and give one piece of material: a URL, an image or some text (you can start without any). The page then shows one line that connects your AI (Claude Code, Codex, Cursor and others) and one sentence to ask it.

![Three options side by side, each with what you gain, what you lose and the assumptions it rests on](docs/images/lap.png)

In this first lap the AI drafts everything at once and asks at most three questions. You answer by choosing, try two or three options and pick one. The result is one page: the chosen option, the ones you did not choose, what is still a hypothesis, what may have been overlooked, and what to check next. Below it, the thinnest parts are listed so you know where to go deeper along the six phases.

You can also just tell the connected AI that you want to start. It explains the road and where you are, and gives you a URL only when you have something to decide.

**Whatever the AI writes is a hypothesis.** Only a person can confirm, decide or give a reason. If a version changed in the meantime, the write is refused and nothing is overwritten.

**`npx ux-workbench` is a different package by a different author. Always include `@unson/`.**

## Commands

```bash
npx @unson/ux-workbench                           # open the start page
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
