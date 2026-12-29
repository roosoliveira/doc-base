<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { GitPullRequestArrow, Sparkles, Check, X, FileDiff, Eye, Pencil, ArrowLeft, MessageSquare, FilePlus2, Info } from 'lucide-vue-next';
import { Button, Badge, Card, Skeleton, EmptyState, Tooltip, Dialog, Textarea, FormField, Tabs, TabsList, TabsTrigger, TabsContent, Avatar } from '@/components/ui';
import Breadcrumbs from '@/components/doc/Breadcrumbs.vue';
import ReviewSteps from '@/components/doc/ReviewSteps.vue';
import DecisionsTimeline from '@/components/doc/DecisionsTimeline.vue';
import DiffView from '@/components/doc/DiffView.vue';
import DocContent from '@/components/doc/DocContent.vue';
import CommentsPanel from '@/components/editor/CommentsPanel.vue';
import { useCurrentDocument, useInvalidateDoc } from '@/composables/useDocument';
import { useApis, useMembers, qk } from '@/composables/useTenant';
import { useTenantNav } from '@/composables/useTenantNav';
import { useUiStore } from '@/stores/ui';
import { relativeTime } from '@/lib/format';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const router = useRouter();
const apis = useApis();
const nav = useTenantNav();
const ui = useUiStore();
const members = useMembers();
const invalidate = useInvalidateDoc();
const { query, doc, lang } = useCurrentDocument();
watch(doc, (d) => { if (d) ui.currentSpaceId = d.spaceId; }, { immediate: true });

const language = computed(() => doc.value?.language);
const review = useQuery({
  queryKey: computed(() => qk.review(apis.slug.value, doc.value?.id ?? '', language.value)),
  queryFn: () => apis.docs().review(doc.value!.id, language.value),
  enabled: computed(() => !!doc.value && doc.value.level >= 2),
});
const r = computed(() => (review.data.value && review.data.value.state !== 'none' ? review.data.value : null));
const inReview = computed(() => r.value?.state === 'in_review');
const publishedId = computed(() => doc.value?.published?.id);

const diff = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'diff', doc.value?.id, publishedId.value, r.value?.versionId]),
  queryFn: () => apis.docs().diff(doc.value!.id, publishedId.value!, r.value!.versionId),
  enabled: computed(() => !!publishedId.value && !!r.value?.versionId),
});
const view = ref<'diff' | 'preview'>('diff');
watch(publishedId, (p) => { if (!p) view.value = 'preview'; }, { immediate: true });
const preview = useQuery({
  queryKey: computed(() => ['t', apis.slug.value, 'version', r.value?.versionId]),
  queryFn: () => apis.docs().version(doc.value!.id, r.value!.versionId),
  enabled: computed(() => !!r.value?.versionId && view.value === 'preview'),
});
const submitter = computed(() => members.data.value?.find((m) => m.userId === (r.value && 'submittedBy' in r.value ? r.value.submittedBy : null)));

const dialog = ref<'approve' | 'reject' | null>(null);
const comment = ref('');
const deciding = ref(false);
function openDecision(kind: 'approve' | 'reject') { comment.value = ''; dialog.value = kind; }
async function decide() {
  if (!doc.value || !dialog.value) return;
  if (dialog.value === 'reject' && !comment.value.trim()) return;
  deciding.value = true;
  try {
    const res = await apis.docs().decide(doc.value.id, dialog.value, comment.value.trim() || undefined, language.value);
    invalidate(doc.value.id);
    dialog.value = null;
    if (res.outcome === 'published') {
      toast.success(t('review.outcome.published', { n: res.number }));
      router.push(nav.doc(doc.value.slug, lang.value));
    } else if (res.outcome === 'next_step') toast.success(t('review.outcome.nextStep'));
    else if (res.outcome === 'waiting') toast.success(t('review.outcome.waiting'));
    else toast.info(t('review.outcome.rejected'));
    review.refetch();
  } catch (e) { toast.error(e); } finally { deciding.value = false; }
}
</script>

