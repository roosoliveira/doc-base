<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MailCheck, ArrowLeft } from 'lucide-vue-next';
import { Button, Input, FormField } from '@/components/ui';
import { authClient, unwrapAuth } from '@/api';

const { t } = useI18n();
const route = useRoute();
const email = ref(typeof route.query.email === 'string' ? route.query.email : '');
const loading = ref(false);
const sent = ref(false);
const error = ref<string | null>(null);

async function submit() {
  loading.value = true;
  error.value = null;
  try {
    unwrapAuth(await authClient.requestPasswordReset({ email: email.value.trim(), redirectTo: `${location.origin}/redefinir-senha` }));
    sent.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div>
    <RouterLink :to="{ name: 'login' }" class="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft class="size-4" />{{ t('auth.backToLogin') }}</RouterLink>
    <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.forgot.title') }}</h1>
    <p class="mt-1.5 text-sm text-muted-foreground">{{ t('auth.forgot.subtitle') }}</p>
    <div v-if="sent" class="mt-8 rounded-xl border bg-card p-6 text-center shadow-xs">
      <div class="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-primary-soft"><MailCheck class="size-5 text-primary" /></div>
      <p class="text-sm text-muted-foreground">{{ t('auth.forgot.sent', { email }) }}</p>
    </div>
    <form v-else class="mt-7 grid gap-4" @submit.prevent="submit">
      <FormField v-slot="{ id }" :label="t('auth.email')" required>
        <Input :id="id" v-model="email" type="email" autocomplete="email" required autofocus />
      </FormField>
      <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
      <Button type="submit" size="lg" :loading="loading">{{ t('auth.forgot.submit') }}</Button>
    </form>
  </div>
</template>
