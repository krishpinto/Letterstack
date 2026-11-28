import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** The frame for the client-facing "Connect your Gmail" pages. */
export function ConnectGmailShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/20 p-6">
      <div className="flex w-full max-w-md flex-col gap-6">
        <Link href="/" className="flex items-center justify-center gap-2">
          <BrandLogo className="size-9" aria-hidden />
          <span className="font-semibold tracking-normal">LetterStack</span>
        </Link>

        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-balance">{title}</CardTitle>
            <CardDescription className="text-pretty">{description}</CardDescription>
          </CardHeader>
          {children && <CardContent className="flex flex-col gap-4">{children}</CardContent>}
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          <Link href="/privacy" className="underline underline-offset-2">
            Privacy policy
          </Link>
          {" · "}
          <Link href="/terms" className="underline underline-offset-2">
            Terms
          </Link>
        </p>
      </div>
    </main>
  );
}
