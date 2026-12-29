<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuery } from '@tanstack/vue-query';
import { UserRound, UsersRound, Bot } from 'lucide-vue-next';
import { Combobox } from '@/components/ui';
import { useMembers, useGroups, useApis, qk } from '@/composables/useTenant';
import type { PrincipalType } from '@/api';

/**
 * Escolhe um principal (Usuário, Grupo e — opcionalmente — Conta de Serviço).
 * Emite `pick` com { principalType, principalId, principalName } e limpa a seleção.
 */
const props = withDefaults(defineProps<{ types?: PrincipalType[]; exclude?: string[]; placeholder?: string; disabled?: boolean }>(), { types: () => ['user', 'group'] });
const emit = defineEmits<{ pick: [p: { principalType: PrincipalType; principalId: string; principalName: string }] }>();
const { t } = useI18n();
const apis = useApis();
const members = useMembers();
const groups = useGroups(computed(() => props.types.includes('group')));
const sas = useQuery({
  queryKey: computed(() => qk.serviceAccounts(apis.slug.value)),
  queryFn: () => apis.tenant().serviceAccounts(),
  enabled: computed(() => props.types.includes('service_account')),
});
const value = ref<string | null>(null);

const options = computed(() => {
  const out: { value: string; label: string; description?: string; icon: any; group: string }[] = [];
  if (props.types.includes('group')) for (const g of groups.data.value ?? []) out.push({ value: `group:${g.id}`, label: g.name, description: t('access.groupMembers', { n: g.memberCount }), icon: UsersRound, group: t('access.groups') });
  if (props.types.includes('user')) for (const m of members.data.value ?? []) out.push({ value: `user:${m.userId}`, label: m.name, description: m.email, icon: UserRound, group: t('access.people') });
  if (props.types.includes('service_account')) for (const s of sas.data.value ?? []) out.push({ value: `service_account:${s.id}`, label: s.name, description: s.description ?? undefined, icon: Bot, group: t('access.serviceAccounts') });
  return out.filter((o) => !props.exclude?.includes(o.value));
});

function onChange(v: string | string[] | null | undefined) {
  if (!v || Array.isArray(v)) return;
  const [type, ...rest] = v.split(':');
  const id = rest.join(':');
  const opt = options.value.find((o) => o.value === v);
  emit('pick', { principalType: type as PrincipalType, principalId: id, principalName: opt?.label ?? id });
  value.value = null;
}
</script>

<template>
  <Combobox
    :model-value="value" :options="options" :disabled="disabled" :loading="members.isLoading.value || groups.isLoading.value"
    :placeholder="placeholder ?? t('access.addPrincipal')" :search-placeholder="t('access.searchPrincipals')" :empty-text="t('common.noResults')"
    @update:model-value="onChange"
  />
</template>
