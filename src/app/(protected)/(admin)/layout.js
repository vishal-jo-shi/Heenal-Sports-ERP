import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getUserAuthorization } from "@/lib/supabase/require-admin";

export default async function AdminOnlyLayout({ children }) {
  await connection();
  const authorization = await getUserAuthorization();
  if (authorization.status !== "authorized") redirect("/login");
  if (authorization.role !== "admin") notFound();

  return children;
}
