"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/meny", label: "Meny", icon: MenuIcon },
  { href: "/retter", label: "Retter", icon: BookIcon },
  { href: "/handleliste", label: "Handleliste", icon: ListIcon },
  { href: "/familie", label: "Familie", icon: FamilyIcon },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.625rem))] z-20 px-4">
      <ul className="glass pointer-events-auto mx-auto flex max-w-md rounded-full p-1 shadow-[0_0_0_0.5px_rgb(0_0_0/0.08),0_8px_28px_rgb(0_0_0/0.14)]">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold ${
                  active ? "bg-fill text-brand-700" : "text-stone-700"
                }`}
              >
                <Icon active={active} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type IconProps = { active: boolean };
const base = (active: boolean) => ({
  width: 26,
  height: 26,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: active ? 2.2 : 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
});

function MenuIcon({ active }: IconProps) {
  return (
    <svg {...base(active)}>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 9h18M8 2v4M16 2v4" />
    </svg>
  );
}
function BookIcon({ active }: IconProps) {
  return (
    <svg {...base(active)}>
      <path d="M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2z" />
      <path d="M5 20a2 2 0 0 0 2 1h12v-3" />
      <path d="M9 7h6M9 10.5h4" />
    </svg>
  );
}
function ListIcon({ active }: IconProps) {
  return (
    <svg {...base(active)}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" />
    </svg>
  );
}
function FamilyIcon({ active }: IconProps) {
  return (
    <svg {...base(active)}>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <circle cx="17" cy="9" r="2.3" />
      <path d="M16 14.2c2.8.1 5 2.4 5 5.3" />
    </svg>
  );
}
