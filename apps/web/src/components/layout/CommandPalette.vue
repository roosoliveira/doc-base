<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, VisuallyHidden, ListboxRoot, ListboxContent, ListboxItem, ListboxGroup, ListboxGroupLabel, ListboxFilter } from 'reka-ui';
import { Search, FileText, CornerDownLeft, Inbox, Clock, Sparkles, FolderTree } from 'lucide-vue-next';
import { Kbd, Spinner } from '@/components/ui';
import { documentsApi, type FoundDoc } from '@/api';
import { useUiStore } from '@/stores/ui';
import { useSpaces, useTenantSlug } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useRecentDocs } from '@/composables/useRecentDocs';
import { debounce } from '@/lib/utils';

const ui = useUiStore();
const { t } = useI18n();
const router = useRouter();
const slug = useTenantSlug();
const nav = useTenantNav();
const spaces = useSpaces();
const recents = useRecentDocs();

const q = ref('');
const results = ref<FoundDoc[]>([]);
const loading = ref(false);
let seq = 0;
const runFind = debounce(async (term: string) => {
  const my = ++seq;
  try {
    const r = await documentsApi(slug.value).find(term);
    if (my === seq) results.value = r;
  } catch { if (my === seq) results.value = []; } finally { if (my === seq) loading.value = false; }
}, 180);
watch(q, (v) => {
  if (v.trim().length < 2) { results.value = []; loading.value = false; return; }
  loading.value = true;
  runFind(v.trim());
});
watch(() => ui.commandOpen, (o) => { if (!o) { q.value = ''; results.value = []; } });

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const matchingSpaces = computed(() => (q.value ? (spaces.data.value ?? []).filter((s) => norm(s.name).includes(norm(q.value))).slice(0, 4) : []));

type Item = { kind: 'doc'; slug: string } | { kind: 'search' } | { kind: 'space'; slug: string } | { kind: 'home' };
function select(item: Item) {
  ui.commandOpen = false;
  if (item.kind === 'doc') router.push(nav.doc(item.slug));
  else if (item.kind === 'space') router.push(nav.space(item.slug));
  else if (item.kind === 'home') router.push(nav.home());
  else router.push(nav.search(q.value.trim()));
}
const onSelect = (e: { detail: { value?: unknown } }) => {
  const v = e.detail.value as string;
  const [kind, s] = v.split(':');
  select(kind === 'doc' ? { kind, slug: s } : kind === 'space' ? { kind, slug: s } : kind === 'home' ? { kind } : { kind: 'search' });
};
</script>

<template>
  <DialogRoot v-model:open="ui.commandOpen">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] animate-overlay" />
      <DialogContent class="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl animate-in-fade focus:outline-none">
        <VisuallyHidden><DialogTitle>{{ t('search.open') }}</DialogTitle><DialogDescription>{{ t('search.placeholder') }}</DialogDescription></VisuallyHidden>
        <ListboxRoot highlight-on-hover class="flex flex-col">
          <div class="flex items-center gap-3 border-b px-4">
            <Search class="size-4.5 shrink-0 text-muted-foreground" />
            <ListboxFilter v-model="q" auto-focus :placeholder="t('search.placeholder')" class="h-13 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground" />
            <Spinner v-if="loading" />
            <Kbd>Esc</Kbd>
          </div>
          <ListboxContent class="max-h-[56vh] overflow-y-auto p-2 scrollbar-thin">
            <ListboxGroup v-if="q.trim()">
              <ListboxItem :value="'search:'" class="cmd-item" @select="onSelect">
                <Sparkles class="size-4 text-primary" />
                <span class="flex-1 truncate">{{ t('search.searchEverything', { q: q.trim() }) }}</span>
                <CornerDownLeft class="size-3.5 text-muted-foreground" />
              </ListboxItem>
            </ListboxGroup>
            <ListboxGroup v-if="results.length">
              <ListboxGroupLabel class="cmd-label">{{ t('search.documents') }}</ListboxGroupLabel>
              <ListboxItem v-for="d in results" :key="d.id" :value="`doc:${d.slug}`" class="cmd-item" @select="onSelect">
                <FileText class="size-4 text-muted-foreground" />
                <span class="flex-1 truncate">{{ d.title }}</span>
                <span class="truncate text-xs text-muted-foreground">{{ d.spaceName }}</span>
              </ListboxItem>
            </ListboxGroup>
            <ListboxGroup v-if="matchingSpaces.length">
              <ListboxGroupLabel class="cmd-label">{{ t('nav.spaces') }}</ListboxGroupLabel>
              <ListboxItem v-for="s in matchingSpaces" :key="s.id" :value="`space:${s.slug}`" class="cmd-item" @select="onSelect">
                <FolderTree class="size-4 text-muted-foreground" />
                <span class="flex-1 truncate">{{ s.name }}</span>
              </ListboxItem>
            </ListboxGroup>
            <template v-if="!q.trim()">
              <ListboxGroup v-if="recents.items.value.length">
                <ListboxGroupLabel class="cmd-label">{{ t('search.recent') }}</ListboxGroupLabel>
                <ListboxItem v-for="d in recents.items.value" :key="d.slug" :value="`doc:${d.slug}`" class="cmd-item" @select="onSelect">
                  <Clock class="size-4 text-muted-foreground" />
                  <span class="flex-1 truncate">{{ d.title }}</span>
                  <span class="truncate text-xs text-muted-foreground">{{ d.spaceName }}</span>
                </ListboxItem>
              </ListboxGroup>
              <ListboxGroup>
                <ListboxGroupLabel class="cmd-label">{{ t('search.goTo') }}</ListboxGroupLabel>
                <ListboxItem value="home:" class="cmd-item" @select="onSelect"><Inbox class="size-4 text-muted-foreground" />{{ t('pending.title') }}</ListboxItem>
              </ListboxGroup>
            </template>
            <p v-if="q.trim().length >= 2 && !loading && !results.length && !matchingSpaces.length" class="px-3 pb-3 pt-1 text-xs text-muted-foreground">{{ t('search.noQuickMatch') }}</p>
          </ListboxContent>
          <div class="flex items-center gap-3 border-t bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
            <span class="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> {{ t('search.navigate') }}</span>
            <span class="flex items-center gap-1"><Kbd>↵</Kbd> {{ t('search.openItem') }}</span>
          </div>
        </ListboxRoot>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
@reference '../../styles/main.css';
.cmd-item { @apply flex cursor-pointer select-none items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-accent; }
.cmd-label { @apply px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground; }
</style>