<template>
  <div class="mx-auto w-full max-w-7xl px-4 py-8 md:px-8">
    <div v-if="query.isLoading.value || review.isLoading.value" class="grid gap-4"><Skeleton class="h-6 w-64" /><Skeleton class="h-10 w-2/3" /><Skeleton class="h-28" /><Skeleton class="h-96" /></div>
    <EmptyState v-else-if="query.isError.value || review.isError.value" :icon="GitPullRequestArrow" :title="t('common.error')" :description="((query.error.value || review.error.value) as Error)?.message" />
    <template v-else-if="doc">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs :space="doc.space" :collection="doc.collection" :current="doc.title" :current-to="doc.published ? nav.doc(doc.slug, lang) : undefined" />
        <Button variant="ghost" size="sm" as-child><RouterLink :to="doc.published ? nav.doc(doc.slug, lang) : nav.edit(doc.slug, lang)"><ArrowLeft />{{ t('common.back') }}</RouterLink></Button>
      </div>

      <EmptyState v-if="!inReview" class="mt-10" :icon="GitPullRequestArrow" :title="t('review.noneTitle')" :description="t('review.noneDesc')">
        <Button v-if="doc.canEdit" as-child><RouterLink :to="nav.edit(doc.slug, lang)"><Pencil />{{ t('doc.openEditor') }}</RouterLink></Button>
      </EmptyState>

      <template v-else-if="r">
        <header class="mt-5">
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="info"><GitPullRequestArrow />{{ t('states.in_review') }}</Badge>
            <Badge v-if="r.aiProposed" variant="ai"><Sparkles />{{ t('review.aiProposed') }}</Badge>
            <Badge v-if="r.round > 1" variant="outline">{{ t('review.round', { n: r.round }) }}</Badge>
            <Badge v-if="!doc.published" variant="warning"><FilePlus2 />{{ t('review.firstVersion') }}</Badge>
          </div>
          <h1 class="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">{{ doc.draft?.title ?? doc.title }}</h1>
          <p class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Avatar v-if="submitter" :name="submitter.name" size="xs" />
            <span>{{ t('review.submittedBy', { name: submitter?.name ?? '—', when: relativeTime(r.submittedAt) }) }}</span>
          </p>
        </header>

        <Card class="mt-6" :padded="false">
          <div class="grid gap-5 p-5">
            <div v-if="r.changeNote">
              <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t('review.changeNote') }}</p>
              <p class="mt-1.5 whitespace-pre-line text-[15px]">{{ r.changeNote }}</p>
            </div>
            <ReviewSteps :steps="r.steps" />
          </div>
        </Card>

        <div class="mt-6 grid gap-6 xl:grid-cols-[1fr_340px]">
          <section class="min-w-0">
            <Tabs v-model="view">
              <TabsList>
                <TabsTrigger value="diff" :disabled="!doc.published"><FileDiff />{{ t('review.changes') }}</TabsTrigger>
                <TabsTrigger value="preview"><Eye />{{ t('review.preview') }}</TabsTrigger>
              </TabsList>
              <TabsContent value="diff">
                <div v-if="diff.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 8" :key="i" class="h-5" /></div>
                <DiffView v-else-if="diff.data.value" :diff="diff.data.value" />
                <p v-else-if="diff.isError.value" class="text-sm text-destructive">{{ (diff.error.value as Error).message }}</p>
              </TabsContent>
              <TabsContent value="preview">
                <Card class="px-6 py-8 md:px-10">
                  <div v-if="preview.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 8" :key="i" class="h-4" /></div>
                  <template v-else-if="preview.data.value">
                    <h1 class="mb-6 text-3xl font-bold tracking-tight">{{ preview.data.value.title }}</h1>
                    <DocContent :content="preview.data.value.contentJson" :tenant="apis.slug.value" />
                  </template>
                </Card>
              </TabsContent>
            </Tabs>
          </section>

          <aside class="grid content-start gap-6">
            <Card padded :title="t('review.decision')">
              <div class="grid gap-2">
                <Tooltip :content="r.canDecide ? null : r.cannotDecideReason">
                  <span class="grid"><Button variant="success" :disabled="!r.canDecide" @click="openDecision('approve')"><Check />{{ t('review.approve') }}</Button></span>
                </Tooltip>
                <Tooltip :content="r.canDecide ? null : r.cannotDecideReason">
                  <span class="grid"><Button variant="destructive-outline" :disabled="!r.canDecide" @click="openDecision('reject')"><X />{{ t('review.reject') }}</Button></span>
                </Tooltip>
                <p v-if="!r.canDecide && r.cannotDecideReason" class="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground"><Info class="mt-px size-3.5 shrink-0" />{{ r.cannotDecideReason }}</p>
              </div>
            </Card>
            <Card padded :title="t('review.timeline')">
              <DecisionsTimeline :decisions="r.decisions" :submitted-at="r.submittedAt" :steps="r.steps" />
            </Card>
            <Card v-if="doc.level >= 2" padded :title="t('editor.tabs.comments')">
              <template #actions><MessageSquare class="size-4 text-muted-foreground" /></template>
              <CommentsPanel :document-id="doc.id" :language="language" />
            </Card>
          </aside>
        </div>
      </template>

      <Dialog :open="!!dialog" :title="dialog === 'approve' ? t('review.approveTitle') : t('review.rejectTitle')" :description="dialog === 'approve' ? t('review.approveDesc') : t('review.rejectDesc')" @update:open="(o: boolean) => { if (!o) dialog = null; }">
        <FormField v-slot="{ id }" :label="t('review.comment')" :required="dialog === 'reject'" :hint="dialog === 'reject' ? t('review.rejectHint') : t('review.optional')">
          <Textarea :id="id" v-model="comment" :rows="4" autofocus />
        </FormField>
        <template #footer>
          <Button variant="ghost" @click="dialog = null">{{ t('common.cancel') }}</Button>
          <Button v-if="dialog === 'approve'" variant="success" :loading="deciding" @click="decide"><Check />{{ t('review.approve') }}</Button>
          <Button v-else variant="destructive" :loading="deciding" :disabled="!comment.trim()" @click="decide"><X />{{ t('review.reject') }}</Button>
        </template>
      </Dialog>
    </template>
  </div>
</template>
