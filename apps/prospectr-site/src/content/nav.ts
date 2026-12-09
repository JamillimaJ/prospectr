/*
 * Navigation model for the header and footer. Nothing here is typed by hand
 * twice: every link is derived from the content registries, so adding a service,
 * an industry or a page to its content file adds its navigation entry too.
 */

import { industries } from "./industries";
import { legalRoutes, pages, type FooterColumnId, type MenuId } from "./pages";
import { services } from "./services";

export interface NavItem {
  href: string;
  label: string;
  note?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  indexHref?: string;
  indexLabel?: string;
  items: NavItem[];
}

function menu(id: MenuId): NavItem[] {
  return pages.filter((p) => p.header === id).map((p) => ({ href: p.path, label: p.navLabel, note: p.state === "live" ? undefined : "Not available yet" }));
}

function column(id: FooterColumnId): NavItem[] {
  return pages.filter((p) => p.footer === id).map((p) => ({ href: p.path, label: p.navLabel }));
}

export const headerGroups: NavGroup[] = [
  {
    id: "services",
    label: "Services",
    indexHref: "/services",
    indexLabel: "All services",
    items: services.map((s) => ({ href: `/services/${s.slug}`, label: s.name, note: s.summary })),
  },
  {
    id: "industries",
    label: "Industries",
    indexHref: "/industries",
    indexLabel: "All industries",
    items: industries.map((i) => ({ href: `/industries/${i.slug}`, label: i.name })),
  },
  {
    id: "tools",
    label: "Tools",
    items: [
      { href: "/free-audit", label: "Free website check", note: "A score out of 100 in seconds" },
      { href: "/tools/roi-calculator", label: "ROI calculator", note: "What missed enquiries cost" },
      { href: "/solutions", label: "Solutions explained", note: "Diagrams of how the systems fit" },
      ...menu("tools"),
    ],
  },
  { id: "company", label: "Company", items: menu("company") },
  { id: "resources", label: "Resources", items: menu("resources") },
];

export const headerLinks: NavItem[] = [
  { href: "/pricing", label: "Pricing" },
  { href: "/contact", label: "Contact" },
];

export const footerColumns: { heading: string; links: NavItem[] }[] = [
  {
    heading: "Services",
    links: [...services.map((s) => ({ href: `/services/${s.slug}`, label: s.name })), { href: "/solutions", label: "Solutions explained" }],
  },
  {
    heading: "Industries",
    links: [...industries.map((i) => ({ href: `/industries/${i.slug}`, label: i.name })), { href: "/industries", label: "All industries" }],
  },
  {
    heading: "Tools",
    links: [
      { href: "/free-audit", label: "Free website check" },
      { href: "/tools/roi-calculator", label: "ROI calculator" },
      { href: "/pricing", label: "Pricing" },
      ...column("tools"),
      { href: "/contact", label: "Contact" },
    ],
  },
  { heading: "Company", links: column("company") },
  { heading: "Resources and support", links: column("resources") },
  { heading: "Legal and trust", links: legalRoutes.map((r) => ({ href: r.path, label: r.label })) },
];
