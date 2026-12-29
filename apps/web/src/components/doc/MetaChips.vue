<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Users, Gauge, Hash, Languages } from 'lucide-vue-next';
import { Badge, Tooltip } from '@/components/ui';
import DocTypeIcon from './DocTypeIcon.vue';
import type { DocMetadata } from '@/api';

defineProps<{ type?: { name: string; icon: string | null } | null; version?: number | null; metadata?: DocMetadata | null; language?: string; showLanguage?: boolean }>();
const { t } = useI18n();
const CRIT: Record<string, 'secondary' | 'info' | 'warning' | 'destructive'> = { low: 'secondary', medium: 'info', high: 'warning', critical: 'destructive' };
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <Badge v-if="type" variant="primary"><DocTypeIcon :icon="type.icon" />{{ type.name }}</Badge>
    <Tooltip v-if="version" :content="t('doc.publishedVersion')"><Badge variant="outline" class="font-mono">v{{ version }}</Badge></Tooltip>
    <Badge v-if="showLanguage && language" variant="secondary"><Languages />{{ language }}</Badge>
    <Tooltip v-if="metadata?.audience" :content="t('meta.audience')"><Badge variant="secondary"><Users />{{ t(`meta.audiences.${metadata.audience}`) }}</Badge></Tooltip>
    <Tooltip v-if="metadata?.criticality" :content="t('meta.criticality')"><Badge :variant="CRIT[metadata.criticality]"><Gauge />{{ t(`meta.criticalities.${metadata.criticality}`) }}</Badge></Tooltip>
    <Badge v-for="tag in metadata?.tags ?? []" :key="tag" variant="outline" class="text-muted-foreground"><Hash />{{ tag }}</Badge>
    <slot />
  </div>
</template>
