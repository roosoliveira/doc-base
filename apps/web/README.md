# @docbase/web

The DocBase SPA: a GitBook/Mintlify-style reader, a collaborative editor, reviews, history, search, profile, OAuth consent, and the admin/platform shells.

```bash
pnpm --filter @docbase/web dev         # http://localhost:5173 (proxies /api, /oauth/{register,token,revoke}, /.well-known → :3000, /collab → ws :3200)
pnpm --filter @docbase/web typecheck
pnpm --filter @docbase/web build
pnpm --filter @docbase/web i18n:check  # every t('…') key exists in pt-BR, and every message compiles
```

## Layout

```
src/
  api/            client.ts (request, ApiError, uploadToPresigned), types.ts, one module per domain (tenant, documents, me, auth)
  composables/    useTenant (useApis, qk query keys, useSpaces/useMembers/useGroups/useDocumentTypes/usePending), useTenantNav, useDocument, useJobPolling
  stores/         session (me, tenant, role, emergency, theme accent), ui (theme, sidebar, ⌘K, newDoc dialog)
  components/ui/  shadcn-style primitives on reka-ui (barrel: '@/components/ui')
  components/     layout/ (TopBar, AppSidebar, SpaceTree, CommandPalette…), doc/ (reader parts, dialogs, DiffView…), editor/, access/
  editor/         TipTap: docbaseExtensions() from @docbase/shared/editor plus node views (image, docLink, callout), slash menu, [[ and @ links, comment highlights, image upload
  layouts/        AuthLayout, ShellLayout, AppLayout, AdminLayout, PlatformLayout
  views/          screens; views/admin/* and views/platform/* are PLACEHOLDERS for the admin agent
  i18n/locales/   pt-BR (complete), en, es (partial; fall back to pt-BR)
```

## Admin and platform screens

- Sections are registered in `views/admin/sections.ts` (`ADMIN_SECTIONS`) and `views/platform/sections.ts`. Each entry has a path, a label key, an icon, a group, a lazy component and an optional `ownerOnly` flag.
- Routes are named `admin-<path>` and `platform-<path>`. Replace the placeholder view files in place.
- `useTenantNav().admin('membros')` builds links to admin sections.
- Admin views get the tenant API from `const apis = useApis()`, then call `apis.tenant().members()` etc.
- Cache keys come from `qk.*`. Invalidate them after mutations.
- Errors: `toast.error(e)` shows the `ApiError` message and details.

## Reusable components (`@/components/ui`)

| Component | Notes |
|---|---|
| `Button` | Variants: default, secondary, outline, ghost, soft, destructive, destructive-outline, success, link. Sizes: default, sm, xs, lg, icon, icon-sm, icon-xs. Props `loading`, `as-child`. |
| `Input`, `Textarea`, `Label`, `Checkbox`, `Switch` | All support `v-model`. |
| `FormField` | Props `label`, `hint`, `error`, `required`, `inline`. Use the slot `v-slot="{ id, invalid }"` and pass `:id` to the control. |
| `Select` | Props `options: {value,label,description?}[]`, `nullable`, `null-label`, `placeholder`, `size="sm"`. |
| `Combobox` | Searchable and async (`@search`). Props `multiple`, `clearable`. Supports grouped options. |
| `TagsInput` | `v-model: string[]` |
| `Dialog` | Props `v-model:open`, `title`, `description`, `size` (sm…2xl). Slots `#footer`, `#trigger`. |
| `Sheet` | Side drawer. |
| `confirm()` + `ConfirmDialog` | `await confirm({ title, description, confirmText, destructive, typeToConfirm })` resolves to a boolean. `ConfirmDialog` is mounted once in App. |
| `DataTable` | Props `columns: {key,label,sortable?,accessor?,align?,class?}[]`, `rows`, `loading`, `searchable`, `page-size`. Slots `#cell-<key>="{ row }"`, `#actions="{ row }"`, `#toolbar`, `#empty`. Event `@row-click`. |
| `Tabs` / `TabsList` / `TabsTrigger` / `TabsContent` | Variants pill and underline. |
| `Badge` | Variants: default, primary, secondary, outline, success, warning, destructive, info, ai. Sizes sm, md. |
| `Card` | Props `title`, `description`, `padded`, `interactive`. Slots `#actions`, `#footer`. |
| `EmptyState` | Props `icon`, `title`, `description`, `compact`. The default slot holds actions. |
| `Skeleton`, `Spinner`, `Avatar`, `Kbd`, `Tooltip`, `Separator` | |
| `DropdownMenu*`, `Popover*` | Re-exported from reka-ui, plus styled content and items. |

Access components live in `@/components/access/`:

- `UserPicker`: `v-model` takes a userId, or an array of userIds when `multiple` is set.
- `PrincipalPicker`: emits `pick { principalType, principalId, principalName }` for a user, group or service account.
- `AccessRulesEditor`: props `resource-type` (`space` | `collection` | `document`), `resource-id`, `hide-save`. It explains inheritance and exposes `save()` and `dirty`.

## Editor notes

- The schema is exactly `docbaseExtensions()`. The web app only adds node views and behaviour plugins (suggestions, decorations, paste/drop).
- Reactive editor context (tenant, links, alt suggestions) is passed as a getter, `DocbaseContextExt.configure({ getContext })`, because TipTap clones options and storage.
- Collaboration flow:
  1. Call `POST /draft` if no draft exists.
  2. Call `GET /collab-token`, then connect `HocuspocusProvider` to `ws(s)://host/collab`.
  3. Wait for `synced` (7s timeout) before creating the editor.
  4. If the connection fails, fall back to a debounced `PUT /draft {contentJson}`.
  5. Title and metadata are always saved with `PUT /draft`.
- Images:
  1. Call `POST /images/uploads`.
  2. PUT the file to the presigned S3 URL.
  3. Call `POST /images/:id/confirm`.
  4. Insert the `image {imageId, alt:''}` node.
  5. Poll `GET /images/:id` for `altSuggested`.
- Submitting for review is blocked while any image has no alt text.
