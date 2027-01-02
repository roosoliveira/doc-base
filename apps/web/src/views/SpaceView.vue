<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { Plus, Folder, FolderOpen, FileText, SearchX, Clock, Globe, Settings } from 'lucide-vue-next';
import { Card, Button, Badge, Skeleton, EmptyState } from '@/components/ui';
import SpaceIcon from '@/components/layout/SpaceIcon.vue';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import { useSpaces, useApis, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useUiStore } from '@/stores/ui';
import { useSessionStore } from '@/stores/session';
import { relativeTime } from '@/lib/format';
import { buildTree, type Node } from '@/lib/collectionTree';

const { t } = useI18n();
const route = useRoute();
const ui = useUiStore();
const session = useSessionStore();
const nav = useTenantNav();
const apis = useApis();
const spaces = useSpaces();

const space = computed(() => spaces.data.value?.find((s) => s.slug === route.params.spaceSlug) ?? null);
watch(space, (s) => { if (s) ui.currentSpaceId = s.id; }, { immediate: true });
const spaceId = computed(() => space.value?.id ?? '');

const tree = useQuery({ queryKey: computed(() => qk.tree(apis.slug.value, spaceId.value)), queryFn: () => apis.tenant().tree(spaceId.value), enabled: computed(() => !!spaceId.value) });
const recent = useQuery({
  queryKey: computed(() => qk.docList(apis.slug.value, { spaceId: spaceId.value, limit: 8 })),
  queryFn: () => apis.docs().list({ spaceId: spaceId.value, limit: 8 }),
  enabled: computed(() => !!spaceId.value),
});
// só as Coleções de topo viram cartões; as subcoleções aparecem dentro delas
const roots = computed(() => buildTree(tree.data.value?.collections ?? []));
type ColNode = (typeof roots.value)[number];
const totalDocs = (n: Node<any>): number => n.documents.length + n.children.reduce((s: number, c: Node<any>) => s + totalDocs(c), 0);
const items = (n: ColNode) => [...n.children.map((c) => ({ kind: 'col' as const, c })), ...n.documents.map((d) => ({ kind: 'doc' as const, d }))];
const canCreate = computed(() => (space.value?.level ?? 0) >= 2 && !session.emergency);
const roleLabel = computed(() => (space.value ? t(`roles.space.${space.value.level >= 3 ? 'approver' : space.value.level === 2 ? 'editor' : 'reader'}`) : ''));
</script>

