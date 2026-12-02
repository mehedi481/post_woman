import { AccountNav } from "@/features/settings/components/account-nav";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <>
      <AccountNav />
      <main className="min-w-0 flex-1 overflow-y-auto">{children}</main>
    </>
  );
}
