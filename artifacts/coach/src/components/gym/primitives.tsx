/**
 * Small building blocks for the gym page, in the coach app's own language: true black, square hairline
 * panels, Outfit type-* scale, champagne-gold (`primary`) as the one action colour. A gym's brand colour
 * is only ever an accent (monogram tile, a thin rule), never a button or a whole surface.
 */
import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { GymRole } from "@/lib/gym";

export function Panel({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn("border border-white/[0.08] bg-white/[0.015] p-5 sm:p-6", className)} {...rest}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 className="type-section text-foreground/90">{children}</h2>
      {action}
    </div>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary:
    "bg-primary text-primary-foreground border border-primary hover:brightness-110 disabled:bg-white/[0.06] disabled:border-white/10 disabled:text-foreground/40 disabled:opacity-100",
  secondary: "border border-white/15 text-foreground/90 hover:border-white/30 hover:bg-white/[0.03]",
  ghost: "border border-transparent text-foreground/70 hover:text-foreground",
  danger: "border border-destructive/50 text-destructive hover:bg-destructive/10",
};

export function Btn({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-sans font-medium transition-[background,border-color,color,filter] disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70",
        size === "sm" && "h-8 px-3 type-label",
        size === "md" && "h-10 px-4 type-label",
        size === "lg" && "h-12 px-6 text-[15px]",
        BTN[variant],
        className,
      )}
    />
  );
}

export function RoleBadge({ role }: { role: GymRole }) {
  return (
    <span
      className={cn(
        "inline-flex items-center h-5 px-2 type-meta font-medium border",
        role === "owner" ? "border-primary/50 text-primary" : "border-white/15 text-foreground/70",
      )}
    >
      {role === "owner" ? "Owner" : "Member"}
    </span>
  );
}

/** Pill-free segmented control (square, matches the app). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border border-white/15 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-7 px-3 type-meta font-medium transition-colors",
            value === o.value ? "bg-white/10 text-foreground" : "text-foreground/60 hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A button that asks first. `onConfirm` may return a promise; errors are left to the caller's UI. */
export function ConfirmAction({
  trigger,
  title,
  description,
  confirmLabel,
  destructive = true,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent className="bg-[#0a0a0a] border border-white/10 rounded-none max-w-[calc(100vw-2rem)] sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="type-section font-medium text-foreground">{title}</AlertDialogTitle>
          <AlertDialogDescription className="type-caption text-foreground/70">{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="rounded-none border-white/15 bg-transparent text-foreground/80 hover:bg-white/5 mt-0">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={cn(
              "rounded-none",
              destructive
                ? "bg-destructive text-destructive-foreground border border-destructive hover:brightness-110"
                : "bg-primary text-primary-foreground",
            )}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Copies `text` to the clipboard, shows a tick for a moment. */
export function CopyButton({ text, label, size = "sm", variant = "secondary" }: { text: string; label: string; size?: "sm" | "md"; variant?: BtnVariant }) {
  const [copied, setCopied] = useState(false);
  return (
    <Btn
      size={size}
      variant={variant}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
      aria-live="polite"
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? "Copied" : label}
    </Btn>
  );
}

export function ErrorLine({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="type-label text-destructive/90">
      {children}
    </div>
  );
}

export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("type-caption text-foreground/60", className)}>{children}</p>;
}

/** Initials in a square tile, for members without a picture. */
export function Initial({ name, className }: { name: string; className?: string }) {
  const ch = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className={cn("inline-flex items-center justify-center w-8 h-8 flex-none bg-white/[0.06] text-foreground/80 type-label font-medium", className)}
    >
      {ch}
    </span>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn("bg-white/[0.04] animate-pulse", className)} />;
}
