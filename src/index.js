// Node から使う公開API。
import { checkWork } from "./board/work.js";
import { loadStack } from "./board/stack.js";

export { checkCase } from "./cli/check.js";
export { buildCase } from "./cli/build.js";
export { validateDecisions } from "./engine/model.js";
/** 埋め込み先が受け取った作業（uxw.work/1）を、形、大きさ、案件IDで検査する。 */
export const validateWork = (value, { caseId } = {}) => checkWork(loadStack(), value, { caseId });
