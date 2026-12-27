"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";

/**
 * Stor tittel som på iOS. Når den er rullet bort, vises en liten tittel i en gjennomskinnelig topplinje.
 * `back` gir en tilbakelenke som alltid er synlig.
 */
export function PageHeader({
  title,
  subtitle,
  action,
  back,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = heading.current;
    if (!el) return;
    const observer = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting && e.boundingClientRect.top < 100), {
      rootMargin: "-44px 0px 0px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className={`sticky top-0 z-10 ${back ? "" : "h-0"}`}>
        <div
          className={`pt-safe transition-[background-color,box-shadow] duration-200 ${scrolled ? "glass shadow-[0_0.5px_0_rgb(0_0_0/0.18)]" : ""}`}
        >
          <div className="grid h-12 grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
            <div className="min-w-0">
              {back && (
                <Link href={back.href} className="inline-flex min-h-11 max-w-full items-center gap-0.5 pr-2 text-brand-700">
                  <Icon name="left" size={22} />
                  <span className="truncate">{back.label}</span>
                </Link>
              )}
            </div>
            <span
              aria-hidden
              className={`max-w-48 truncate font-semibold transition-opacity duration-200 ${scrolled ? "" : "opacity-0"}`}
            >
              {title}
            </span>
            <div inert={!scrolled} className={`justify-self-end transition-opacity duration-200 ${scrolled ? "" : "opacity-0"}`}>
              {action}
            </div>
          </div>
        </div>
      </div>
      <header className={`flex items-end justify-between gap-3 px-4 pb-1 ${back ? "" : "pt-[calc(env(safe-area-inset-top)+1.25rem)]"}`}>
        <div className="min-w-0">
          <h1 ref={heading} className="truncate text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">
            {title}
          </h1>
          {subtitle && <p className="truncate text-[0.9375rem] text-stone-500">{subtitle}</p>}
        </div>
        {action && <div className="shrink-0 pb-1">{action}</div>}
      </header>
    </>
  );
}

/** Forrige/neste i én kapsel, til bruk som `action`. */
export function PrevNext({
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  prevDisabled,
  nextDisabled,
}: {
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}) {
  const button = "flex h-11 w-12 items-center justify-center text-stone-800 active:bg-fill disabled:text-stone-300";
  return (
    <div className="flex overflow-hidden rounded-full bg-white">
      <button type="button" className={button} onClick={onPrev} disabled={prevDisabled} aria-label={prevLabel}>
        <Icon name="left" />
      </button>
      <button type="button" className={button} onClick={onNext} disabled={nextDisabled} aria-label={nextLabel}>
        <Icon name="right" />
      </button>
    </div>
  );
}
