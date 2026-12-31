import base from "./vitest.config.mjs";

/** The accuracy test needs a running app, so it is kept apart from the unit tests. */
export default { ...base, test: { ...base.test, include: ["eval/**/*.eval.ts"] } };
