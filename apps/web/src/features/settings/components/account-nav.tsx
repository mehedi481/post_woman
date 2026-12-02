"use client";

import { ShieldIcon, UserIcon } from "lucide-react";
import { SideNav } from "@/components/app-shell/side-nav";

export function AccountNav() {
  return (
    <SideNav
      title="Account"
      items={[
        { href: "/settings/profile", label: "Profile", icon: UserIcon },
        { href: "/settings/security", label: "Security", icon: ShieldIcon },
      ]}
    />
  );
}
