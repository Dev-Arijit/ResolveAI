# ResolveAI design system

Phase 3 uses a light theme with Inter Variable, Tailwind CSS and Lucide. The navy sidebar anchors the application. Blue identifies navigation, links and primary actions. Use neutral surfaces for data and save the existing layer illustration for authentication and the employee assistant entry.

## Tokens

Use the semantic Tailwind names from frontend/src/styles.css. Account forms and directory rules live in frontend/src/account.css and reference the same theme.

| Token   | Value   | Use                                             |
| ------- | ------- | ----------------------------------------------- |
| navy    | #142B49 | Navigation, page headings                       |
| accent  | #2563EB | Primary actions, active links                   |
| canvas  | #F8FAFC | Page background and table headings              |
| surface | #FFFFFF | Panels and dialogs                              |
| ink     | #0F172A | Main text                                       |
| muted   | #55657C | Secondary text, metadata, icons                 |
| line    | #DFE6EF | Panel borders and separators                    |
| teal    | #0D9488 | Positive indicators, paired with dark teal text |
| caution | #945400 | Incomplete configuration                        |
| danger  | #B42318 | Failures and disconnection                      |

- Use one 26px page heading (22px on phones), 16px section headings, 14px body copy, 13px controls and table text, and 12px metadata. Auth forms have a 28px heading.
- Work from a 4px scale. Use 8px between related elements, 12px for compact rows, 16–20px for panels and sections, and 24–48px page gutters on larger screens.
- Controls use 7px corners and panels use 12px. Keep the panel border and light shadow. Prefer 16–18px line icons with text or an accessible name.
- Inputs and primary buttons start at 38px high, increasing to 42px on phones. Directory rows use 12px vertical padding and grow for wrapped content. Keep table headers and cells on the same horizontal padding.

## Shell and responsive behavior

Workspace.jsx owns the sticky header, system status, guide, local sidebar preference and navigation. The desktop rail is 232px wide, 220px on smaller desktops, and 68px collapsed. Hover or focus a compact link for its label. A native modal drawer replaces it below 1024px. The sidebar scrolls independently. Main content has a 1360px maximum width.

Below 768px, columns stack, directory rows show identity above access and actions, and the assistant history follows the conversation. On narrow phones filters and actions wrap. The authentication form drops its side panel at 900px. The directory hides department at 1200px and below. Details still includes it.

## Role dashboards

- **Employee** uses the first name from the authenticated profile. AI Support opens a preview. Personal ticket totals and recent requests come from the authenticated ticket API. Expandable troubleshooting tips are static guidance.
- **Support Agent** groups active workload, unassigned tickets, assigned requests and recent resolutions.
- **Administrator** uses the authorized directory API for total accounts, active employees, all support agents and up to five newest accounts. Directory updates can be made through Create user and User management. Reopen the overview to reload counts. Ticket totals, agent workloads and recent ticket activity appear below the directory.

### Phase 3 browser captures

See [Phase 4 ticket screenshots](TICKET_MANAGEMENT.md) for the current ticket workflow.

These screenshots use isolated MongoDB test accounts. The application has no built-in sample accounts or fallback counts.

| Dashboard     | Desktop (1440px)                            | Mobile (390px)                            |
| ------------- | ------------------------------------------- | ----------------------------------------- |
| Employee      | [Desktop](screenshots/employee-desktop.png) | [Mobile](screenshots/employee-mobile.png) |
| Administrator | [Desktop](screenshots/admin-desktop.png)    | [Mobile](screenshots/admin-mobile.png)    |

## Adding a page

1. Set the route and its allowed roles in modules.js and main.jsx. Enforce access independently in Express for every protected endpoint.
2. Compose PageHeader, Panel and Shortcut from components/WorkspaceUI.jsx. Use one primary action. Use Form, Field and Avatar from components/Forms.jsx for accounts. Keep data loading in a hook or service.
3. For a directory, pair SearchBox with a Filters disclosure, visible active filters and a reset action. Preserve native labels, headings and table headers. Use Dialog for confirmation and make the impact explicit.
4. Use Loading for pending records, Failure with retry for service problems, and Empty for an unavailable or empty area. Distinguish real zero values from missing integrations. Mark future surfaces Preview and disable unavailable actions with nearby explanatory copy.
5. Show inline success messages with role=status and errors with role=alert. Active accounts use teal with a text label. Inactive roles and preview labels use neutral backgrounds. Never rely on color alone.
6. Test keyboard focus, Escape, long names and emails, narrow screens, large desktops and reduced motion. Check 320, 375, 390, 430, 768, 1024, 1440 and 1920px before shipping.
