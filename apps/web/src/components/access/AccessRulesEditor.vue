<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery, useQueryClient } from '@tanstack/vue-query';
import { UserRound, UsersRound, Bot, Trash2, ShieldCheck, Info, Lock, Unlock } from 'lucide-vue-next';
import { Button, Select, Skeleton, Badge, EmptyState } from '@/components/ui';
import PrincipalPicker from './PrincipalPicker.vue';
import { useApis, qk } from '@/composables/useTenant';
import { toast } from '@/lib/toast';
import type { AccessRule, SpaceRole, PrincipalType } from '@/api';

/**
 * Editor de Regras de Acesso de um Espaço, Coleção ou Documento (Admins).
 * Em Coleção/Documento: lista vazia = herda do nível acima; regras restringem, nunca ampliam.
 * Emite `saved` após salvar. Use `hideSave` + ref.save() para controlar externamente.
 */
const props = defineProps<{ resourceType: 'space' | 'collection' | 'document'; resourceId: string; hideSave?: boolean }>();
const emit = defineEmits<{ saved: []; dirty: [v: boolean] }>();
const { t } = useI18n();
const apis = useApis();
const qc = useQueryClient();

const q = useQuery({
  queryKey: computed(() => qk.access(apis.slug.value, props.resourceType, props.resourceId)),
  queryFn: () => apis.tenant().accessRules(props.resourceType, props.resourceId),
});
const rules = ref<AccessRule[]>([]);
const original = ref('[]');
watch(() => q.data.value, (d) => {
  rules.value = (d?.rules ?? []).map((r) => ({ ...r }));
  original.value = JSON.stringify(rules.value.map(({ principalType, principalId, role }) => ({ principalType, principalId, role })));
}, { immediate: true });
const dirty = computed(() => JSON.stringify(rules.value.map(({ principalType, principalId, role }) => ({ principalType, principalId, role }))) !== original.value);
watch(dirty, (v) => emit('dirty', v));
const inherits = computed(() => props.resourceType !== 'space' && !rules.value.length);
const types = computed<PrincipalType[]>(() => (props.resourceType === 'space' ? ['user', 'group'] : ['user', 'group', 'service_account']));
const exclude = computed(() => rules.value.map((r) => `${r.principalType}:${r.principalId}`));
const roleOptions = computed(() => (['reader', 'editor', 'approver'] as SpaceRole[]).map((r) => ({ value: r, label: t(`roles.space.${r}`), description: t(`roles.spaceDesc.${r}`) })));
const ICONS = { user: UserRound, group: UsersRound, service_account: Bot };

function add(p: { principalType: PrincipalType; principalId: string; principalName: string }) {
  rules.value.push({ ...p, role: 'reader' });
}
function remove(i: number) { rules.value.splice(i, 1); }
function discard() { rules.value = (q.data.value?.rules ?? []).map((r) => ({ ...r })); }
const saving = ref(false);
async function save() {
  saving.value = true;
  try {
    await apis.tenant().setAccessRules(props.resourceType, props.resourceId, rules.value);
    toast.success(t('access.saved'));
    await qc.invalidateQueries({ queryKey: qk.access(apis.slug.value, props.resourceType, props.resourceId) });
    qc.invalidateQueries({ queryKey: qk.spaces(apis.slug.value) });
    qc.invalidateQueries({ queryKey: qk.trees(apis.slug.value) });
    emit('saved');
  } catch (e) { toast.error(e); } finally { saving.value = false; }
}
defineExpose({ save, dirty });
</script>

<template>
  <div class="grid gap-4">
    <div v-if="resourceType !== 'space'" class="flex gap-3 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 text-sm">
      <Info class="mt-0.5 size-4 shrink-0 text-sky-600" />
      <div>
        <p class="font-medium">{{ t('access.inheritTitle') }}</p>
        <p class="mt-0.5 text-muted-foreground">{{ t('access.inheritDesc') }}</p>
      </div>
    </div>

    <div v-if="q.isLoading.value" class="grid gap-2"><Skeleton v-for="i in 3" :key="i" class="h-12" /></div>
    <template v-else>
      <div class="flex items-center gap-2">
        <Badge v-if="inherits" variant="success"><Unlock />{{ t('access.inheriting') }}</Badge>
        <Badge v-else-if="resourceType !== 'space'" variant="warning"><Lock />{{ t('access.restricted', { n: rules.length }) }}</Badge>
      </div>
      <ul v-if="rules.length" class="divide-y rounded-xl border bg-card">
        <li v-for="(r, i) in rules" :key="`${r.principalType}:${r.principalId}`" class="flex items-center gap-3 px-4 py-2.5">
          <span class="flex size-8 items-center justify-center rounded-full bg-muted"><component :is="ICONS[r.principalType]" class="size-4 text-muted-foreground" /></span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ r.principalName ?? r.principalId }}</p>
            <p class="text-xs text-muted-foreground">{{ t(`access.principal.${r.principalType}`) }}</p>
          </div>
          <Select v-model="r.role" :options="roleOptions" size="sm" class="w-36" />
          <Button variant="ghost" size="icon-sm" :aria-label="t('common.remove')" @click="remove(i)"><Trash2 /></Button>
        </li>
      </ul>
      <EmptyState v-else compact :icon="ShieldCheck" :title="resourceType === 'space' ? t('access.noRulesSpace') : t('access.noRules')" :description="resourceType === 'space' ? t('access.noRulesSpaceDesc') : t('access.noRulesDesc')" class="rounded-xl border border-dashed" />
      <PrincipalPicker :types="types" :exclude="exclude" @pick="add" />
      <div v-if="!hideSave" class="flex justify-end gap-2">
        <Button v-if="dirty" variant="ghost" @click="discard">{{ t('common.discard') }}</Button>
        <Button :disabled="!dirty" :loading="saving" @click="save">{{ t('access.save') }}</Button>
      </div>
    </template>
  </div>
</template>
