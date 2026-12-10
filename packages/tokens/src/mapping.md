# OpenMers design tokens

Reference for every token in `packages/tokens/src/tokens.json`. Tailwind utilities use
`bg-<name>`, `text-<name>`, `border-<name>` (for example `bg-background`, `bg-tag-blue-bg`).

## Colors (98)

Light values below predate the admin reskin; `tokens.json` is the source of truth.

| Token                        | Role                               | Light                       | Dark                        |
| ---------------------------- | ---------------------------------- | --------------------------- | --------------------------- |
| `alpha-250`                  | subtle neutral overlay             | `rgba(15, 23, 42, 0.1)`     | `rgba(248, 250, 252, 0.1)`  |
| `alpha-400`                  | stronger neutral overlay           | `rgba(15, 23, 42, 0.24)`    | `rgba(248, 250, 252, 0.24)` |
| `card`                       | card surface                       | `rgba(255, 255, 255, 1)`    | `rgba(17, 24, 39, 1)`       |
| `accent`                     | accent surface                     | `rgba(241, 245, 249, 1)`    | `rgba(30, 41, 59, 1)`       |
| `bg-base-pressed`            | pressed base surface               | `rgba(226, 232, 240, 1)`    | `rgba(51, 65, 85, 1)`       |
| `popover`                    | popover surface                    | `rgba(248, 250, 252, 1)`    | `rgba(30, 41, 59, 1)`       |
| `bg-component-hover`         | component hover surface            | `rgba(241, 245, 249, 1)`    | `rgba(248, 250, 252, 0.1)`  |
| `bg-component-pressed`       | component pressed surface          | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.16)` |
| `muted`                      | muted surface                      | `rgba(241, 245, 249, 1)`    | `rgba(30, 41, 59, 1)`       |
| `bg-field`                   | field surface                      | `rgba(248, 250, 252, 1)`    | `rgba(248, 250, 252, 0.04)` |
| `bg-field-component`         | field control surface              | `rgba(255, 255, 255, 1)`    | `rgba(17, 24, 39, 1)`       |
| `bg-field-component-hover`   | field control hover surface        | `rgba(248, 250, 252, 1)`    | `rgba(30, 41, 59, 1)`       |
| `bg-field-hover`             | field hover surface                | `rgba(241, 245, 249, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `bg-highlight`               | highlighted surface                | `rgba(238, 242, 255, 1)`    | `rgba(30, 27, 75, 1)`       |
| `bg-highlight-hover`         | highlighted surface hover          | `rgba(224, 231, 255, 1)`    | `rgba(49, 46, 129, 1)`      |
| `bg-interactive`             | interactive action surface         | `rgba(79, 70, 229, 1)`      | `rgba(129, 140, 248, 1)`    |
| `bg-overlay`                 | modal overlay                      | `rgba(15, 23, 42, 0.4)`     | `rgba(2, 6, 23, 0.72)`      |
| `background`                 | application background             | `rgba(248, 250, 252, 1)`    | `rgba(2, 6, 23, 1)`         |
| `bg-subtle-hover`            | subtle hover surface               | `rgba(241, 245, 249, 1)`    | `rgba(17, 24, 39, 1)`       |
| `bg-subtle-pressed`          | subtle pressed surface             | `rgba(226, 232, 240, 1)`    | `rgba(30, 41, 59, 1)`       |
| `bg-switch-off`              | switch off track                   | `rgba(226, 232, 240, 1)`    | `rgba(51, 65, 85, 1)`       |
| `bg-switch-off-hover`        | switch off track hover             | `rgba(203, 213, 225, 1)`    | `rgba(71, 85, 105, 1)`      |
| `border`                     | default border                     | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `border-danger`              | danger border                      | `rgba(178, 32, 58, 1)`      | `rgba(178, 32, 58, 1)`      |
| `border-error`               | error border                       | `rgba(214, 48, 74, 1)`      | `rgba(240, 113, 133, 1)`    |
| `ring`                       | focus ring                         | `rgba(79, 70, 229, 1)`      | `rgba(129, 140, 248, 1)`    |
| `border-menu-bot`            | menu bottom border                 | `rgba(255, 255, 255, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `border-menu-top`            | menu top border                    | `rgba(226, 232, 240, 1)`    | `rgba(17, 24, 39, 1)`       |
| `input`                      | input border                       | `rgba(203, 213, 225, 1)`    | `rgba(248, 250, 252, 0.16)` |
| `border-transparent`         | transparent border                 | `rgba(255, 255, 255, 0)`    | `rgba(248, 250, 252, 0)`    |
| `destructive`                | destructive action surface         | `rgba(214, 48, 74, 1)`      | `rgba(145, 24, 46, 1)`      |
| `button-danger-hover`        | danger button hover                | `rgba(178, 32, 58, 1)`      | `rgba(178, 32, 58, 1)`      |
| `button-danger-pressed`      | danger button pressed              | `rgba(145, 24, 46, 1)`      | `rgba(214, 48, 74, 1)`      |
| `primary`                    | primary action surface             | `rgba(30, 41, 59, 1)`       | `rgba(71, 85, 105, 1)`      |
| `button-inverted-hover`      | inverted button hover              | `rgba(51, 65, 85, 1)`       | `rgba(100, 116, 139, 1)`    |
| `button-inverted-pressed`    | inverted button pressed            | `rgba(71, 85, 105, 1)`      | `rgba(148, 163, 184, 1)`    |
| `secondary`                  | secondary surface                  | `rgba(255, 255, 255, 1)`    | `rgba(248, 250, 252, 0.04)` |
| `button-neutral-hover`       | neutral button hover               | `rgba(241, 245, 249, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `button-neutral-pressed`     | neutral button pressed             | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.12)` |
| `button-transparent`         | transparent button                 | `rgba(255, 255, 255, 0)`    | `rgba(248, 250, 252, 0)`    |
| `button-transparent-hover`   | transparent button hover           | `rgba(241, 245, 249, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `button-transparent-pressed` | transparent button pressed         | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.12)` |
| `contrast-bg-base`           | contrast surface                   | `rgba(15, 23, 42, 1)`       | `rgba(30, 41, 59, 1)`       |
| `contrast-bg-base-hover`     | contrast surface hover             | `rgba(30, 41, 59, 1)`       | `rgba(51, 65, 85, 1)`       |
| `contrast-bg-base-pressed`   | contrast surface pressed           | `rgba(51, 65, 85, 1)`       | `rgba(71, 85, 105, 1)`      |
| `contrast-bg-subtle`         | subtle contrast surface            | `rgba(30, 41, 59, 1)`       | `rgba(248, 250, 252, 0.04)` |
| `contrast-border-base`       | contrast border                    | `rgba(255, 255, 255, 0.15)` | `rgba(248, 250, 252, 0.16)` |
| `contrast-border-bot`        | contrast bottom border             | `rgba(255, 255, 255, 0.1)`  | `rgba(248, 250, 252, 0.08)` |
| `contrast-border-top`        | contrast top border                | `rgba(15, 23, 42, 1)`       | `rgba(17, 24, 39, 1)`       |
| `primary-foreground`         | text on primary surface            | `rgba(255, 255, 255, 0.88)` | `rgba(255, 255, 255, 0.88)` |
| `contrast-fg-secondary`      | secondary text on contrast surface | `rgba(255, 255, 255, 0.56)` | `rgba(255, 255, 255, 0.56)` |
| `foreground`                 | primary text                       | `rgba(15, 23, 42, 1)`       | `rgba(241, 245, 249, 1)`    |
| `fg-disabled`                | disabled text                      | `rgba(148, 163, 184, 1)`    | `rgba(71, 85, 105, 1)`      |
| `fg-error`                   | error text                         | `rgba(214, 48, 74, 1)`      | `rgba(240, 113, 133, 1)`    |
| `fg-interactive`             | interactive text                   | `rgba(79, 70, 229, 1)`      | `rgba(129, 140, 248, 1)`    |
| `fg-interactive-hover`       | interactive text hover             | `rgba(67, 56, 202, 1)`      | `rgba(165, 180, 252, 1)`    |
| `fg-muted`                   | muted text                         | `rgba(100, 116, 139, 1)`    | `rgba(120, 138, 160, 1)`    |
| `fg-on-color`                | text on colour surface             | `rgba(255, 255, 255, 1)`    | `rgba(255, 255, 255, 1)`    |
| `fg-on-inverted`             | text on inverted surface           | `rgba(255, 255, 255, 1)`    | `rgba(2, 6, 23, 1)`         |
| `muted-foreground`           | secondary text                     | `rgba(71, 85, 105, 1)`      | `rgba(148, 163, 184, 1)`    |
| `tag-blue-bg`                | blue tag background                | `rgba(224, 242, 254, 1)`    | `rgba(12, 74, 110, 1)`      |
| `tag-blue-bg-hover`          | blue tag hover background          | `rgba(186, 230, 253, 1)`    | `rgba(7, 89, 133, 1)`       |
| `tag-blue-border`            | blue tag border                    | `rgba(186, 230, 253, 1)`    | `rgba(7, 89, 133, 1)`       |
| `tag-blue-icon`              | blue tag icon                      | `rgba(14, 165, 233, 1)`     | `rgba(56, 189, 248, 1)`     |
| `tag-blue-text`              | blue tag text                      | `rgba(3, 105, 161, 1)`      | `rgba(125, 211, 252, 1)`    |
| `tag-green-bg`               | green tag background               | `rgba(204, 251, 241, 1)`    | `rgba(19, 78, 74, 1)`       |
| `tag-green-bg-hover`         | green tag hover background         | `rgba(153, 246, 228, 1)`    | `rgba(17, 94, 89, 1)`       |
| `tag-green-border`           | green tag border                   | `rgba(153, 246, 228, 1)`    | `rgba(17, 94, 89, 1)`       |
| `tag-green-icon`             | green tag icon                     | `rgba(20, 184, 166, 1)`     | `rgba(45, 212, 191, 1)`     |
| `tag-green-text`             | green tag text                     | `rgba(15, 118, 110, 1)`     | `rgba(94, 234, 212, 1)`     |
| `tag-neutral-bg`             | neutral tag background             | `rgba(241, 245, 249, 1)`    | `rgba(248, 250, 252, 0.08)` |
| `tag-neutral-bg-hover`       | neutral tag hover background       | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.12)` |
| `tag-neutral-border`         | neutral tag border                 | `rgba(226, 232, 240, 1)`    | `rgba(248, 250, 252, 0.06)` |
| `tag-neutral-icon`           | neutral tag icon                   | `rgba(148, 163, 184, 1)`    | `rgba(100, 116, 139, 1)`    |
| `tag-neutral-text`           | neutral tag text                   | `rgba(71, 85, 105, 1)`      | `rgba(226, 232, 240, 1)`    |
| `tag-orange-bg`              | orange tag background              | `rgba(254, 243, 199, 1)`    | `rgba(69, 26, 3, 1)`        |
| `tag-orange-bg-hover`        | orange tag hover background        | `rgba(253, 230, 138, 1)`    | `rgba(120, 53, 15, 1)`      |
| `tag-orange-border`          | orange tag border                  | `rgba(253, 230, 138, 1)`    | `rgba(120, 53, 15, 1)`      |
| `tag-orange-icon`            | orange tag icon                    | `rgba(245, 158, 11, 1)`     | `rgba(251, 191, 36, 1)`     |
| `tag-orange-text`            | orange tag text                    | `rgba(180, 83, 9, 1)`       | `rgba(252, 211, 77, 1)`     |
| `tag-purple-bg`              | purple tag background              | `rgba(250, 232, 255, 1)`    | `rgba(74, 4, 78, 1)`        |
| `tag-purple-bg-hover`        | purple tag hover background        | `rgba(245, 208, 254, 1)`    | `rgba(112, 26, 117, 1)`     |
| `tag-purple-border`          | purple tag border                  | `rgba(245, 208, 254, 1)`    | `rgba(112, 26, 117, 1)`     |
| `tag-purple-icon`            | purple tag icon                    | `rgba(217, 70, 239, 1)`     | `rgba(232, 121, 249, 1)`    |
| `tag-purple-text`            | purple tag text                    | `rgba(162, 28, 175, 1)`     | `rgba(240, 171, 252, 1)`    |
| `tag-red-bg`                 | red tag background                 | `rgba(253, 232, 235, 1)`    | `rgba(77, 6, 27, 1)`        |
| `tag-red-bg-hover`           | red tag hover background           | `rgba(250, 205, 212, 1)`    | `rgba(124, 20, 45, 1)`      |
| `tag-red-border`             | red tag border                     | `rgba(250, 205, 212, 1)`    | `rgba(124, 20, 45, 1)`      |
| `tag-red-icon`               | red tag icon                       | `rgba(214, 48, 74, 1)`      | `rgba(240, 113, 133, 1)`    |
| `tag-red-text`               | red tag text                       | `rgba(145, 24, 46, 1)`      | `rgba(250, 166, 178, 1)`    |
| `border-secondary`           | quiet divider (cards, table rows)  | `rgba(235, 235, 235, 1)`    | `rgba(248, 250, 252, 0.06)` |
| `border-hover`               | hovered border                     | `rgba(204, 204, 204, 1)`    | `rgba(248, 250, 252, 0.16)` |
| `fg-icon`                    | icon color                         | `rgba(74, 74, 74, 1)`       | `rgba(148, 163, 184, 1)`    |
| `nav`                        | app frame / sidebar surface        | `rgba(26, 26, 26, 1)`       | `rgba(0, 0, 0, 1)`          |
| `nav-foreground`             | sidebar text                       | `rgba(220, 220, 220, 1)`    | `rgba(220, 220, 220, 1)`    |
| `nav-muted`                  | sidebar group label                | `rgba(166, 166, 166, 1)`    | `rgba(166, 166, 166, 1)`    |
| `nav-hover`                  | sidebar item hover                 | `rgba(255, 255, 255, 0.08)` | `rgba(255, 255, 255, 0.08)` |
| `nav-active`                 | sidebar active item pill           | `rgba(255, 255, 255, 0.14)` | `rgba(255, 255, 255, 0.14)` |

## Color aliases

| Token                        | Role                          | Value                       |
| ---------------------------- | ----------------------------- | --------------------------- |
| `card-foreground`            | alias of `foreground`         | `var(--foreground)`         |
| `popover-foreground`         | alias of `foreground`         | `var(--foreground)`         |
| `secondary-foreground`       | alias of `foreground`         | `var(--foreground)`         |
| `accent-foreground`          | alias of `foreground`         | `var(--foreground)`         |
| `sidebar`                    | alias of `nav`                | `var(--nav)`                |
| `sidebar-foreground`         | alias of `nav-foreground`     | `var(--nav-foreground)`     |
| `sidebar-primary`            | alias of `primary`            | `var(--primary)`            |
| `sidebar-primary-foreground` | alias of `primary-foreground` | `var(--primary-foreground)` |
| `sidebar-accent`             | alias of `nav-active`         | `var(--nav-active)`         |
| `sidebar-accent-foreground`  | alias of `fg-on-color`        | `var(--fg-on-color)`        |
| `sidebar-border`             | alias of `border`             | `var(--border)`             |
| `sidebar-ring`               | alias of `ring`               | `var(--ring)`               |

## Shadows (23)

| Token                                | Role                                   | Light                                                                                                                                                                                                                                                                                                 | Dark                                                                                                                                                                                                                                                        |
| ------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `borders-base`                       | base border and soft shadow            | `0px 1px 2px 0px rgba(15, 23, 42, 0.1), 0px 0px 0px 1px rgba(15, 23, 42, 0.08)`                                                                                                                                                                                                                       | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 2px 4px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `borders-error`                      | error focus border                     | `0px 0px 0px 1px rgba(214, 48, 74, 1), 0px 0px 0px 3px rgba(214, 48, 74, 0.15)`                                                                                                                                                                                                                       | `0px 0px 0px 1px rgba(240, 113, 133, 1), 0px 0px 0px 3px rgba(214, 48, 74, 0.25)`                                                                                                                                                                           |
| `borders-focus`                      | focus ring                             | `0px 0px 0px 1px rgba(255, 255, 255, 1), 0px 0px 0px 3px rgba(99, 102, 241, 0.6)`                                                                                                                                                                                                                     | `0px 0px 0px 1px rgba(2, 6, 23, 1), 0px 0px 0px 3px rgba(129, 140, 248, 0.8)`                                                                                                                                                                               |
| `borders-interactive-with-active`    | interactive active ring                | `0px 0px 0px 4px rgba(79, 70, 229, 0.2), 0px 0px 0px 1px rgba(79, 70, 229, 1)`                                                                                                                                                                                                                        | `0px 0px 0px 1px rgba(129, 140, 248, 1), 0px 0px 0px 4px rgba(99, 102, 241, 0.25)`                                                                                                                                                                          |
| `borders-interactive-with-focus`     | interactive focus ring                 | `0px 1px 2px 0px rgba(49, 46, 129, 0.5), 0px 0px 0px 1px rgba(79, 70, 229, 1), 0px 0px 0px 2px rgba(255, 255, 255, 1), 0px 0px 0px 4px rgba(99, 102, 241, 0.6)`                                                                                                                                       | `0px -1px 2px 0px rgba(199, 210, 254, 0.5), 0px 0px 0px 1px rgba(129, 140, 248, 1), 0px 0px 0px 2px rgba(2, 6, 23, 1), 0px 0px 0px 4px rgba(129, 140, 248, 0.8)`                                                                                            |
| `borders-interactive-with-shadow`    | interactive border and shadow          | `0px 1px 2px 0px rgba(49, 46, 129, 0.5), 0px 0px 0px 1px rgba(79, 70, 229, 1)`                                                                                                                                                                                                                        | `0px -1px 2px 0px rgba(199, 210, 254, 0.5), 0px 0px 0px 1px rgba(129, 140, 248, 1)`                                                                                                                                                                         |
| `buttons-danger`                     | danger button                          | `0px 1px 0px 0px rgba(255, 255, 255, 0.2) inset, 0px 1px 2px 0px rgba(178, 32, 58, 0.4), 0px 0px 0px 1px rgba(178, 32, 58, 1)`                                                                                                                                                                        | `0px -1px 0px 0px rgba(248, 250, 252, 0.16), 0px 0px 0px 1px rgba(248, 250, 252, 0.12), 0px 0px 0px 1px rgba(145, 24, 46, 1), 0px 2px 4px 0px rgba(2, 6, 23, 0.4)`                                                                                          |
| `buttons-danger-focus`               | danger button focus                    | `0px 1px 0px 0px rgba(255, 255, 255, 0.2) inset, 0px 1px 2px 0px rgba(178, 32, 58, 0.4), 0px 0px 0px 1px rgba(178, 32, 58, 1), 0px 0px 0px 2px rgba(255, 255, 255, 1), 0px 0px 0px 4px rgba(99, 102, 241, 0.6)`                                                                                       | `0px -1px 0px 0px rgba(248, 250, 252, 0.16), 0px 0px 0px 1px rgba(248, 250, 252, 0.12), 0px 0px 0px 1px rgba(145, 24, 46, 1), 0px 0px 0px 2px rgba(2, 6, 23, 1), 0px 0px 0px 4px rgba(129, 140, 248, 0.8)`                                                  |
| `buttons-inverted`                   | inverted button                        | `0px 1px 0px 0px rgba(255, 255, 255, 0.2) inset, 0px 1px 2px 0px rgba(15, 23, 42, 0.3), 0px 0px 0px 1px rgba(30, 41, 59, 1)`                                                                                                                                                                          | `0px -1px 0px 0px rgba(248, 250, 252, 0.12), 0px 0px 0px 1px rgba(248, 250, 252, 0.1), 0px 0px 0px 1px rgba(71, 85, 105, 1), 0px 2px 4px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `buttons-inverted-focus`             | inverted button focus                  | `0px 1px 0px 0px rgba(255, 255, 255, 0.2) inset, 0px 1px 2px 0px rgba(15, 23, 42, 0.3), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 0px 0px 2px rgba(255, 255, 255, 1), 0px 0px 0px 4px rgba(99, 102, 241, 0.6)`                                                                                         | `0px -1px 0px 0px rgba(248, 250, 252, 0.12), 0px 0px 0px 1px rgba(248, 250, 252, 0.1), 0px 0px 0px 1px rgba(71, 85, 105, 1), 0px 0px 0px 2px rgba(2, 6, 23, 1), 0px 0px 0px 4px rgba(129, 140, 248, 0.8)`                                                   |
| `buttons-neutral`                    | neutral button                         | `0px 1px 2px 0px rgba(15, 23, 42, 0.1), 0px 0px 0px 1px rgba(15, 23, 42, 0.08)`                                                                                                                                                                                                                       | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 2px 4px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `buttons-neutral-focus`              | neutral button focus                   | `0px 1px 2px 0px rgba(15, 23, 42, 0.1), 0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 0px 0px 2px rgba(255, 255, 255, 1), 0px 0px 0px 4px rgba(99, 102, 241, 0.6)`                                                                                                                                      | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 0px 0px 2px rgba(2, 6, 23, 1), 0px 0px 0px 4px rgba(129, 140, 248, 0.8)`                                                   |
| `details-contrast-on-bg-interactive` | contrast detail on interactive surface | `0px 1px 2px 0px rgba(49, 46, 129, 0.6)`                                                                                                                                                                                                                                                              | `0px 1px 2px 0px rgba(49, 46, 129, 0.6)`                                                                                                                                                                                                                    |
| `details-switch-background`          | switch track                           | `0px 1px 1px 0px rgba(15, 23, 42, 0.05) inset, 0px 2px 4px 0px rgba(15, 23, 42, 0.05) inset, 0px 0px 0px 1px rgba(15, 23, 42, 0.06) inset, 0px 2px 4px 0px rgba(15, 23, 42, 0.04)`                                                                                                                    | `0px 1px 1px 0px rgba(2, 6, 23, 0.2) inset, 0px 2px 4px 0px rgba(2, 6, 23, 0.2) inset, 0px 0px 0px 1px rgba(248, 250, 252, 0.12) inset`                                                                                                                     |
| `details-switch-background-focus`    | switch track focus                     | `0px 0px 0px 1px rgba(255, 255, 255, 1), 0px 0px 0px 3px rgba(99, 102, 241, 0.6), 0px 1px 1px 0px rgba(15, 23, 42, 0.05) inset, 0px 2px 4px 0px rgba(15, 23, 42, 0.05) inset, 0px 0px 0px 1px rgba(15, 23, 42, 0.06) inset, 0px 2px 4px 0px rgba(15, 23, 42, 0.04)`                                   | `0px 0px 0px 1px rgba(2, 6, 23, 1), 0px 0px 0px 3px rgba(129, 140, 248, 0.8), 0px 1px 1px 0px rgba(2, 6, 23, 0.2) inset, 0px 2px 4px 0px rgba(2, 6, 23, 0.2) inset, 0px 0px 0px 1px rgba(248, 250, 252, 0.12) inset`                                        |
| `details-switch-handle`              | switch handle                          | `0px 0px 2px 1px rgba(255, 255, 255, 1) inset, 0px 1px 0px 0px rgba(255, 255, 255, 1) inset, 0px 0px 0px 0.5px rgba(15, 23, 42, 0.04), 0px 4px 4px 0px rgba(15, 23, 42, 0.04), 0px 2px 2px 0px rgba(15, 23, 42, 0.06), 0px 1px 2px 0px rgba(15, 23, 42, 0.1), 0px 0px 1px 0px rgba(15, 23, 42, 0.08)` | `0px 0px 2px 1px rgba(255, 255, 255, 1) inset, 0px 1px 0px 0px rgba(255, 255, 255, 1) inset, 0px 0px 0px 0.5px rgba(2, 6, 23, 0.16), 0px 4px 4px 0px rgba(2, 6, 23, 0.2), 0px 2px 2px 0px rgba(2, 6, 23, 0.2), 0px 1px 2px 0px rgba(2, 6, 23, 0.2)`         |
| `elevation-card-hover`               | card hover elevation                   | `0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 2px 8px 0px rgba(15, 23, 42, 0.12)`                                                                                                                                                                                                                      | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 4px 12px 0px rgba(2, 6, 23, 0.5)`                                                                                          |
| `elevation-card-rest`                | card rest elevation                    | `0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 1px 4px 0px rgba(15, 23, 42, 0.06)`                                                                                                                                                                                                                      | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 2px 6px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `elevation-code-block`               | code block elevation                   | `0px 0px 0px 1px rgba(30, 41, 59, 1) inset, 0px 0px 0px 2px rgba(255, 255, 255, 0.2) inset`                                                                                                                                                                                                           | `0px -1px 0px 0px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(248, 250, 252, 0.06), 0px 0px 0px 1px rgba(30, 41, 59, 1), 0px 2px 6px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `elevation-commandbar`               | command bar elevation                  | `0px 0px 0px 1px rgba(30, 41, 59, 1) inset, 0px 0px 0px 2px rgba(255, 255, 255, 0.3) inset, 0px 8px 16px 0px rgba(15, 23, 42, 0.08), 0px 16px 32px 0px rgba(15, 23, 42, 0.08)`                                                                                                                        | `0px 0px 0px 1px rgba(2, 6, 23, 1) inset, 0px 0px 0px 2px rgba(248, 250, 252, 0.1) inset, 0px 4px 8px 0px rgba(2, 6, 23, 0.4), 0px 8px 16px 0px rgba(2, 6, 23, 0.4)`                                                                                        |
| `elevation-flyout`                   | flyout elevation                       | `0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 4px 8px 0px rgba(15, 23, 42, 0.08), 0px 8px 16px 0px rgba(15, 23, 42, 0.08)`                                                                                                                                                                             | `0px -1px 0px 0px rgba(248, 250, 252, 0.04), 0px 0px 0px 1px rgba(248, 250, 252, 0.1), 0px 4px 8px 0px rgba(2, 6, 23, 0.4), 0px 8px 16px 0px rgba(2, 6, 23, 0.4)`                                                                                           |
| `elevation-modal`                    | modal elevation                        | `0px 0px 0px 1px rgba(255, 255, 255, 1) inset, 0px 0px 0px 2px rgba(226, 232, 240, 0.6) inset, 0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 8px 16px 0px rgba(15, 23, 42, 0.08), 0px 16px 32px 0px rgba(15, 23, 42, 0.08)`                                                                             | `0px 0px 0px 1px rgba(2, 6, 23, 1) inset, 0px 0px 0px 2px rgba(248, 250, 252, 0.06) inset, 0px -1px 0px 0px rgba(248, 250, 252, 0.04), 0px 0px 0px 1px rgba(248, 250, 252, 0.1), 0px 4px 8px 0px rgba(2, 6, 23, 0.4), 0px 8px 16px 0px rgba(2, 6, 23, 0.4)` |
| `elevation-tooltip`                  | tooltip elevation                      | `0px 0px 0px 1px rgba(15, 23, 42, 0.08), 0px 2px 4px 0px rgba(15, 23, 42, 0.08), 0px 4px 8px 0px rgba(15, 23, 42, 0.08)`                                                                                                                                                                              | `0px -1px 0px 0px rgba(248, 250, 252, 0.04), 0px 2px 4px 0px rgba(2, 6, 23, 0.4), 0px 0px 0px 1px rgba(248, 250, 252, 0.1), 0px 4px 8px 0px rgba(2, 6, 23, 0.4)`                                                                                            |

## Typography

| Token                     | Size      | Line height | Weight | Family |
| ------------------------- | --------- | ----------- | ------ | ------ |
| `h1-webs`                 | 4rem      | 4.5rem      | 600    | sans   |
| `h2-webs`                 | 3.5rem    | 4rem        | 600    | sans   |
| `h3-webs`                 | 2.5rem    | 3rem        | 600    | sans   |
| `txt-compact-xlarge-plus` | 1.125rem  | 1.25rem     | 500    | sans   |
| `txt-compact-xsmall`      | 0.75rem   | 1.25rem     | 400    | sans   |
| `txt-compact-xsmall-plus` | 0.75rem   | 1.25rem     | 500    | sans   |
| `txt-compact-small-plus`  | 0.8125rem | 1.25rem     | 500    | sans   |
| `txt-compact-medium`      | 0.875rem  | 1.25rem     | 400    | sans   |
| `txt-compact-large-plus`  | 1rem      | 1.25rem     | 500    | sans   |
| `txt-compact-large`       | 1rem      | 1.25rem     | 400    | sans   |
| `txt-compact-medium-plus` | 0.875rem  | 1.25rem     | 500    | sans   |
| `txt-compact-xlarge`      | 1.125rem  | 1.25rem     | 400    | sans   |
| `txt-compact-small`       | 0.8125rem | 1.25rem     | 400    | sans   |
| `h4-webs`                 | 1.5rem    | 2rem        | 600    | sans   |
| `h2-core`                 | 1rem      | 1.5rem      | 600    | sans   |
| `h3-core`                 | 0.875rem  | 1.25rem     | 600    | sans   |
| `h1-core`                 | 1.125rem  | 1.75rem     | 600    | sans   |
| `h1-docs`                 | 1.5rem    | 2rem        | 600    | sans   |
| `h4-docs`                 | 0.875rem  | 1.25rem     | 600    | sans   |
| `code-label-plus`         | 0.75rem   | 1rem        | 600    | mono   |
| `code-label`              | 0.75rem   | 1rem        | 400    | mono   |
| `code-paragraph`          | 0.75rem   | 1.25rem     | 400    | mono   |
| `code-paragraph-plus`     | 0.75rem   | 1.25rem     | 600    | mono   |
| `txt-xsmall-plus`         | 0.75rem   | 1.125rem    | 500    | sans   |
| `txt-small`               | 0.8125rem | 1.25rem     | 400    | sans   |
| `h2-docs`                 | 1.125rem  | 1.75rem     | 600    | sans   |
| `txt-medium`              | 0.875rem  | 1.375rem    | 400    | sans   |
| `txt-small-plus`          | 0.8125rem | 1.25rem     | 500    | sans   |
| `txt-large`               | 1rem      | 1.5rem      | 400    | sans   |
| `txt-medium-plus`         | 0.875rem  | 1.375rem    | 500    | sans   |
| `txt-xsmall`              | 0.75rem   | 1.125rem    | 400    | sans   |
| `h3-docs`                 | 1rem      | 1.5rem      | 600    | sans   |
| `txt-xlarge-plus`         | 1.125rem  | 1.75rem     | 500    | sans   |
| `txt-large-plus`          | 1rem      | 1.5rem      | 500    | sans   |
| `txt-xlarge`              | 1.125rem  | 1.75rem     | 400    | sans   |

## Other tokens

| Token                    | Role                             | Value                                                                                                                       |
| ------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `radius-xs`              | extra small radius               | `0.25rem`                                                                                                                   |
| `radius-3xl`             | large surface radius             | `1.25rem`                                                                                                                   |
| `animate-accordion-down` | accordion open                   | `accordion-down 0.25s cubic-bezier(0.32, 0.72, 0, 1)`                                                                       |
| `animate-accordion-up`   | accordion close                  | `accordion-up 0.2s cubic-bezier(0.32, 0.72, 0, 1)`                                                                          |
| `transition-fg`          | foreground transition properties | `color, background-color, border-color, box-shadow, opacity`                                                                |
| `font-sans`              | sans font stack                  | `Inter, ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"` |
| `font-mono`              | mono font stack                  | `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`      |
