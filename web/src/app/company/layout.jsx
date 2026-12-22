"use client";

import { usePathname } from "next/navigation";
import PortalGuard from "@/components/PortalGuard";

function isPublicCompanyRoute(pathname = "") {
  return (
    pathname === "/company/view" ||
    pathname.startsWith("/company/view/") ||
    pathname.startsWith("/company/@")
  );
}

export default function Layout({ children }) {
  const pathname = usePathname() || "";

  if (isPublicCompanyRoute(pathname)) {
    return children;
  }

  return <PortalGuard role="company">{children}</PortalGuard>;
}
