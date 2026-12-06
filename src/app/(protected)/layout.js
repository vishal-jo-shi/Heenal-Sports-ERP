import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getUserAuthorization } from "@/lib/supabase/require-admin";
import ProtectedAppShell from "@/components/ProtectedAppShell";
import ErrorBoundary from "@/components/ErrorBoundary";
import { PrinterProvider } from "@/lib/printer/PrinterContext";

export default async function ProtectedLayout({ children }) {
  await connection();
  const authorization = await getUserAuthorization();
  if (authorization.status !== "authorized") redirect("/login");

  return (
    <ErrorBoundary>
      <PrinterProvider>
        <ProtectedAppShell role={authorization.role} userEmail={authorization.email}>
          {children}
        </ProtectedAppShell>
      </PrinterProvider>
    </ErrorBoundary>
  );
}
