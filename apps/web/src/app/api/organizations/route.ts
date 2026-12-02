import { NextResponse } from "next/server";
import { createOrganizationInputSchema } from "@post-woman/shared";
import { parseJson, route } from "@/server/http";
import { createOrganization, listOrganizations } from "@/server/organizations/service";
import { requireUser } from "@/server/session";

export const GET = route(async () => {
  const user = await requireUser();
  return NextResponse.json({ organizations: await listOrganizations(user.id) });
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const input = await parseJson(req, createOrganizationInputSchema);
  return NextResponse.json(
    { organization: await createOrganization(user.id, input) },
    { status: 201 },
  );
});
