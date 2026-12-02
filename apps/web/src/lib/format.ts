const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function formatRelative(iso: string, now = Date.now()): string {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
  return new Date(iso).toLocaleDateString("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const ACTION_LABELS: Record<string, string> = {
  "workspace.created": "created a workspace",
  "workspace.updated": "updated workspace settings",
  "workspace.deleted": "deleted a workspace",
  "workspace.member_set": "changed workspace access",
  "workspace.member_removed": "removed workspace access",
  "workspace.proxy_updated": "updated proxy settings",
  "workspace.backup_created": "downloaded a backup",
  "workspace.backup_restored": "restored a backup",
  "collection.created": "created a collection",
  "collection.updated": "updated a collection",
  "collection.deleted": "deleted a collection",
  "collection.duplicated": "duplicated a collection",
  "collection.imported": "imported collections",
  "collection.exported": "exported a collection",
  "folder.created": "created a folder",
  "folder.updated": "updated a folder",
  "folder.deleted": "deleted a folder",
  "folder.moved": "moved a folder",
  "request.created": "created a request",
  "request.updated": "saved a request",
  "request.deleted": "deleted a request",
  "request.moved": "moved a request",
  "environment.created": "created an environment",
  "environment.updated": "updated an environment",
  "environment.deleted": "deleted an environment",
  "organization.created": "created the organization",
  "organization.updated": "updated organization settings",
  "organization.deleted": "deleted the organization",
  "organization.ownership_transferred": "transferred ownership",
  "organization.member_role_changed": "changed a member's role",
  "organization.member_removed": "removed a member",
  "organization.member_left": "left the organization",
  "invitation.created": "invited someone",
  "invitation.revoked": "revoked an invitation",
  "invitation.accepted": "accepted an invitation",
  "invitation.rejected": "declined an invitation",
};

export function describeActivity(action: string): string {
  return ACTION_LABELS[action] ?? action;
}
