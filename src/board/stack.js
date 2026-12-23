// Node から UX Stack を読む。正本は skills/ux-* の1つだけで、画面もここから組み立てる。
import { readFileSync } from "node:fs";
import { readStack } from "./work.js";

const skill = path => readFileSync(new URL("../../skills/" + path, import.meta.url), "utf8"), own = name => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
let read = null;
export function stackDefinition() {
  if (read) return read;
  // 「まず1周」は、この道具だけの進め方。UX Stack の正本には足さず、ここで重ねる
  const roadmap = own("roadmap.ja.json"), stack = JSON.parse(skill("ux-mode/references/stack.json")), contracts = {};
  stack.playbooks = { ...roadmap.playbooks, ...stack.playbooks };
  for (const name of Object.keys(stack.skills)) {
    const body = skill(`ux-${name}/SKILL.md`).replace(/^---\n[\s\S]*?\n---\n/, "").trim(), [head, ...rest] = body.split("\n");
    contracts[name] = { title: head.replace(/^#\s*/, ""), body: rest.join("\n").trim() };
  }
  return read = { stack, contracts, labels: own("labels.ja.json"), shapes: own("shapes.json"), roadmap, samples: own("samples.ja.json"), version: own("stack-version.json").version };
}
export const loadStack = () => readStack(stackDefinition());
