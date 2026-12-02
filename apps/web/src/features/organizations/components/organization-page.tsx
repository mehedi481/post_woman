"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyIcon, MailIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { orgRoleCan, type OrganizationDetail, type OrgRoleName } from "@post-woman/shared";
import { ConfirmDialog, type ConfirmOptions } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { describeActivity, formatRelative } from "@/lib/format";
import { orgApi } from "../api";

const ROLE_LABEL: Record<OrgRoleName, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  EDITOR: "Editor",
  VIEWER: "Viewer",
};
const RANK: Record<OrgRoleName, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

function err(e: unknown) {
  toast.error(e instanceof Error ? e.message : "Something went wrong");
}

function MembersTab({
  org,
  currentUserId,
  refresh,
}: {
  org: OrganizationDetail;
  currentUserId: string;
  refresh: () => void;
}) {
  const canManage = orgRoleCan(org.role, "org:manage_members");
  const qc = useQueryClient();
  const invitations = useQuery({
    queryKey: ["invitations", org.id],
    queryFn: () => orgApi.invitations(org.id),
    enabled: canManage,
  });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"ADMIN" | "EDITOR" | "VIEWER">("EDITOR");
  const [grants, setGrants] = useState<string[]>([]);
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const grantable = (r: OrgRoleName) => org.role === "OWNER" || RANK[r] < RANK[org.role];
  const manageable = (target: OrgRoleName) =>
    canManage && target !== "OWNER" && (org.role === "OWNER" || RANK[target] < RANK[org.role]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await orgApi.invite(org.id, {
        email,
        role,
        workspaceIds: role === "ADMIN" ? [] : grants,
      });
      setEmail("");
      setLastLink(r.link);
      toast.success(
        r.delivery === "sent"
          ? `Invitation emailed to ${r.invitation.email}`
          : "Invitation created. Email delivery is not configured — share the link below.",
      );
      await qc.invalidateQueries({ queryKey: ["invitations", org.id] });
    } catch (e2) {
      err(e2);
    }
  }

  return (
    <div className="grid gap-8">
      {canManage && (
        <section className="grid max-w-2xl gap-3">
          <h2 className="text-sm font-medium">Invite people</h2>
          <form className="grid gap-3 rounded-md border p-3" onSubmit={invite}>
            <div className="grid grid-cols-[1fr_140px_auto] items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor="invite-email">Email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.com"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="invite-role">Role</Label>
                <select
                  id="invite-role"
                  className="h-8 rounded-md border bg-background px-2 text-sm"
                  value={role}
                  onChange={(e) => setRole(e.target.value as typeof role)}
                >
                  {(["ADMIN", "EDITOR", "VIEWER"] as const).filter(grantable).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit">
                <MailIcon /> Invite
              </Button>
            </div>
            {role !== "ADMIN" && org.workspaces.length > 0 && (
              <fieldset className="grid gap-1 text-xs">
                <legend className="mb-1 text-muted-foreground">
                  Give access to workspaces (workspaces are invitation-only)
                </legend>
                {org.workspaces.map((w) => (
                  <label key={w.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={grants.includes(w.id)}
                      onChange={(e) =>
                        setGrants((g) =>
                          e.target.checked ? [...g, w.id] : g.filter((x) => x !== w.id),
                        )
                      }
                    />{" "}
                    {w.name}
                  </label>
                ))}
              </fieldset>
            )}
            {lastLink && (
              <div className="flex items-center gap-2 rounded-md bg-muted p-2 text-xs">
                <code className="min-w-0 flex-1 truncate font-mono" data-testid="invitation-link">
                  {lastLink}
                </code>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(lastLink);
                    toast.success("Link copied");
                  }}
                >
                  <CopyIcon /> Copy
                </Button>
              </div>
            )}
          </form>
          {invitations.data && invitations.data.length > 0 && (
            <ul className="divide-y rounded-md border text-sm" aria-label="Pending invitations">
              {invitations.data.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate">{i.email}</span>
                  <Badge variant="outline">{ROLE_LABEL[i.role]}</Badge>
                  <span className="text-xs text-muted-foreground">
                    expires {formatRelative(i.expiresAt)}
                  </span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await orgApi.revoke(i.id);
                        await qc.invalidateQueries({ queryKey: ["invitations", org.id] });
                      } catch (e) {
                        err(e);
                      }
                    }}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className="grid max-w-3xl gap-3">
        <h2 className="text-sm font-medium">Members ({org.members.length})</h2>
        <ul className="divide-y rounded-md border text-sm" aria-label="Organization members">
          {org.members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 px-3 py-2">
              <div className="grid min-w-0 flex-1">
                <span className="truncate font-medium">
                  {m.name}
                  {m.userId === currentUserId && (
                    <span className="text-muted-foreground"> (you)</span>
                  )}
                </span>
                <span className="truncate text-xs text-muted-foreground">{m.email}</span>
              </div>
              {manageable(m.role) ? (
                <select
                  aria-label={`Role of ${m.name}`}
                  className="h-7 rounded-md border bg-background px-2 text-xs"
                  value={m.role}
                  onChange={async (e) => {
                    try {
                      await orgApi.setRole(org.id, m.userId, e.target.value);
                      refresh();
                    } catch (e2) {
                      err(e2);
                    }
                  }}
                >
                  {(["ADMIN", "EDITOR", "VIEWER"] as const)
                    .filter((r) => grantable(r) || r === m.role)
                    .map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                </select>
              ) : (
                <Badge variant={m.role === "OWNER" ? "secondary" : "outline"}>
                  {ROLE_LABEL[m.role]}
                </Badge>
              )}
              {manageable(m.role) && m.userId !== currentUserId && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Remove ${m.name}`}
                  onClick={() =>
                    setConfirm({
                      title: `Remove ${m.name}?`,
                      description: "They lose access to every workspace in this organization.",
                      confirmLabel: "Remove",
                      destructive: true,
                      onConfirm: async () => {
                        await orgApi.removeMember(org.id, m.userId);
                        refresh();
                      },
                    })
                  }
                >
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <ConfirmDialog options={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function WorkspacesTab({ org, refresh }: { org: OrganizationDetail; refresh: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  return (
    <div className="grid max-w-2xl gap-4">
      {orgRoleCan(org.role, "org:create_workspace") && (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const ws = await orgApi.createWorkspace(org.id, name);
              setName("");
              refresh();
              router.push(`/w/${ws.id}`);
              router.refresh();
            } catch (e2) {
              err(e2);
            }
          }}
        >
          <Input
            aria-label="New workspace name"
            placeholder="New workspace name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
          />
          <Button type="submit">
            <PlusIcon /> Create
          </Button>
        </form>
      )}
      <ul className="divide-y rounded-md border text-sm" aria-label="Organization workspaces">
        {org.workspaces.map((w) => (
          <li key={w.id}>
            <Link href={`/w/${w.id}`} className="block px-3 py-2 hover:bg-accent">
              {w.name}
              {w.description && (
                <span className="block text-xs text-muted-foreground">{w.description}</span>
              )}
            </Link>
          </li>
        ))}
        {org.workspaces.length === 0 && (
          <li className="px-3 py-2 text-xs text-muted-foreground">
            You don&apos;t have access to any workspace yet. Ask an admin to add you.
          </li>
        )}
      </ul>
    </div>
  );
}

function ActivityTab({ org }: { org: OrganizationDetail }) {
  const { data } = useQuery({
    queryKey: ["org-activity", org.id],
    queryFn: () => orgApi.activity(org.id),
  });
  if (!data) return <Skeleton className="h-32" />;
  return (
    <ol className="max-w-3xl divide-y rounded-md border text-sm" aria-label="Organization activity">
      {data.map((a) => (
        <li key={a.id} className="flex items-baseline justify-between gap-4 px-3 py-2">
          <span className="min-w-0 truncate">
            <span className="font-medium">{a.actorName ?? "System"}</span>{" "}
            <span className="text-muted-foreground">
              {describeActivity(a.action)}
              {a.workspaceName ? ` in ${a.workspaceName}` : ""}
            </span>
          </span>
          <time className="shrink-0 text-xs text-muted-foreground" dateTime={a.createdAt}>
            {formatRelative(a.createdAt)}
          </time>
        </li>
      ))}
      {data.length === 0 && (
        <li className="px-3 py-2 text-xs text-muted-foreground">No activity yet.</li>
      )}
    </ol>
  );
}

function SettingsTab({
  org,
  currentUserId,
  refresh,
}: {
  org: OrganizationDetail;
  currentUserId: string;
  refresh: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(org.name);
  const [logoUrl, setLogoUrl] = useState(org.logoUrl ?? "");
  const [transferTo, setTransferTo] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const canEdit = orgRoleCan(org.role, "org:update");
  const isOwner = org.role === "OWNER";
  return (
    <div className="grid max-w-xl gap-8">
      <form
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await orgApi.update(org.id, { name, logoUrl: logoUrl || null });
            toast.success("Organization saved");
            refresh();
            router.refresh();
          } catch (e2) {
            err(e2);
          }
        }}
      >
        <div className="grid gap-1">
          <Label htmlFor="org-name">Name</Label>
          <Input
            id="org-name"
            value={name}
            readOnly={!canEdit}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="org-logo">Logo URL (https)</Label>
          <Input
            id="org-logo"
            value={logoUrl}
            readOnly={!canEdit}
            onChange={(e) => setLogoUrl(e.target.value)}
            placeholder="https://…/logo.png"
          />
        </div>
        {canEdit && (
          <div>
            <Button type="submit">Save</Button>
          </div>
        )}
      </form>
      {isOwner && (
        <section className="grid gap-3 rounded-md border p-4">
          <h2 className="text-sm font-medium">Transfer ownership</h2>
          <p className="text-xs text-muted-foreground">
            The new owner gets full control. You become an admin.
          </p>
          <select
            aria-label="New owner"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={transferTo}
            onChange={(e) => setTransferTo(e.target.value)}
          >
            <option value="">Choose a member…</option>
            {org.members
              .filter((m) => m.userId !== currentUserId)
              .map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} ({m.email})
                </option>
              ))}
          </select>
          <Input
            aria-label="Confirm organization name for transfer"
            placeholder={`Type “${org.name}” to confirm`}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <div>
            <Button
              variant="outline"
              disabled={!transferTo || confirmText !== org.name}
              onClick={async () => {
                try {
                  await orgApi.transfer(org.id, transferTo, confirmText);
                  toast.success("Ownership transferred");
                  setConfirmText("");
                  refresh();
                } catch (e2) {
                  err(e2);
                }
              }}
            >
              Transfer ownership
            </Button>
          </div>
        </section>
      )}
      <section className="grid gap-3 rounded-md border border-destructive/40 p-4">
        {isOwner ? (
          <>
            <h2 className="text-sm font-medium">Delete organization</h2>
            <p className="text-xs text-muted-foreground">
              All workspaces, collections and environments in it become inaccessible to everyone.
            </p>
            <div>
              <Button
                variant="destructive"
                onClick={() =>
                  setConfirm({
                    title: `Delete “${org.name}”?`,
                    description: `Members lose access to all of its workspaces, collections and environments. This cannot be undone from the app.`,
                    confirmLabel: "Delete organization",
                    destructive: true,
                    onConfirm: async () => {
                      await orgApi.remove(org.id, org.name);
                      router.replace("/");
                      router.refresh();
                    },
                  })
                }
              >
                Delete organization
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-sm font-medium">Leave organization</h2>
            <div>
              <Button
                variant="destructive"
                onClick={() =>
                  setConfirm({
                    title: `Leave “${org.name}”?`,
                    description:
                      "You will lose access to its workspaces until you are invited again.",
                    confirmLabel: "Leave",
                    destructive: true,
                    onConfirm: async () => {
                      await orgApi.removeMember(org.id, currentUserId);
                      router.replace("/");
                      router.refresh();
                    },
                  })
                }
              >
                Leave organization
              </Button>
            </div>
          </>
        )}
      </section>
      <ConfirmDialog options={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

export function OrganizationPage({
  orgId,
  currentUserId,
}: {
  orgId: string;
  currentUserId: string;
}) {
  const {
    data: org,
    refetch,
    isLoading,
  } = useQuery({ queryKey: ["org", orgId], queryFn: () => orgApi.get(orgId) });
  const refresh = () => void refetch();
  if (isLoading || !org)
    return (
      <div className="p-6">
        <Skeleton className="h-40" />
      </div>
    );
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        title={org.name}
        meta={<Badge variant="secondary">{ROLE_LABEL[org.role]}</Badge>}
        description={`${org.memberCount} member${org.memberCount === 1 ? "" : "s"}`}
      />
      <Tabs defaultValue="members" className="p-6">
        <TabsList variant="line">
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="workspaces">Workspaces</TabsTrigger>
          {orgRoleCan(org.role, "org:view_activity") && (
            <TabsTrigger value="activity">Activity</TabsTrigger>
          )}
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="pt-4">
          <MembersTab org={org} currentUserId={currentUserId} refresh={refresh} />
        </TabsContent>
        <TabsContent value="workspaces" className="pt-4">
          <WorkspacesTab org={org} refresh={refresh} />
        </TabsContent>
        <TabsContent value="activity" className="pt-4">
          <ActivityTab org={org} />
        </TabsContent>
        <TabsContent value="settings" className="pt-4">
          <SettingsTab
            key={`${org.name}:${org.logoUrl}`}
            org={org}
            currentUserId={currentUserId}
            refresh={refresh}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
