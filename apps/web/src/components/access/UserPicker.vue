<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { UserRound } from 'lucide-vue-next';
import { Combobox } from '@/components/ui';
import { useMembers } from '@/composables/useTenant';

/**
 * Seleciona Usuário(s) membros da Empresa. v-model = userId (ou userId[] com `multiple`).
 * `exclude` remove ids da lista.
 */
const props = defineProps<{ multiple?: boolean; placeholder?: string; disabled?: boolean; exclude?: string[]; id?: string; clearable?: boolean }>();
const model = defineModel<string | string[] | null | undefined>();
const { t } = useI18n();
const members = useMembers();
const options = computed(() => (members.data.value ?? [])
  .filter((m) => !props.exclude?.includes(m.userId))
  .map((m) => ({ value: m.userId, label: m.name, description: m.email, icon: UserRound })));
</script>

<template>
  <Combobox
    :id="id" v-model="model" :options="options" :multiple="multiple" :disabled="disabled" :clearable="clearable"
    :loading="members.isLoading.value" :placeholder="placeholder ?? t('access.pickUser')" :search-placeholder="t('access.searchPeople')" :empty-text="t('common.noResults')"
  />
</template>
