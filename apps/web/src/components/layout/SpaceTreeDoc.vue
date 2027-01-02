<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Tooltip } from '@/components/ui';
import DocTypeIcon from '@/components/doc/DocTypeIcon.vue';
import type { TreeDoc } from '@/api';
import { useTenantNav } from '@/composables/useTenantNav';
import { cn } from '@/lib/utils';

defineProps<{ doc: TreeDoc; active: boolean }>();
const { t } = useI18n();
const nav = useTenantNav();
const overdue = (d: TreeDoc) => !!d.reviewDueAt && new Date(d.reviewDueAt) < new Date();
</script>

<template>
  <RouterLink :to="nav.doc(doc.slug)" :class="cn('tree-item', active && 'tree-item--active')">
    <DocTypeIcon :icon="doc.typeIcon" class="text-muted-foreground" />
    <span :class="cn('flex-1 truncate', !doc.published && 'italic text-muted-foreground')">{{ doc.title }}</span>
    <Tooltip v-if="overdue(doc)" :content="t('doc.reviewOverdue')"><span class="size-1.5 rounded-full bg-red-500" /></Tooltip>
    <Tooltip v-else-if="doc.hasDraft && doc.level >= 2" :content="doc.published ? t('doc.draftInProgress') : t('doc.neverPublished')"><span class="size-1.5 rounded-full bg-amber-500" /></Tooltip>
  </RouterLink>
</template>
