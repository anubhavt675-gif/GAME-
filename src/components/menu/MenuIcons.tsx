interface IconProps {
  className?: string;
}

export function PlayIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7.5 4.8c0-.8.88-1.28 1.56-.85l10.8 6.85a1 1 0 0 1 0 1.7L9.06 19.35A1 1 0 0 1 7.5 18.5V4.8Z" />
    </svg>
  );
}

export function FolderIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 6.5A2 2 0 0 1 5.5 4.5h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11Z" />
    </svg>
  );
}

export function SettingsIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.35 2.5a1 1 0 0 0-.98.8l-.37 1.82a7.5 7.5 0 0 0-1.56.9l-1.74-.62a1 1 0 0 0-1.2.44l-1.65 2.86a1 1 0 0 0 .22 1.27l1.39 1.2a7.6 7.6 0 0 0 0 1.66l-1.39 1.2a1 1 0 0 0-.22 1.27l1.65 2.86a1 1 0 0 0 1.2.44l1.74-.62c.49.36 1.01.66 1.56.9l.37 1.82a1 1 0 0 0 .98.8h3.3a1 1 0 0 0 .98-.8l.37-1.82c.55-.24 1.07-.54 1.56-.9l1.74.62a1 1 0 0 0 1.2-.44l1.65-2.86a1 1 0 0 0-.22-1.27l-1.39-1.2a7.6 7.6 0 0 0 0-1.66l1.39-1.2a1 1 0 0 0 .22-1.27l-1.65-2.86a1 1 0 0 0-1.2-.44l-1.74.62a7.5 7.5 0 0 0-1.56-.9l-.37-1.82a1 1 0 0 0-.98-.8h-3.3ZM12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"
      />
    </svg>
  );
}

export function GamepadIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6.5 7.5h11a4 4 0 0 1 3.92 4.78l-.9 4.5A2.5 2.5 0 0 1 18.07 19a2.5 2.5 0 0 1-2.06-1.08L14.7 16H9.3l-1.31 1.92A2.5 2.5 0 0 1 5.93 19a2.5 2.5 0 0 1-2.45-2.22l-.9-4.5A4 4 0 0 1 6.5 7.5Z" />
      <path d="M7 11.75h3m-1.5-1.5v3" />
      <circle cx="15.5" cy="11" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="12.8" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function UsersIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="8" r="3.1" />
      <path d="M6.8 18.5c0-2.65 2.33-4.6 5.2-4.6s5.2 1.95 5.2 4.6v.5H6.8v-.5Z" />
      <circle cx="5.7" cy="9.7" r="2.2" opacity="0.78" />
      <path
        d="M2.2 18.5c0-1.9 1.48-3.35 3.5-3.6-.52.95-.78 2.02-.78 3.15v.95H2.2v-.5Z"
        opacity="0.78"
      />
      <circle cx="18.3" cy="9.7" r="2.2" opacity="0.78" />
      <path
        d="M21.8 18.5c0-1.9-1.48-3.35-3.5-3.6.52.95.78 2.02.78 3.15v.95h2.72v-.5Z"
        opacity="0.78"
      />
    </svg>
  );
}

export function FullscreenExpandIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </svg>
  );
}

export function FullscreenExitIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 4v5H4M15 4v5h5M15 20v-5h5M9 20v-5H4" />
    </svg>
  );
}

export function ChevronRightIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function DoubleChevronRightIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6.5 6.5 5.5 5.5-5.5 5.5M12.5 6.5l5.5 5.5-5.5 5.5" />
    </svg>
  );
}

export function MonitorIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="12.5" rx="1.8" />
      <path d="M8.5 20h7M12 16.5V20" />
    </svg>
  );
}

export function LayersIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m12 3 9 4.8-9 4.8-9-4.8L12 3Z" />
      <path d="m3 12 9 4.8 9-4.8" />
      <path d="m3 16.2 9 4.8 9-4.8" />
    </svg>
  );
}

export function CpuIcon({ className }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
      <rect x="9.5" y="9.5" width="5" height="5" />
      <path d="M9.5 3.5v3m5-3v3m-5 11v3m5-3v3M3.5 9.5h3m-3 5h3m11-5h3m-3 5h3" />
    </svg>
  );
}
