import { test } from "node:test";
import assert from "node:assert/strict";
import {
  verifiedMilqaAccess,
  milqaAcr,
} from "../.test-build/lib/auth/access.js";
const time = Math.floor(Date.now() / 1000);
const access = () => ({
  version: 1,
  client_id: "milqa",
  organizations: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "会社A",
      role: "viewer",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "会社B",
      role: "owner",
    },
  ],
  assurance: {
    acr: milqaAcr,
    amr: ["webauthn", "user_verification"],
    auth_time: time,
  },
});
test("milqa access validates company roles and MFA contract without inferring other company privileges", () => {
  assert.deepEqual(
    verifiedMilqaAccess(access(), "milqa", time).map((o) => o.role),
    ["viewer", "owner"],
  );
  for (const mutate of [
    (c) => (c.client_id = "signal"),
    (c) => (c.version = 2),
    (c) => (c.assurance.acr = "aal2"),
    (c) => (c.assurance.amr = ["webauthn"]),
    (c) => (c.assurance.auth_time = time - 1),
    (c) => (c.organizations = []),
    (c) => (c.organizations[0].role = "admin"),
    (c) => c.organizations.push(c.organizations[0]),
    (c) => (c.organizations[0].id = "Signal-owner"),
  ]) {
    const c = access();
    mutate(c);
    assert.throws(() => verifiedMilqaAccess(c, "milqa", time));
  }
  assert.throws(() => verifiedMilqaAccess(access(), "milqa", time - 700));
  assert.throws(() =>
    verifiedMilqaAccess(
      { organizations: access().organizations, platform_role: "owner" },
      "milqa",
      time,
    ),
  );
});

test("milqa MFA absolute lifetime accepts twenty minutes but rejects one hour", () => {
  const c=access(); c.assurance.auth_time=time-1200;
  assert.equal(verifiedMilqaAccess(c,"milqa",time-1200).length,2);
  c.assurance.auth_time=time-3601;
  assert.throws(()=>verifiedMilqaAccess(c,"milqa",time-3601));
});
