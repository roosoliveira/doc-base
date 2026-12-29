<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { KeyRound, Lock, Send, CheckCircle2 } from 'lucide-vue-next';
import { Card, Button, Dialog, Textarea, FormField, Skeleton, EmptyState } from '@/components/ui';
import PageHeader from '@/components/layout/PageHeader.vue';
import SpaceIcon from '@/components/layout/SpaceIcon.vue';
import { useApis } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { RequestableSpace } from '@/api';

const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const list = useQuery({ queryKey: ['t', apis.slug, 'requestable'], queryFn: () => apis.tenant().requestableSpaces() });
const target = ref<RequestableSpace | null>(null);
const open = ref(false);
const message = ref('');
const sending = ref(false);
const sent = ref<Set<string>>(new Set());

function ask(s: RequestableSpace) { target.value = s; message.value = ''; open.value = true; }
async function send() {
  if (!target.value) return;
  sending.value = true;
  try {
    await apis.tenant().requestAccess(target.value.id, message.value.trim() || undefined);
    sent.value = new Set([...sent.value, target.value.id]);
    toast.success(t('access.requestSent'), t('access.requestSentDesc'));
    open.value = false;
    qc.invalidateQueries({ queryKey: ['t', apis.slug.value, 'pending'] });
  } catch (e) { toast.error(e); } finally { sending.value = false; }
}
</script>

<template>
  <div class="mx-auto w-full max-w-4xl px-4 py-8 md:px-8">
    <PageHeader :title="t('access.requestTitle')" :description="t('access.requestDesc')" :icon="KeyRound" />
    <div v-if="list.isLoading.value" class="grid gap-3 sm:grid-cols-2"><Skeleton v-for="i in 4" :key="i" class="h-20 rounded-xl" /></div>
    <div v-else-if="list.data.value?.length" class="grid gap-3 sm:grid-cols-2">
      <Card v-for="s in list.data.value" :key="s.id" padded>
        <div class="flex items-center gap-3">
          <SpaceIcon :icon="s.icon" :name="s.name" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">{{ s.name }}</p>
            <p class="flex items-center gap-1 text-xs text-muted-foreground"><Lock class="size-3" />{{ t('access.noAccess') }}</p>
          </div>
          <Button v-if="sent.has(s.id)" size="sm" variant="ghost" disabled><CheckCircle2 class="text-success" />{{ t('access.requested') }}</Button>
          <Button v-else size="sm" variant="outline" @click="ask(s)">{{ t('access.request') }}</Button>
        </div>
      </Card>
    </div>
    <Card v-else><EmptyState :icon="CheckCircle2" :title="t('access.allSpaces')" :description="t('access.allSpacesDesc')" /></Card>

    <Dialog v-model:open="open" :title="t('access.dialogTitle', { name: target?.name })" :description="t('access.dialogDesc')">
      <FormField v-slot="{ id }" :label="t('access.message')" :hint="t('access.messageHint')">
        <Textarea :id="id" v-model="message" :rows="3" />
      </FormField>
      <template #footer>
        <Button variant="ghost" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button :loading="sending" @click="send"><Send />{{ t('access.send') }}</Button>
      </template>
    </Dialog>
  </div>
</template>
