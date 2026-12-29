import { Link, NavLink, useLocation } from "react-router-dom";
import { ChevronDown, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { accountGroup, homeItem, navigationGroups } from "./navigation";

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className={cn("brand-mark", small && "h-7 w-7")} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span className="brand-word text-[21px] font-semibold tracking-tight" translate="no">
        deepflow
      </span>
    </span>
  );
}

export default function Sidebar({ preview }: { preview: boolean }) {
  const { pathname } = useLocation();
  const home = preview ? "/preview" : homeItem.path;
  const renderLinks = (items: typeof accountGroup.items) =>
    items.map(({ path, label, icon: Icon }) => (
      <NavLink
        key={path}
        to={path === homeItem.path ? home : path}
        end
        title={label}
        className={({ isActive }) => cn("sidebar-link", isActive && "sidebar-link-active")}
      >
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="sidebar-link-label">{label}</span>
      </NavLink>
    ));

  return (
    <aside className="deepflow-sidebar flex flex-col">
      <Link to={home} className="sidebar-brand px-5" aria-label="DeepFlow, accueil">
        <Brand />
      </Link>
      <nav aria-label="Navigation principale" className="min-h-0 flex-1 overflow-y-auto px-3 pb-5">
        {navigationGroups.map(({ label, items }) => (
          <div key={label} className="workspace-nav-group">
            <p className="nav-caption">{label}</p>
            {renderLinks(items)}
          </div>
        ))}
        <details className="workspace-account" open={accountGroup.items.some(({ path }) => path === pathname) || undefined}>
          <summary className="sidebar-link" title={accountGroup.label}>
            <Settings2 size={18} aria-hidden="true" />
            <span className="sidebar-link-label">{accountGroup.label}</span>
            <ChevronDown className="workspace-account-chevron ml-auto" size={14} aria-hidden="true" />
          </summary>
          {renderLinks(accountGroup.items)}
        </details>
      </nav>
    </aside>
  );
}
