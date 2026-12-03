import React from "react";
import { clsx } from "clsx";

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={clsx("liquid-glass-card rounded-2xl p-5 transition-shadow", className)}>
      {children}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "success" | "ghost";
  size?: "sm" | "md";
}) {
  const variants = {
    primary: "liquid-glass-btn-primary",
    secondary: "liquid-glass-btn-secondary",
    outline: "liquid-glass-btn-outline",
    danger: "liquid-glass-btn-danger",
    success: "liquid-glass-btn-success",
    ghost: "liquid-glass-btn-ghost",
  };
  const sizes = {
    sm: "px-3.5 py-1.5 text-xs",
    md: "px-5 py-2.5 text-sm",
  };
  return (
    <button
      className={clsx(
        "liquid-glass-btn inline-flex items-center justify-center gap-2 rounded-full font-medium disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "primary" | "success" | "warning" | "danger" | "accent";
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "border border-[#9f958a]/35 bg-[#e0d9d3]/65 text-[#524639] dark:bg-[#9f958a]/15 dark:text-[#e0d9d3]",
    primary: "border border-[#524639]/30 bg-[#524639]/12 text-[#524639] dark:border-[#9f958a]/30 dark:bg-[#524639]/40 dark:text-[#e0d9d3]",
    accent: "border border-[#918574]/35 bg-[#918574]/18 text-[#524639] dark:bg-[#918574]/25 dark:text-[#e0d9d3]",
    success: "border border-[#3F6A4F]/30 bg-[#3F6A4F]/12 text-[#2F573E] dark:bg-[#3F6A4F]/25 dark:text-[#A9D5B8]",
    warning: "border border-[#B07A3A]/35 bg-[#B07A3A]/15 text-[#8A5B22] dark:bg-[#B07A3A]/25 dark:text-[#E9C38C]",
    danger: "border border-[#9E3B33]/35 bg-[#9E3B33]/14 text-[#8B2E27] dark:bg-[#9E3B33]/28 dark:text-[#F2ABA4]",
  };
  return (
    <span className={clsx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium backdrop-blur-sm", tones[tone])}>
      {children}
    </span>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={clsx(
        "liquid-glass-input w-full rounded-xl px-3.5 py-2 text-sm placeholder:text-[#9f958a] focus:outline-none",
        className
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={clsx(
        "liquid-glass-input w-full rounded-xl px-3.5 py-2 text-sm focus:outline-none",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-editorial text-3xl font-bold tracking-tight text-[#171614] dark:text-[#e0d9d3]">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-[#524639]/80 dark:text-[#9f958a]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  tone = "primary",
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  tone?: "primary" | "accent" | "success" | "warning" | "danger";
}) {
  const iconBg = {
    primary: "border border-[#524639]/25 bg-[#524639]/12 text-[#524639] dark:border-[#9f958a]/25 dark:bg-[#524639]/40 dark:text-[#e0d9d3]",
    accent: "border border-[#918574]/30 bg-[#918574]/18 text-[#524639] dark:text-[#e0d9d3]",
    success: "border border-[#3F6A4F]/25 bg-[#3F6A4F]/12 text-[#3F6A4F] dark:text-[#A9D5B8]",
    warning: "border border-[#B07A3A]/25 bg-[#B07A3A]/15 text-[#8A5B22] dark:text-[#E9C38C]",
    danger: "border border-[#9E3B33]/25 bg-[#9E3B33]/14 text-[#9E3B33] dark:text-[#F2ABA4]",
  };
  return (
    <Card className="flex items-start justify-between">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#524639]/75 dark:text-[#9f958a]">{label}</p>
        <p className="mt-2 text-2xl font-bold text-[#171614] dark:text-[#e0d9d3]">{value}</p>
        {subtext && <p className="mt-1 text-xs text-[#524639]/75 dark:text-[#9f958a]">{subtext}</p>}
      </div>
      <div className={clsx("rounded-xl p-2.5 backdrop-blur-md", iconBg[tone])}>{icon}</div>
    </Card>
  );
}

export function StatusBanner({ type, message }: { type: "error" | "success"; message: string }) {
  if (!message) return null;
  return (
    <div
      className={clsx(
        "mb-4 rounded-xl border px-4 py-3 text-sm font-medium backdrop-blur-md",
        type === "error"
          ? "border-[#9E3B33]/35 bg-[#9E3B33]/12 text-[#8B2E27] dark:bg-[#9E3B33]/25 dark:text-[#F2ABA4]"
          : "border-[#3F6A4F]/35 bg-[#3F6A4F]/12 text-[#2F573E] dark:bg-[#3F6A4F]/25 dark:text-[#A9D5B8]"
      )}
    >
      {message}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="liquid-glass-card flex flex-col items-center justify-center rounded-2xl border-dashed border-[#918574]/50 py-12 text-center">
      <p className="text-sm font-semibold text-[#171614] dark:text-[#e0d9d3]">{title}</p>
      <p className="mt-1 max-w-md text-xs text-[#524639]/80 dark:text-[#9f958a]">{description}</p>
    </div>
  );
}
