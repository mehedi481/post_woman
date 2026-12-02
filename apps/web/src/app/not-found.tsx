import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-lg font-semibold">Not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This page doesn’t exist or you don’t have access to it.
      </p>
      <Button asChild variant="outline" size="sm">
        <Link href="/">Go to your workspace</Link>
      </Button>
    </div>
  );
}
