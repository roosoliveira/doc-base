<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Dialog } from '@/components/ui';
import AccessRulesEditor from '@/components/access/AccessRulesEditor.vue';

defineProps<{ documentId: string; title: string }>();
const open = defineModel<boolean>('open', { default: false });
const { t } = useI18n();
</script>

<template>
  <Dialog v-model:open="open" size="lg" :title="t('doc.permissions.title')" :description="t('doc.permissions.desc', { title })">
    <AccessRulesEditor v-if="open" resource-type="document" :resource-id="documentId" @saved="open = false" />
  </Dialog>
</template>
