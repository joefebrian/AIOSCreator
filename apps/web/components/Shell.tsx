"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { BrandLogo } from "@/components/BrandLogo";
import { GpuHeader, GpuProvider } from "@/components/GpuStatus";
import { Inspector } from "@/components/Inspector";
import {
  Boxes,
  CalendarDays,
  ChartColumn,
  Circle,
  Clapperboard,
  Cpu,
  DollarSign,
  Factory,
  FolderOpen,
  Gauge,
  Handshake,
  House,
  Library,
  Lightbulb,
  Megaphone,
  Menu,
  MessageCircle,
  Package,
  PanelLeft,
  PanelLeftClose,
  PersonStanding,
  Rocket,
  ScanSearch,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Shirt,
  TrendingUp,
  UserRound,
  Users,
  Video,
  WandSparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";

const NAV_HIDDEN_KEY = "creatoros.navHidden";

function readNavHidden() {
  try {
    return window.localStorage.getItem(NAV_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

const GROUPS: { label: string; items: { href: string; label: string }[] }[] = [
  {
    label: "",
    items: [
      { href: "/", label: "Home" },
      { href: "/create/ugc", label: "UGC Factory" },
      { href: "/commerce/products", label: "Products" },
      { href: "/create/characters", label: "Characters" },
      { href: "/create/short-drama", label: "Short Drama" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/intelligence/research", label: "Research" },
      { href: "/intelligence/video-analysis", label: "Video Analysis" },
      { href: "/intelligence/trends", label: "Trends" },
      { href: "/intelligence/opportunities", label: "Opportunities" },
    ],
  },
  {
    label: "Commerce",
    items: [
      { href: "/commerce/programs", label: "Affiliate Programs" },
      { href: "/commerce/campaigns", label: "Campaigns" },
    ],
  },
  {
    label: "Create",
    items: [
      { href: "/create/video", label: "Video" },
      { href: "/create/ugc-generator/fashion", label: "Fashion Motion" },
      { href: "/create/studio", label: "AI Studio" },
      { href: "/create/motion", label: "MotionControl" },
      { href: "/create/motion-library", label: "Motion Library" },
      { href: "/create/assets", label: "Assets" },
    ],
  },
  {
    label: "Distribute",
    items: [
      { href: "/distribute/calendar", label: "Calendar" },
      { href: "/distribute/queue", label: "Publish" },
      { href: "/distribute/accounts", label: "Accounts" },
    ],
  },
  {
    label: "Grow",
    items: [
      { href: "/grow/engagement", label: "Engagement" },
      { href: "/grow/analytics", label: "Analytics" },
      { href: "/grow/revenue", label: "Revenue" },
      { href: "/grow/engine", label: "Growth Engine" },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/system/workflows", label: "Workflows" },
      { href: "/system/usage", label: "Usage" },
      { href: "/system/models", label: "Models" },
      { href: "/system/comfyui", label: "ComfyUI" },
      { href: "/system/rights", label: "Identity Rights" },
      { href: "/system/settings", label: "Settings" },
    ],
  },
];

const NAV_ICONS: Record<string, LucideIcon> = {
  "/": House,
  "/create/ugc": Factory,
  "/commerce/products": Package,
  "/create/characters": UserRound,
  "/create/short-drama": Clapperboard,
  "/intelligence/research": Search,
  "/intelligence/video-analysis": ScanSearch,
  "/intelligence/trends": TrendingUp,
  "/intelligence/opportunities": Lightbulb,
  "/commerce/programs": Handshake,
  "/commerce/campaigns": Megaphone,
  "/create/video": Video,
  "/create/ugc-generator/fashion": Shirt,
  "/create/studio": WandSparkles,
  "/create/motion": PersonStanding,
  "/create/motion-library": Library,
  "/create/assets": FolderOpen,
  "/distribute/calendar": CalendarDays,
  "/distribute/queue": Send,
  "/distribute/accounts": Users,
  "/grow/engagement": MessageCircle,
  "/grow/analytics": ChartColumn,
  "/grow/revenue": DollarSign,
  "/grow/engine": Rocket,
  "/system/workflows": Workflow,
  "/system/usage": Gauge,
  "/system/models": Boxes,
  "/system/comfyui": Cpu,
  "/system/rights": ShieldCheck,
  "/system/settings": Settings,
};

function isDesktopNav() {
  return window.matchMedia("(min-width: 768px)").matches;
}

function navActive(path: string, href: string) {
  if (href === "/") return path === "/";
  return path === href || path.startsWith(`${href}/`);
}

function NavLinks({
  path,
  onClick,
}: {
  path: string;
  onClick?: () => void;
}) {
  const router = useRouter();
  return (
    <>
      {GROUPS.map((group) => (
        <div key={group.label || "home"} className="mb-5 last:mb-0">
          {group.label ? (
            <p className="mb-1.5 px-2.5 text-[11px] font-medium text-white/50">
              {group.label}
            </p>
          ) : null}
          {group.items.map((item) => {
            const active = navActive(path, item.href);
            const Icon = NAV_ICONS[item.href] ?? Circle;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={(event) => {
                  onClick?.();
                  const samePage =
                    path === item.href &&
                    (item.href === "/commerce/campaigns" || item.href === "/commerce/products");
                  if (!samePage) return;
                  event.preventDefault();
                  window.dispatchEvent(new CustomEvent("creatoros:nav", { detail: item.href }));
                  router.push(item.href);
                }}
                className={cn(
                  "group mb-0.5 flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors duration-150 md:h-8",
                  active ? "bg-[#7C6CFF]/20 font-medium" : "[&:hover]:bg-white/[0.06]",
                )}
              >
                <Icon
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden
                  className={cn(
                    "shrink-0 transition-colors duration-150",
                    active ? "text-[#A99DFF]" : "text-white/50 [.group:hover_&]:text-white/80",
                  )}
                />
                <span
                  className={cn(
                    "truncate transition-colors duration-150",
                    active ? "text-white" : "text-white/75 [.group:hover_&]:text-white",
                  )}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const studio = path.startsWith("/create/studio");
  const factory = path.startsWith("/create/ugc");
  const productCatalog = path === "/commerce/products";
  const affiliatePrograms = path === "/commerce/programs";
  const campaigns = path === "/commerce/campaigns";
  const motionBoard = path === "/create/motion";
  const freestyle = path === "/create/video";
  const characterWorkspace = /^\/create\/characters\/(?!new$)[^/]+/.test(path);
  const [menu, setMenu] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  useEffect(() => {
    setNavHidden(readNavHidden());
  }, []);

  function toggleNav() {
    if (isDesktopNav()) {
      setNavHidden((v) => {
        const next = !v;
        window.localStorage.setItem(NAV_HIDDEN_KEY, next ? "1" : "0");
        return next;
      });
    } else setMenu((v) => !v);
  }

  return (
    <GpuProvider>
    <div className={cn("min-h-screen", studio ? "bg-[#0e1014] text-white" : "bg-[#F3F4F8] text-[#0B0F2B]")}>
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-white/10 bg-[#070B1A] px-4 md:px-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/80 transition duration-200 hover:bg-white/[0.14] hover:text-white"
            aria-expanded={menu || !navHidden}
            aria-controls="app-nav"
            aria-label={navHidden ? "Show sidebar" : "Hide sidebar"}
            title={navHidden ? "Show sidebar" : "Hide sidebar"}
            onClick={toggleNav}
          >
            <span className="md:hidden">
              <Menu size={18} strokeWidth={1.75} />
            </span>
            <span className="hidden md:inline">
              {navHidden ? <PanelLeft size={18} strokeWidth={1.75} /> : <PanelLeftClose size={18} strokeWidth={1.75} />}
            </span>
          </button>
          <Link href="/" className="flex items-center" aria-label="AIOS Creator home">
            <BrandLogo />
          </Link>
        </div>
        <GpuHeader />
      </header>
      {menu ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setMenu(false)} />
          <div className="relative h-full w-[min(82vw,18.5rem)] overflow-y-auto bg-[#070B1A] px-3 pt-4 pb-16 shadow-xl [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.16)_transparent]">
            <NavLinks path={path} onClick={() => setMenu(false)} />
          </div>
        </div>
      ) : null}
      <div className="flex min-h-0" style={{ height: "calc(100vh - 4rem)" }}>
        <nav
          id="app-nav"
          className={cn(
            "hidden w-[232px] shrink-0 overflow-y-auto border-r border-white/10 bg-[#070B1A] px-3 pt-4 pb-16 md:block [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.16)_transparent]",
            navHidden && "md:hidden",
          )}
        >
          <NavLinks path={path} />
        </nav>
        <main className={cn("min-h-0 min-w-0 flex-1", studio ? "h-full overflow-hidden bg-[#0e1014]" : "overflow-y-auto bg-[#F3F4F8]")}>
          {children}
        </main>
        {path === "/" || path === "/system/usage" || path === "/system/settings" || path === "/create/short-drama" || path === "/intelligence/video-analysis" || studio || characterWorkspace || factory || productCatalog || affiliatePrograms || campaigns || motionBoard || freestyle ? null : (
          <div className="hidden h-full shrink-0 xl:block">
            <Inspector />
          </div>
        )}
      </div>
    </div>
    </GpuProvider>
  );
}
