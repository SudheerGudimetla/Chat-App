Design Tokens (CSS variables)

Location: `client/src/App.css` (:root)

Variables and usage

- --color-primary: #2563EB
  - Use: Primary CTA (Send button, active controls, links), username highlight.
  - Text on this color: #FFFFFF
  - Hover: --color-primary-hover (#1E40AF)
  - Active: --color-primary-active (#163377)

- --color-accent: #0EA5E9
  - Use: Accent icons, badges, online-status, subtle highlights.
  - Hover: --color-accent-hover (#0891B2)

- --color-bg: #FBFBFB
  - Use: App page background.

- --color-chat-surface: #FFFFFF
  - Use: chat panels, message list surfaces, input container backgrounds.

- --color-sidebar: #F0F4F8
  - Use: left sidebar background.

- --color-surface-2: #F8FAFC
  - Use: alternate surfaces (cards, dropdowns, hovered rows).

- --color-bubble-self: #DCF8C6
  - Use: own message bubble background.
  - Text color: #0F172A
  - Variant: --color-bubble-self-variant (#BEEAAE)

- --color-bubble-other: #F1F3F5
  - Use: other-user message bubble background.
  - Text color: #0F172A
  - Variant: --color-bubble-other-variant (#E6EAEE)

- --color-border: #E2E8F0
  - Use: borders, separators.

- --color-shadow: rgba(15, 23, 42, 0.06)
  - Use: subtle box shadows.

- --color-success: #16A34A
  - Use: online indicator, success toasts.

- --color-danger: #DC2626
  - Use: destructive actions (delete), error text.

- --color-text-main: #1F2937
  - Use: primary body text.

- --color-text-muted: #6B7280
  - Use: timestamps, muted text.

- --color-username: var(--color-primary)
  - Use: username highlight.

- --focus-ring: 0 0 0 3px rgba(37,99,235,0.15)
  - Use: keyboard focus outlines for buttons and inputs.

Accessibility notes

- Text on `--color-primary` uses white (#FFFFFF) for sufficient contrast.
- For small text (timestamps), prefer `--color-text-muted` but test contrast and darken slightly if necessary.
- Don't rely on color alone to convey state. Add icons or text labels for "edited" and "deleted" states.
- Provide focus styles via `--focus-ring` for keyboard navigability.

Dark mode

- Toggle by adding `data-theme="dark"` to the `<body>` element (the app includes a toggle button in the chat header).
- Dark-mode variables are defined in `App.css` under `body.dark` / `body[data-theme='dark']`.

Examples

- Primary button:
  background: var(--color-primary);
  color: #fff;
  box-shadow: 0 1px 4px var(--color-shadow);

- Message bubble (self):
  background: var(--color-bubble-self);
  color: var(--color-text-main);

- Sidebar:
  background: var(--color-sidebar);

Use this guide when styling new components to keep the app visually consistent.
