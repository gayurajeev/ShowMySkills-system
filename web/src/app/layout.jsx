import "../styles/globals.css";

export const metadata = {
  title: "ShowMySkills | Showcase Your Talent & Build Your Portfolio",
  description: "ShowMySkills empowers creators, coders, designers, and doers to showcase their skills, build portfolios, rank among the best, and get noticed by peers and professionals.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "ShowMySkills",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/logo.png" }
    ],
    apple: "/logo.png",
  },
};

export const viewport = {
  themeColor: "#4B9C93",
};

import { SidebarProvider } from "@/context/SidebarContext";
import { DialogProvider } from "@/context/DialogContext";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import PageMotion from "@/components/PageMotion";

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="ShowMySkills" />
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body className="antialiased text-[#000000] bg-[#F7F9F9] selection:bg-[#4B9C93]/20 selection:text-[#4B9C93]">
        <ServiceWorkerRegister />
        <DialogProvider>
          <SidebarProvider>
            <PageMotion>{children}</PageMotion>
          </SidebarProvider>
        </DialogProvider>
      </body>
    </html>
  );
}

