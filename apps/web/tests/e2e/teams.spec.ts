import { expect, test } from "@playwright/test";
import { register, uniqueEmail } from "./support/auth";
import { markEmailVerified } from "./support/db";

test("organization invite, accept, shared workspace and roles", async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const memberCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const member = await memberCtx.newPage();
  const suffix = Date.now().toString(36);
  const orgName = `Team ${suffix}`;

  await register(owner, "Org Owner");
  await owner.getByRole("button", { name: "Switch workspace" }).click();
  await owner.getByRole("menuitem", { name: "New organization" }).click();
  await owner.getByLabel("Name").fill(orgName);
  await owner.getByRole("button", { name: "Create organization" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: orgName })).toBeVisible();

  // Invite (email delivery not configured ⇒ link shown to the inviter).
  const memberEmail = uniqueEmail("member");
  await owner.getByLabel("Email").fill(memberEmail);
  await owner.getByLabel("Role").selectOption("EDITOR");
  await owner.getByLabel("General").check();
  await owner.getByRole("button", { name: "Invite" }).click();
  const link = await owner.getByTestId("invitation-link").textContent();
  expect(link).toContain("/invitations/");
  await expect(owner.getByRole("list", { name: "Pending invitations" })).toContainText(memberEmail);

  // Invitee registers with the invited email, verifies, accepts.
  await register(member, "New Member", memberEmail, "member-password-1");
  markEmailVerified(memberEmail);
  await member.goto(new URL(link!).pathname);
  await expect(member.getByRole("heading", { name: `Join ${orgName}` })).toBeVisible();
  await member.getByRole("button", { name: "Accept invitation" }).click();
  await member.waitForURL(/\/w\/[a-z0-9]+$/);
  await expect(member.getByRole("button", { name: "Switch workspace" })).toContainText("General");
  const sharedUrl = member.url();

  // Owner creates a collection in the shared workspace; member sees it.
  await owner.goto(sharedUrl);
  await owner.getByRole("button", { name: "New collection" }).click();
  await owner.getByLabel("Collection name").fill(`Shared API ${suffix}`);
  await owner.getByRole("button", { name: "Create" }).click();
  await expect(
    owner.getByRole("button", { name: `Collapse collection Shared API ${suffix}` }),
  ).toBeVisible();
  await member.reload();
  await expect(
    member.getByRole("button", { name: `Collapse collection Shared API ${suffix}` }),
  ).toBeVisible();
  await expect(member.getByRole("button", { name: "New collection" })).toBeVisible(); // editor can create

  // Downgrade to viewer: write actions disappear (and the API refuses them).
  const orgUrl = owner.url().replace(/\/w\/.*/, "");
  void orgUrl;
  await owner.goto("/");
  await owner.getByRole("button", { name: "Switch workspace" }).click();
  await owner.getByRole("button", { name: `Manage ${orgName}` }).click();
  await owner.getByLabel("Role of New Member").selectOption("VIEWER");
  await expect(owner.getByLabel("Role of New Member")).toHaveValue("VIEWER");
  await member.reload();
  await expect(
    member.getByRole("button", { name: `Collapse collection Shared API ${suffix}` }),
  ).toBeVisible();
  await expect(member.getByRole("button", { name: "New collection" })).toHaveCount(0);
  const wsId = sharedUrl.split("/w/")[1];
  const denied = await member.request.post(`/api/workspaces/${wsId}/collections`, {
    headers: { origin: new URL(sharedUrl).origin },
    data: { name: "nope" },
  });
  expect(denied.status()).toBe(403);

  // The member cannot open the invitation again or another org.
  await member.goto(new URL(link!).pathname);
  await expect(member.getByText("This invitation is accepted.")).toBeVisible();
  await ownerCtx.close();
  await memberCtx.close();
});
