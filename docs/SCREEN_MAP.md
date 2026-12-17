# Screen Map & Navigation Architecture — RasoiOS

```mermaid
flowchart LR
  Entry["/ (App Entry)"] --> Login["Universal Login\n(Phone + Password)"]
  Entry --> PublicQR["/menu/:slug\n(Public Customer QR Menu)"]

  Login -->|First Run Only| Claim["One-Time Admin Claim\n(+ Optional Demo Seed)"]
  Login -->|is_platform_admin| Admin["Platform Admin Console"]
  Login -->|>1 Memberships| Picker["Restaurant Workspace Selector"]
  Login -->|1 Membership| RoleRouter{"Role Router"}
  Picker --> RoleRouter

  RoleRouter -->|owner| Owner["Owner Dashboard\n- Home KPIs\n- Employees\n- Menu & 5 Templates\n- Tables\n- Sales & Drill-down\n- Direct Sales\n- QR & Settings"]
  RoleRouter -->|waiter| Waiter["Waiter Mobile Floor\n- Tables Grid\n- Ready Pickup Queue\n- Menu & Customization\n- Active Orders\n- Billing & Adjustments\n- Payment & Receipt"]
  RoleRouter -->|chef| Chef["Chef Kitchen Board\n- New & Preparing Tickets\n- Modification Alerts\n- 1-Tap Start / Ready"]
```

## Screen Inventory
1. **Universal Login Screen**: Normalized `+880` phone field, password field, language switcher (`বাংলা + EN`, `বাংলা`, `EN`), PWA install prompt, zero role selector, zero signup link.
2. **Workspace Selector**: Shown strictly when an authenticated user belongs to multiple active restaurants.
3. **Platform Admin Console**: Platform overview metrics, searchable/filterable restaurant directory, create/edit restaurant modal, monthly fee ledger, owner password reset modal.
4. **Owner Dashboard**: Responsive sidebar (desktop) / thumb-friendly navigation (mobile) across Home, Employees, Menu + Template Previewer, Tables, Sales Drill-down, Direct Sales, and QR Poster Generator.
5. **Waiter Floor Interface**: Instant table status cards, persistent Ready Order pickup banner, fast item search & customization sheet, audited bill builder, payment collector modal, and Table Empty confirmation screen.
6. **Chef Kitchen Ticket Board**: High-contrast dark/light ticket cards ordered FIFO with elapsed timers, bold item quantities, spice/note highlights, and 56px `রান্না শুরু` / `তৈরি হয়েছে` buttons.
7. **Public Customer Digital Menu (`/menu/:slug`)**: Zero-login responsive menu rendering live data in the restaurant's active template with language switcher and category jump bar.
