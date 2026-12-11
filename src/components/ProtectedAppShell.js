"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  BookOpen,
  Database,
  FileSpreadsheet,
  History,
  Menu,
  Package,
  PlusCircle,
  RefreshCw,
  Trash2,
  X
} from "lucide-react";
import LogoutButton from "@/components/LogoutButton";
import PrinterMenuButton from "@/components/printer/PrinterMenuButton";
import { UserRoleProvider } from "@/components/UserRoleContext";

const adminNavigation = [
  {
    groupTitle: "Product Management",
    links: [
      { name: "Inventory Grid Dashboard", href: "/", icon: Package },
      { name: "Product Catalog", href: "/products", icon: PlusCircle },
      { name: "Receive / Restock Stock", href: "/add-product", icon: PlusCircle },
      { name: "Location Stock & Transfers", href: "/stock-transfers", icon: RefreshCw },
      { name: "Bulk CSV System Data Feed", href: "/operations/bulk-import", icon: FileSpreadsheet }
    ]
  },
  {
    groupTitle: "Enterprise Data Control",
    links: [{ name: "Infrastructure Masters Desk", href: "/masters", icon: Database }]
  },
  {
    groupTitle: "Allocation Ledger Engine",
    links: [
      { name: "QR Sales Checkout", href: "/ledger", icon: BookOpen },
      { name: "Sales Bills", href: "/sales-bills", icon: FileSpreadsheet },
      { name: "Customer Returns", href: "/ledger/returns", icon: RefreshCw },
      { name: "Supplier Returns", href: "/ledger/supplier-returns", icon: Trash2 },
      { name: "Audited Transaction Logs", href: "/ledger/history", icon: History }
    ]
  }
];

const managerNavigation = [
  {
    groupTitle: "Shop Floor",
    links: [
      { name: "Available Inventory", href: "/", icon: Package },
      { name: "QR Sales Checkout", href: "/ledger", icon: BookOpen },
      { name: "Today's Billing", href: "/sales-bills", icon: FileSpreadsheet },
      { name: "Customer Returns", href: "/ledger/returns", icon: RefreshCw }
    ]
  }
];

function SidebarContent({ navigation, pathname, role, displayName, onNavigate, showClose, onClose, panelId }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2 border-b border-gray-100 p-5 sm:p-6">
        <div className="min-w-0">
          <div className="text-base font-black uppercase tracking-tight text-blue-600 sm:text-lg">Heenal Sports</div>
          <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-gray-400">
            {role === "admin" ? "Administrator" : "Sales Manager"}
          </div>
        </div>
        {showClose ? (
          <button
            type="button"
            className="app-icon-button rounded-lg p-2 text-gray-600 hover:bg-gray-100"
            aria-label="Close menu"
            onClick={onClose}
          >
            <X className="h-5 w-5" />
          </button>
        ) : null}
      </div>
      <nav id={panelId} className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4">
        {navigation.map(group => (
          <div key={group.groupTitle} className="space-y-1.5">
            <h3 className="px-3 text-[10px] font-bold uppercase tracking-widest text-gray-400">
              {group.groupTitle}
            </h3>
            <ul className="space-y-1">
              {group.links.map(link => {
                const Icon = link.icon;
                const active = pathname === link.href;
                return (
                  <li key={link.href}>
                    {link.isFuture ? (
                      <div className="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-gray-400">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0 text-gray-300" />
                          <span className="truncate">{link.name}</span>
                        </span>
                        <span className="shrink-0 rounded-md border border-gray-200/50 bg-gray-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-gray-400">Soon</span>
                      </div>
                    ) : (
                      <Link
                        href={link.href}
                        onClick={onNavigate}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                          active ? "bg-blue-50 text-blue-600" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? "text-blue-600" : "text-gray-400"}`} />
                        <span className="truncate">{link.name}</span>
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-gray-100 bg-gray-50/50 p-4">
        <div className="flex items-center gap-3">
          <div className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-500" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[10px] font-black uppercase tracking-wide text-gray-800">{displayName}</div>
            <div className="truncate text-[9px] font-semibold uppercase tracking-wider text-gray-500">{role}</div>
          </div>
          <LogoutButton />
        </div>
        <div className="mt-3 truncate font-mono text-[9px] font-semibold text-gray-500">
          Linked Node: Neon-Postgres-Cloud
        </div>
      </div>
    </>
  );
}

export default function ProtectedAppShell({ role, userEmail, children }) {
  const pathname = usePathname();
  const panelId = useId();
  const [navOpen, setNavOpen] = useState(false);
  const mainRef = useRef(null);
  const navigation = role === "admin" ? adminNavigation : managerNavigation;
  const displayName = userEmail ? userEmail.split("@")[0] : "User";

  useEffect(() => {
    const timer = setTimeout(() => setNavOpen(false), 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return undefined;
    const onKeyDown = event => {
      if (event.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [navOpen]);

  return (
    <UserRoleProvider role={role} userEmail={userEmail}>
      <div className="flex h-dvh w-full max-w-[100vw] overflow-hidden">
        <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-gray-200 bg-white lg:flex">
          <SidebarContent
            navigation={navigation}
            pathname={pathname}
            role={role}
            displayName={displayName}
            panelId={`${panelId}-desktop`}
          />
        </aside>

        {navOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-black/40"
              aria-hidden="true"
              onClick={() => setNavOpen(false)}
            />
            <aside className="relative z-50 flex h-full w-[min(18rem,calc(100vw-2.75rem))] max-w-full flex-col border-r border-gray-200 bg-white shadow-xl">
              <SidebarContent
                navigation={navigation}
                pathname={pathname}
                role={role}
                displayName={displayName}
                showClose
                onClose={() => setNavOpen(false)}
                onNavigate={() => setNavOpen(false)}
                panelId={`${panelId}-mobile`}
              />
            </aside>
          </div>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 hidden shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-4 py-2 lg:flex">
            <div className="min-w-0">
              <div className="truncate text-sm font-black uppercase tracking-tight text-blue-600">
                {navigation[0]?.links?.find((link) => link.href === pathname)?.name || "Heenal Sports"}
              </div>
              <div className="truncate text-[10px] font-bold uppercase tracking-wider text-gray-400">
                {role === "admin" ? "Administrator" : "Sales Manager"}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <PrinterMenuButton />
              <LogoutButton />
            </div>
          </header>
          <header className="sticky top-0 z-30 flex shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 py-2 lg:hidden">
            <button
              type="button"
              className="app-icon-button rounded-lg p-2 text-gray-800 hover:bg-gray-100"
              aria-label={navOpen ? "Close menu" : "Open menu"}
              aria-expanded={navOpen}
              aria-controls={`${panelId}-mobile`}
              onClick={() => setNavOpen(open => !open)}
            >
              {navOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="min-w-0">
              <div className="truncate text-sm font-black uppercase tracking-tight text-blue-600">Heenal Sports</div>
              <div className="truncate text-[10px] font-bold uppercase tracking-wider text-gray-400">
                {role === "admin" ? "Administrator" : "Sales Manager"}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <PrinterMenuButton />
              <div className="hidden sm:block">
                <LogoutButton />
              </div>
            </div>
          </header>
          <main
            ref={mainRef}
            className="mx-auto min-h-0 w-full min-w-0 max-w-7xl flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-3 sm:p-6 lg:p-8"
          >
            {children}
          </main>
        </div>
      </div>
    </UserRoleProvider>
  );
}
