import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "../../scripts/check-private.js";

// この検査の見本そのものが引っかからないよう、文字を分けて書く
test("混入検査は、鍵、個人のフォルダ、メール、社内のアドレス、課題番号、外部のURLを見つける", () => {
  for (const bad of ["gh" + "p_" + "a".repeat(36), "/Us" + "ers/someone/x", "someone" + "@" + "mail.co.jp", "192.168" + ".0.12", "ABC" + "-123", "https:" + "//intra.net.jp/x"]) assert.equal(inspect(bad, "x").length, 1, bad);
  for (const good of ["http://127.0.0.1:4173/", "https://github.com/x", "UTF-8", "SHA-256", "noreply@anthropic.com", "actions/checkout@v4"]) assert.deepEqual(inspect(good, "x"), [], good);
});
