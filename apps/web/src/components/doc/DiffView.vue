<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowRight, Equal } from 'lucide-vue-next';
import { Badge } from '@/components/ui';
import type { DiffResult, DocMetadata } from '@/api';

/** Diff linha a linha (Markdown derivado) + mudanças de título e metadados */
const props = defineProps<{ diff: DiffResult; collapseSame?: boolean }>();
const { t } = useI18n();

type Line = { type: 'added' | 'removed' | 'same' | 'gap'; text: string; n?: number };
const lines = computed<Line[]>(() => {
  const out: Line[] = [];
  for (const h of props.diff.hunks) {
    const ls = h.value.replace(/\n$/, '').split('\n');
    if (h.type === 'same' && props.collapseSame !== false && ls.length > 6) {
      ls.slice(0, 3).forEach((text) => out.push({ type: 'same', text }));
      out.push({ type: 'gap', text: '', n: ls.length - 6 });
      ls.slice(-3).forEach((text) => out.push({ type: 'same', text }));
    } else ls.forEach((text) => out.push({ type: h.type, text }));
  }
  return out;
});
const stats = computed(() => ({
  added: props.diff.hunks.filter((h) => h.type === 'added').reduce((n, h) => n + h.value.replace(/\n$/, '').split('\n').length, 0),
  removed: props.diff.hunks.filter((h) => h.type === 'removed').reduce((n, h) => n + h.value.replace(/\n$/, '').split('\n').length, 0),
}));
const noChanges = computed(() => !stats.value.added && !stats.value.removed && !props.diff.titleChanged && !props.diff.metadataChanged);

function metaRows(a: DocMetadata = {}, b: DocMetadata = {}) {
  const rows: { label: string; from: string; to: string }[] = [];
  const fmt = (v: unknown) => (v == null || v === '' ? '—' : Array.isArray(v) ? v.join(', ') || '—' : typeof v === 'boolean' ? (v ? t('common.yes') : t('common.no')) : String(v));
  const cmp = (label: string, x: unknown, y: unknown) => { if (JSON.stringify(x ?? null) !== JSON.stringify(y ?? null)) rows.push({ label, from: fmt(x), to: fmt(y) }); };
  cmp(t('meta.tags'), a.tags, b.tags);
  cmp(t('meta.audience'), a.audience && t(`meta.audiences.${a.audience}`), b.audience && t(`meta.audiences.${b.audience}`));
  cmp(t('meta.criticality'), a.criticality && t(`meta.criticalities.${a.criticality}`), b.criticality && t(`meta.criticalities.${b.criticality}`));
  const keys = new Set([...Object.keys(a.custom ?? {}), ...Object.keys(b.custom ?? {})]);
  keys.forEach((k) => cmp(k, a.custom?.[k], b.custom?.[k]));
  return rows;
}
const meta = computed(() => metaRows(props.diff.metadata.from, props.diff.metadata.to));
</script>

<template>
  <div class="grid gap-4">
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <Badge variant="success">+{{ stats.added }}</Badge>
      <Badge variant="destructive">−{{ stats.removed }}</Badge>
      <span class="text-muted-foreground">{{ t('diff.lines') }}</span>
    </div>
    <div v-if="diff.titleChanged" class="rounded-xl border bg-card p-4 text-sm">
      <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('diff.title') }}</p>
      <p class="flex flex-wrap items-center gap-2"><span class="rounded bg-red-500/10 px-1.5 text-red-700 line-through dark:text-red-400">{{ diff.from.title }}</span><ArrowRight class="size-3.5" /><span class="rounded bg-emerald-500/10 px-1.5 text-emerald-700 dark:text-emerald-400">{{ diff.to.title }}</span></p>
    </div>
    <div v-if="meta.length" class="rounded-xl border bg-card p-4 text-sm">
      <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('diff.metadata') }}</p>
      <dl class="grid gap-1.5">
        <div v-for="r in meta" :key="r.label" class="grid grid-cols-[140px_1fr] gap-2">
          <dt class="text-muted-foreground">{{ r.label }}</dt>
          <dd class="flex flex-wrap items-center gap-2"><span class="text-red-700 line-through dark:text-red-400">{{ r.from }}</span><ArrowRight class="size-3" /><span class="text-emerald-700 dark:text-emerald-400">{{ r.to }}</span></dd>
        </div>
      </dl>
    </div>
    <div v-if="noChanges" class="flex items-center gap-2 rounded-xl border border-dashed p-6 text-sm text-muted-foreground"><Equal class="size-4" />{{ t('diff.none') }}</div>
    <div v-else class="overflow-hidden rounded-xl border bg-card py-2">
      <template v-for="(l, i) in lines" :key="i">
        <div v-if="l.type === 'gap'" class="my-1 border-y border-dashed bg-muted/40 px-8 py-1 text-xs text-muted-foreground">⋯ {{ t('diff.hidden', { n: l.n }) }}</div>
        <div v-else :class="['diff-line', `diff-line--${l.type}`]">{{ l.text || ' ' }}</div>
      </template>
    </div>
  </div>
</template>
