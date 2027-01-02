<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import {
  ArrowDownUp, Upload, Download, FileUp, FileText, FileArchive, X, CheckCircle2, XCircle, Loader2, Clock, PackageOpen, ExternalLink, Link2,
} from 'lucide-vue-next';
import PageHeader from '@/components/layout/PageHeader.vue';
import { Card, Button, FormField, Select, Badge, Skeleton, EmptyState } from '@/components/ui';
import CollectionPicker from '@/components/collections/CollectionPicker.vue';
import { useApis, useSpaces, useDocumentTypes, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { uploadToPresigned, type JobRow } from '@/api';
import { formatBytes, formatDateTime, relativeTime } from '@/lib/format';
import { sleep } from '@/lib/utils';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const apis = useApis();
const nav = useTenantNav();
const router = useRouter();
const qc = useQueryClient();
const spaces = useSpaces();
const types = useDocumentTypes();
const ACCEPT = '.md,.markdown,.txt,.html,.htm,.docx,.pdf,.zip';
const EXT = ['md', 'markdown', 'txt', 'html', 'htm', 'docx', 'pdf', 'zip'];

// ───── jobs ─────
const jobsKey = computed(() => qk.jobs(apis.slug.value));
const jobs = useQuery({
  queryKey: jobsKey,
  queryFn: () => apis.admin().jobs(),
  refetchInterval: (q) => ((q.state.data as JobRow[] | undefined)?.some((j) => j.status === 'queued' || j.status === 'running') ? 2000 : false),
});
const visibleJobs = computed(() => (jobs.data.value ?? []).filter((j) => j.kind === 'import' || j.kind === 'export_tenant'));
const statusVariant = (s: string) => (s === 'done' ? 'success' : s === 'failed' ? 'destructive' : s === 'running' ? 'info' : 'secondary');

// ───── importação ─────
const files = ref<File[]>([]);
const spaceId = ref<string | null>(null);
const collectionId = ref<string | null>(null);
const typeId = ref<string | null>(null);
const dragging = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const spaceOptions = computed(() => (spaces.data.value ?? []).filter((s) => !s.archivedAt && s.level >= 2).map((s) => ({ value: s.id, label: s.name })));
const typeOptions = computed(() => (types.data.value ?? []).map((x) => ({ value: x.id, label: x.name })));
watch(spaceOptions, (o) => { if (!spaceId.value && o.length) spaceId.value = o[0].value; }, { immediate: true });
watch(typeOptions, (o) => { if (!typeId.value && o.length) typeId.value = o[0].value; }, { immediate: true });
const cols = useQuery({
  queryKey: computed(() => qk.collections(apis.slug.value, spaceId.value ?? '')),
  queryFn: () => apis.tenant().collections(spaceId.value!),
  enabled: computed(() => !!spaceId.value),
});
watch(spaceId, () => { collectionId.value = null; });

function addFiles(list: FileList | File[] | null | undefined) {
  for (const f of list ?? []) {
    const ext = f.name.toLowerCase().split('.').pop() ?? '';
    if (!EXT.includes(ext)) { toast.warning(t('admin.io.badFile', { name: f.name })); continue; }
    if (files.value.length >= 50) { toast.warning(t('admin.io.tooMany')); break; }
    if (!files.value.some((x) => x.name === f.name && x.size === f.size)) files.value.push(f);
  }
}
function onPick(e: Event) { const i = e.target as HTMLInputElement; addFiles(i.files); i.value = ''; }
function onDrop(e: DragEvent) { dragging.value = false; addFiles(e.dataTransfer?.files); }
const iconFor = (f: File) => (/\.zip$/i.test(f.name) ? FileArchive : FileText);

const importing = ref(false);
const progress = ref<Record<string, number>>({});
const current = ref<JobRow | null>(null);
async function startImport() {
  if (!files.value.length || !spaceId.value || !typeId.value) return;
  importing.value = true;
  current.value = null;
  progress.value = {};
  try {
    const uploaded: { key: string; filename: string }[] = [];
    for (const f of files.value) {
      const ct = f.type || 'application/octet-stream';
      const up = await apis.admin().createImportUpload(f.name, ct);
      await uploadToPresigned(up.uploadUrl, f, up.headers ?? { 'content-type': ct }, (p) => { progress.value = { ...progress.value, [f.name]: p }; });
      progress.value = { ...progress.value, [f.name]: 1 };
      uploaded.push({ key: up.key, filename: f.name });
    }
    const { jobId } = await apis.admin().startImport({ spaceId: spaceId.value, collectionId: collectionId.value, typeId: typeId.value, files: uploaded });
    files.value = [];
    qc.invalidateQueries({ queryKey: jobsKey.value });
    current.value = { id: jobId, status: 'queued', kind: 'import' };
    for (let i = 0; i < 200; i++) {
      await sleep(1500);
      const j = await apis.admin().job(jobId);
      current.value = j;
      if (j.status === 'done' || j.status === 'failed') break;
    }
    qc.invalidateQueries({ queryKey: jobsKey.value });
    qc.invalidateQueries({ queryKey: qk.trees(apis.slug.value) });
    qc.invalidateQueries({ queryKey: qk.spaces(apis.slug.value) });
    if (current.value?.status === 'done') toast.success(t('admin.io.importDone', { n: current.value.result?.created?.length ?? 0 }));
    else if (current.value?.status === 'failed') toast.error(new Error(current.value.error ?? t('admin.io.importFailed')));
  } catch (e) { toast.error(e); } finally { importing.value = false; }
}
/** jobs antigos (sem slug no resultado): resolve o slug pelo id */
async function openDoc(documentId: string) {
  try { const d = await apis.docs().get(documentId); router.push(d.published ? nav.doc(d.slug) : nav.edit(d.slug)); } catch (e) { toast.error(e); }
}

// ───── exportação ─────
const exporting = ref(false);
const exportJob = ref<JobRow | null>(null);
async function startExport() {
  exporting.value = true;
  exportJob.value = null;
  try {
    const { jobId } = await apis.admin().exportTenant();
    exportJob.value = { id: jobId, status: 'queued', kind: 'export_tenant' };
    qc.invalidateQueries({ queryKey: jobsKey.value });
    for (let i = 0; i < 400; i++) {
      await sleep(1500);
      const j = await apis.admin().job(jobId);
      exportJob.value = j;
      if (j.status === 'done' || j.status === 'failed') break;
    }
    qc.invalidateQueries({ queryKey: jobsKey.value });
    if (exportJob.value?.status === 'done') toast.success(t('admin.io.exportDone'));
    else if (exportJob.value?.status === 'failed') toast.error(new Error(exportJob.value.error ?? t('admin.io.exportFailed')));
  } catch (e) { toast.error(e); } finally { exporting.value = false; }
}
const links = ref<Record<string, string>>({});
async function getLink(j: JobRow) {
  try {
    const full = await apis.admin().job(j.id);
    if (full.downloadUrl) { links.value = { ...links.value, [j.id]: full.downloadUrl }; window.open(full.downloadUrl, '_blank', 'noopener'); }
    else toast.warning(t('admin.io.noFile'));
  } catch (e) { toast.error(e); }
}
</script>

<template>
  <div>
    <PageHeader :title="t('admin.sections.importExport')" :description="t('admin.desc.importExport')" :icon="ArrowDownUp" />

    <div class="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card :title="t('admin.io.importTitle')" :description="t('admin.io.importDesc')">
        <div class="grid grid-cols-[minmax(0,1fr)] gap-4 px-5 pb-5 pt-4">
          <button
            type="button"
            class="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition hover:border-primary/50 hover:bg-primary-soft/40"
            :class="dragging && 'border-primary bg-primary-soft/50'"
            @click="fileInput?.click()" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop"
          >
            <FileUp class="size-8 text-muted-foreground" />
            <span class="text-sm font-medium">{{ t('admin.io.drop') }}</span>
            <span class="text-xs text-muted-foreground">{{ t('admin.io.formats') }}</span>
          </button>
          <input ref="fileInput" type="file" multiple :accept="ACCEPT" class="hidden" @change="onPick" />

          <ul v-if="files.length" class="divide-y rounded-lg border">
            <li v-for="f in files" :key="f.name + f.size" class="flex items-center gap-3 px-3 py-2 text-sm">
              <component :is="iconFor(f)" class="size-4 shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1 truncate">{{ f.name }}</span>
              <span class="text-xs text-muted-foreground">{{ formatBytes(f.size) }}</span>
              <span v-if="progress[f.name] != null" class="w-10 text-right text-xs tabular-nums text-muted-foreground">{{ Math.round(progress[f.name] * 100) }}%</span>
              <Button v-else size="icon-xs" variant="ghost" :disabled="importing" :aria-label="t('common.remove')" @click="files = files.filter((x) => x !== f)"><X /></Button>
            </li>
          </ul>

          <div class="grid gap-4 md:grid-cols-3">
            <FormField v-slot="{ id }" :label="t('admin.io.space')" required>
              <Select :id="id" v-model="spaceId" :options="spaceOptions" :placeholder="t('admin.io.pickSpace')" />
            </FormField>
            <FormField v-slot="{ id }" :label="t('admin.io.collection')">
              <CollectionPicker :id="id" v-model="collectionId" :collections="cols.data.value ?? []" :min-level="0" :null-label="t('admin.io.root')" :search-placeholder="t('collectionPicker.search')" :empty-text="t('collectionPicker.empty')" />
            </FormField>
            <FormField v-slot="{ id }" :label="t('admin.io.type')" required>
              <Select :id="id" v-model="typeId" :options="typeOptions" />
            </FormField>
          </div>
          <p class="text-xs text-muted-foreground">{{ t('admin.io.draftsNote') }}</p>
          <div class="flex justify-end">
            <Button :loading="importing" :disabled="!files.length || !spaceId || !typeId" @click="startImport"><Upload />{{ t('admin.io.start', { n: files.length }) }}</Button>
          </div>

          <div v-if="current" class="rounded-xl border p-4">
            <div class="flex items-center gap-2 text-sm font-medium">
              <Loader2 v-if="current.status === 'queued' || current.status === 'running'" class="size-4 animate-spin text-primary" />
              <CheckCircle2 v-else-if="current.status === 'done'" class="size-4 text-emerald-600" />
              <XCircle v-else class="size-4 text-red-600" />
              {{ t(`admin.io.status.${current.status}`) }}
            </div>
            <div v-if="current.status === 'queued' || current.status === 'running'" class="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div class="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
            <template v-if="current.result">
              <p class="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">{{ t('admin.io.createdDocs', { n: current.result.created?.length ?? 0 }) }}</p>
              <ul v-if="current.result.created?.length" class="mt-1 divide-y rounded-lg border">
                <li v-for="c in current.result.created" :key="c.documentId" class="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <CheckCircle2 class="size-3.5 shrink-0 text-emerald-600" />
                  <RouterLink v-if="c.slug" :to="nav.doc(c.slug)" class="min-w-0 flex-1 truncate hover:text-primary hover:underline">{{ c.title }}</RouterLink>
                  <span v-else class="min-w-0 flex-1 truncate">{{ c.title }}</span>
                  <span class="max-w-[30%] shrink-0 truncate text-xs text-muted-foreground" :title="c.source">{{ c.source }}</span>
                  <Button v-if="c.slug" size="xs" variant="ghost" as-child><RouterLink :to="nav.doc(c.slug)"><ExternalLink />{{ t('admin.io.open') }}</RouterLink></Button>
                  <Button v-else size="xs" variant="ghost" @click="openDoc(c.documentId)"><ExternalLink />{{ t('admin.io.open') }}</Button>
                </li>
              </ul>
              <template v-if="current.result.errors?.length">
                <p class="mt-3 text-xs font-medium uppercase tracking-wide text-red-600">{{ t('admin.io.errors', { n: current.result.errors.length }) }}</p>
                <ul class="mt-1 divide-y rounded-lg border border-red-500/25">
                  <li v-for="(er, i) in current.result.errors" :key="i" class="px-3 py-1.5 text-sm"><span class="font-medium">{{ er.file }}</span> — <span class="text-muted-foreground">{{ er.error }}</span></li>
                </ul>
              </template>
            </template>
            <p v-if="current.error" class="mt-2 text-sm text-red-600">{{ current.error }}</p>
          </div>
        </div>
      </Card>

      <Card :title="t('admin.io.exportTitle')" :description="t('admin.io.exportDesc')" class="h-fit">
        <div class="grid gap-3 px-5 pb-5 pt-4">
          <ul class="grid gap-1 text-xs text-muted-foreground">
            <li>• {{ t('admin.io.exportIncl1') }}</li>
            <li>• {{ t('admin.io.exportIncl2') }}</li>
          </ul>
          <Button :loading="exporting" @click="startExport"><PackageOpen />{{ t('admin.io.exportStart') }}</Button>
          <div v-if="exportJob" class="rounded-lg border p-3 text-sm">
            <p class="flex items-center gap-2 font-medium">
              <Loader2 v-if="exportJob.status === 'queued' || exportJob.status === 'running'" class="size-4 animate-spin text-primary" />
              <CheckCircle2 v-else-if="exportJob.status === 'done'" class="size-4 text-emerald-600" />
              <XCircle v-else class="size-4 text-red-600" />
              {{ t(`admin.io.status.${exportJob.status}`) }}
            </p>
            <p v-if="exportJob.result?.documents != null" class="mt-1 text-xs text-muted-foreground">{{ t('admin.io.exportSummary', { n: exportJob.result.documents, size: formatBytes(exportJob.result.bytes) }) }}</p>
            <Button v-if="exportJob.downloadUrl" class="mt-3 w-full" as-child><a :href="exportJob.downloadUrl" target="_blank" rel="noopener"><Download />{{ t('admin.io.download') }}</a></Button>
            <p v-if="exportJob.downloadUrl" class="mt-1 text-center text-[11px] text-muted-foreground">{{ t('admin.io.linkExpires') }}</p>
          </div>
        </div>
      </Card>
    </div>

    <section class="mt-8">
      <h2 class="mb-3 text-sm font-semibold">{{ t('admin.io.history') }}</h2>
      <div v-if="jobs.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 3" :key="i" class="h-12" /></div>
      <Card v-else-if="!visibleJobs.length"><EmptyState compact :icon="Clock" :title="t('admin.io.noJobs')" /></Card>
      <ul v-else class="divide-y rounded-xl border bg-card">
        <li v-for="j in visibleJobs" :key="j.id" class="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
          <component :is="j.kind === 'import' ? Upload : Download" class="size-4 text-muted-foreground" />
          <span class="font-medium">{{ t(`admin.io.kinds.${j.kind}`) }}</span>
          <Badge :variant="statusVariant(j.status)" size="sm">{{ t(`admin.io.status.${j.status}`) }}</Badge>
          <span v-if="j.kind === 'import' && j.result" class="text-xs text-muted-foreground">{{ t('admin.io.importSummary', { ok: j.result.created?.length ?? 0, err: j.result.errors?.length ?? 0 }) }}</span>
          <span v-if="j.kind === 'export_tenant' && j.result?.documents != null" class="text-xs text-muted-foreground">{{ t('admin.io.exportSummary', { n: j.result.documents, size: formatBytes(j.result.bytes) }) }}</span>
          <span v-if="j.error" class="max-w-xs truncate text-xs text-red-600" :title="j.error">{{ j.error }}</span>
          <span class="ml-auto text-xs text-muted-foreground" :title="formatDateTime(j.createdAt)">{{ relativeTime(j.createdAt) }}</span>
          <Button v-if="j.kind === 'export_tenant' && j.status === 'done'" size="xs" variant="outline" @click="getLink(j)"><Link2 />{{ t('admin.io.download') }}</Button>
        </li>
      </ul>
    </section>
  </div>
</template>
