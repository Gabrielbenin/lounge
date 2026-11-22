import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, readSession, signSession, verifyPassword } from "./crypto.ts";

test("senha: confere a certa, recusa a errada e hash malformado", () => {
  const h = hashPassword("segredo-longo");
  assert.ok(verifyPassword("segredo-longo", h));
  assert.ok(!verifyPassword("segredo-errado", h));
  assert.ok(!verifyPassword("x", "lixo"));
});

test("sessão: válida, adulterada, expirada, segredo errado", () => {
  const c = signSession("ana_1", "s3gr3do");
  assert.equal(readSession(c, "s3gr3do"), "ana_1");
  assert.equal(readSession(c.replace("ana_1", "admin"), "s3gr3do"), null);
  assert.equal(readSession(c, "outro"), null);
  assert.equal(readSession(signSession("ana_1", "s3gr3do", -1), "s3gr3do"), null);
  assert.equal(readSession(undefined, "s3gr3do"), null);
});
