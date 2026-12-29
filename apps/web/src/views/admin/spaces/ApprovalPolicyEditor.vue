<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { Plus, Trash2, ArrowUp, ArrowDown, GitPullRequestArrow, Info, Unlock, Lock } from 'lucide-vue-next';
import UserPicker from '@/components/access/UserPicker.vue';
import { Button, Input, FormField, Combobox, Badge, Skeleton } from '@/components/ui';
import { useApis, useGroups, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { ApprovalStep } from '@/api';

/**
 * Política de aprovação multi-etapas (D16) de um Espaço ou Coleção.
 * Sem política própria: Coleção herda do Espaço; Espaço usa o padrão (1 etapa, 1 aprovação de qualquer Aprovador).
 */
const props = defineProps<{ resourceType: 'space' | 'collection'; resourceId: string }>();
const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();
const groups = useGroups();
const key = computed(() => qk.policy(apis.slug.value, props.resourceType, props.resourceId));
const q = useQuery({ queryKey: key, queryFn: () => apis.admin().policy(props.resourceType, props.resourceId) });

const steps = ref<ApprovalStep[]>([]);
const custom = ref(false);
const original = ref('');
const snapshot = () => JSON.stringify(custom.value ? steps.value : null);
watch(() => q.data.value, (d) => {
  if (!d) return;
  custom.value = !!d.steps;
  steps.value = (d.steps ?? []).map((s) => ({ ...s, userIds: [...s.userIds], groupIds: [...s.groupIds] }));
  original.value = snapshot();
}, { immediate: true });
const dirty = computed(() => snapshot() !== original.value);
const groupOptions = computed(() => (groups.data.value ?? []).map((g) => ({ value: g.id, label: g.name, description: t('access.groupMembers', { n: g.memberCount }) })));

const newStep = (i: number): ApprovalStep => ({ name: t('admin.policy.stepDefault', { n: i }), userIds: [], groupIds: [], minApprovals: 1 });
function customize() {
  custom.value = true;
  if (!steps.value.length) steps.value = [newStep(1)];
}
function addStep() { steps.value.push(newStep(steps.value.length + 1)); }
function removeStep(i: number) { steps.value.splice(i, 1); if (!steps.value.length) custom.value = false; }
function move(i: number, d: -1 | 1) {
  const j = i + d;
  if (j < 0 || j >= steps.value.length) return;
  const [s] = steps.value.splice(i, 1);
  steps.value.splice(j, 0, s);
}
const errors = computed(() => steps.value.map((s) => {
  if (!s.name.trim()) return t('admin.policy.errName');
  if (!Number.isInteger(s.minApprovals) || s.minApprovals < 1 || s.minApprovals > 20) return t('admin.policy.errMin');
  return null;
}));
const valid = computed(() => !custom.value || (steps.value.length > 0 && errors.value.every((e) => !e)));

const saving = ref(false);
async function save() {
  if (!valid.value) return;
  saving.value = true;
  try {
    const payload = custom.value ? steps.value.map((s) => ({ ...s, name: s.name.trim(), minApprovals: Number(s.minApprovals) })) : null;
    const r = await apis.admin().setPolicy(props.resourceType, props.resourceId, payload);
    qc.setQueryData(key.value, r);
    toast.success(t('admin.policy.saved'));
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
function discard() {
  const d = q.data.value;
  custom.value = !!d?.steps;
  steps.value = (d?.steps ?? []).map((s) => ({ ...s, userIds: [...s.userIds], groupIds: [...s.groupIds] }));
}
async function useInherited() {
  custom.value = false;
  steps.value = [];
}
defineExpose({ dirty, save });
</script>

<template>
  <div class="grid gap-4">
    <div v-if="q.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 2" :key="i" class="h-24" /></div>
    <template v-else>
      <div class="flex gap-3 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 text-sm">
        <Info class="mt-0.5 size-4 shrink-0 text-sky-600" />
        <div>
          <p class="font-medium">{{ t('admin.policy.howTitle') }}</p>
          <p class="mt-0.5 text-muted-foreground">{{ resourceType === 'space' ? t('admin.policy.howSpace') : t('admin.policy.howCollection') }}</p>
        </div>
      </div>

      <div v-if="!custom" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div class="flex items-center gap-3">
          <Badge variant="success"><Unlock />{{ resourceType === 'space' ? t('admin.policy.usingDefault') : t('admin.policy.inheriting') }}</Badge>
          <span class="text-sm text-muted-foreground">{{ resourceType === 'space' ? t('admin.policy.defaultDesc') : t('admin.policy.inheritDesc') }}</span>
        </div>
        <Button variant="outline" size="sm" @click="customize"><GitPullRequestArrow />{{ t('admin.policy.customize') }}</Button>
      </div>

      <template v-else>
        <div class="flex items-center gap-2">
          <Badge variant="warning"><Lock />{{ t('admin.policy.customCount', { n: steps.length }) }}</Badge>
          <Button variant="link" size="xs" @click="useInherited">{{ resourceType === 'space' ? t('admin.policy.backToDefault') : t('admin.policy.backToInherit') }}</Button>
        </div>
        <ol class="grid gap-3">
          <li v-for="(s, i) in steps" :key="i" class="rounded-xl border bg-card p-4">
            <div class="mb-3 flex items-center gap-2">
              <span class="flex size-6 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{{ i + 1 }}</span>
              <Input v-model="s.name" maxlength="80" class="h-8 max-w-xs font-medium" :aria-label="t('admin.policy.stepName')" :invalid="!s.name.trim()" />
              <div class="ml-auto flex gap-1">
                <Button size="icon-xs" variant="ghost" :disabled="i === 0" :aria-label="t('admin.common.moveUp')" @click="move(i, -1)"><ArrowUp /></Button>
                <Button size="icon-xs" variant="ghost" :disabled="i === steps.length - 1" :aria-label="t('admin.common.moveDown')" @click="move(i, 1)"><ArrowDown /></Button>
                <Button size="icon-xs" variant="ghost" :aria-label="t('common.remove')" @click="removeStep(i)"><Trash2 /></Button>
              </div>
            </div>
            <div class="grid gap-3 md:grid-cols-[1fr_1fr_140px]">
              <FormField v-slot="{ id }" :label="t('admin.policy.users')">
                <UserPicker :id="id" v-model="s.userIds" multiple :placeholder="t('admin.policy.anyone')" />
              </FormField>
              <FormField v-slot="{ id }" :label="t('admin.policy.groups')">
                <Combobox :id="id" v-model="s.groupIds" multiple :options="groupOptions" :placeholder="t('admin.policy.noGroups')" />
              </FormField>
              <FormField v-slot="{ id }" :label="t('admin.policy.minApprovals')" :error="errors[i]">
                <Input :id="id" v-model.number="s.minApprovals" type="number" min="1" max="20" />
              </FormField>
            </div>
            <p class="mt-2 text-xs text-muted-foreground">{{ !s.userIds.length && !s.groupIds.length ? t('admin.policy.anyApproverHint') : t('admin.policy.listedHint') }}</p>
          </li>
        </ol>
        <div><Button variant="outline" size="sm" :disabled="steps.length >= 10" @click="addStep"><Plus />{{ t('admin.policy.addStep') }}</Button></div>
      </template>

      <div class="flex items-center justify-end gap-2 border-t pt-4">
        <Button variant="ghost" :disabled="!dirty" @click="discard">{{ t('common.discard') }}</Button>
        <Button :loading="saving" :disabled="!dirty || !valid" @click="save">{{ t('common.save') }}</Button>
      </div>
    </template>
  </div>
</template>
