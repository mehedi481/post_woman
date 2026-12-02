import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/session";
import { ensureDefaultWorkspace } from "@/server/workspaces/service";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const ws = await ensureDefaultWorkspace(user);
  redirect(`/w/${ws.id}`);
}