<template>
  <div class="mx-auto w-full max-w-5xl px-4 py-8 md:px-8">
    <template v-if="spaces.isLoading.value">
      <Skeleton class="h-12 w-12 rounded-xl" /><Skeleton class="mt-4 h-8 w-1/2" /><Skeleton class="mt-2 h-4 w-2/3" />
    </template>
    <EmptyState v-else-if="!space" :icon="SearchX" :title="t('space.notFound')" :description="t('space.notFoundDesc')">
      <Button variant="outline" as-child><RouterLink :to="nav.requestAccess()">{{ t('access.requestTitle') }}</RouterLink></Button>
    </EmptyState>
    <template v-else>
      <header class="flex flex-wrap items-start gap-4">
        <SpaceIcon :icon="space.icon" :name="space.name" size="lg" />
        <div class="min-w-0 flex-1">
          <h1 class="text-2xl font-semibold tracking-tight">{{ space.name }}</h1>
          <p v-if="space.description" class="mt-1 max-w-2xl text-muted-foreground">{{ space.description }}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <Badge variant="outline">{{ roleLabel }}</Badge>
            <Badge variant="secondary">{{ t('nav.docCount', { n: space.documentCount ?? 0 }) }}</Badge>
            <Badge v-if="space.publicSite?.enabled" variant="success"><Globe />{{ t('space.publicSite') }}</Badge>
          </div>
        </div>
        <div class="flex gap-2">
          <Button v-if="session.isAdmin" variant="outline" as-child><RouterLink :to="nav.admin('espacos')"><Settings />{{ t('space.settings') }}</RouterLink></Button>
          <Button v-if="canCreate" @click="ui.openNewDoc(space.id)"><Plus />{{ t('newDoc.title') }}</Button>
        </div>
      </header>

      <section class="mt-10">
        <h2 class="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{{ t('space.collections') }}</h2>
        <div v-if="tree.isLoading.value" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Skeleton v-for="i in 3" :key="i" class="h-36 rounded-xl" /></div>
        <div v-else-if="roots.length" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Card v-for="c in roots" :key="c.id" padded class="flex flex-col">
            <div class="flex items-start gap-3">
              <span class="flex size-9 items-center justify-center rounded-lg bg-primary-soft"><FolderOpen class="size-4 text-primary" /></span>
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">{{ c.name }}</p>
                <p class="text-xs text-muted-foreground">{{ t('nav.docCount', { n: totalDocs(c) }) }}</p>
              </div>
              <Button v-if="canCreate && c.level >= 2" size="icon-xs" variant="ghost" :aria-label="t('newDoc.inCollection')" @click="ui.openNewDoc(space.id, c.id)"><Plus /></Button>
            </div>
            <p v-if="c.description" class="mt-2 line-clamp-2 text-sm text-muted-foreground">{{ c.description }}</p>
            <ul class="mt-3 grid gap-0.5">
              <li v-for="it in items(c).slice(0, 4)" :key="it.kind === 'col' ? it.c.id : it.d.id">
                <p v-if="it.kind === 'col'" class="flex items-center gap-2 px-1.5 py-1 text-sm text-foreground/80">
                  <Folder class="size-3.5 text-muted-foreground" /><span class="truncate">{{ it.c.name }}</span>
                  <span class="ml-auto text-xs text-muted-foreground">{{ totalDocs(it.c) || '' }}</span>
                </p>
                <RouterLink v-else :to="nav.doc(it.d.slug)" class="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm text-foreground/80 hover:bg-accent hover:text-foreground">
                  <DocTypeIcon :icon="it.d.typeIcon" class="size-3.5 text-muted-foreground" /><span class="truncate">{{ it.d.title }}</span>
                </RouterLink>
              </li>
              <li v-if="items(c).length > 4" class="px-1.5 pt-1 text-xs text-muted-foreground">+ {{ items(c).length - 4 }}</li>
            </ul>
          </Card>
        </div>
        <Card v-else><EmptyState compact :icon="FolderOpen" :title="t('space.noCollections')" :description="t('space.noCollectionsDesc')" /></Card>
      </section>

      <section class="mt-10">
        <h2 class="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">{{ t('space.recent') }}</h2>
        <Card :padded="false">
          <div v-if="recent.isLoading.value" class="grid gap-2 p-4"><Skeleton v-for="i in 4" :key="i" class="h-10" /></div>
          <ul v-else-if="recent.data.value?.length" class="divide-y">
            <li v-for="d in recent.data.value" :key="d.id">
              <RouterLink :to="nav.doc(d.slug)" class="flex items-center gap-3 px-5 py-3 transition hover:bg-muted/40">
                <FileText class="size-4 text-muted-foreground" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ d.title }}</span>
                  <span class="block text-xs text-muted-foreground">{{ d.typeName }}<template v-if="d.ownerName"> · {{ d.ownerName }}</template></span>
                </span>
                <Badge v-if="d.reviewOverdue" variant="destructive" size="sm">{{ t('doc.reviewOverdue') }}</Badge>
                <Badge v-if="d.version" variant="outline" size="sm">v{{ d.version }}</Badge>
                <Badge v-else variant="warning" size="sm">{{ t('doc.neverPublished') }}</Badge>
                <span class="hidden w-28 text-right text-xs text-muted-foreground sm:block"><Clock class="mr-1 inline size-3" />{{ relativeTime(d.updatedAt) }}</span>
              </RouterLink>
            </li>
          </ul>
          <EmptyState v-else compact :icon="FileText" :title="t('space.noDocs')" :description="canCreate ? t('space.noDocsDescEditor') : t('space.noDocsDesc')">
            <Button v-if="canCreate" @click="ui.openNewDoc(space.id)"><Plus />{{ t('newDoc.title') }}</Button>
          </EmptyState>
        </Card>
      </section>
    </template>
  </div>
</template>
