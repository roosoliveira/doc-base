<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Button, Input, FormField } from '@/components/ui';
import { authClient, unwrapAuth } from '@/api';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''));
const tokenError = computed(() => (route.query.error ? t('auth.reset.invalid') : !token.value ? t('auth.reset.missing') : null));
const password = ref('');
const confirmPw = ref('');
const loading = ref(false);
const error = ref<string | null>(null);
const mismatch = computed(() => (confirmPw.value && confirmPw.value !== password.value ? t('auth.reset.mismatch') : null));

async function submit() {
  if (mismatch.value || password.value.length < 8) return;
  loading.value = true;
  error.value = null;
  try {
    unwrapAuth(await authClient.resetPassword({ newPassword: password.value, token: token.value }));
    toast.success(t('auth.reset.done'));
    router.replace({ name: 'login' });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.reset.title') }}</h1>
    <p class="mt-1.5 text-sm text-muted-foreground">{{ t('auth.reset.subtitle') }}</p>
    <div v-if="tokenError" class="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      {{ tokenError }}
      <RouterLink :to="{ name: 'forgot' }" class="mt-2 block font-medium underline">{{ t('auth.reset.again') }}</RouterLink>
    </div>
    <form v-else class="mt-7 grid gap-4" @submit.prevent="submit">
      <FormField v-slot="{ id }" :label="t('auth.newPassword')" :hint="t('auth.signup.pwHint')" required>
        <Input :id="id" v-model="password" type="password" autocomplete="new-password" required minlength="8" autofocus />
      </FormField>
      <FormField v-slot="{ id }" :label="t('auth.confirmPassword')" :error="mismatch" required>
        <Input :id="id" v-model="confirmPw" type="password" autocomplete="new-password" required :invalid="!!mismatch" />
      </FormField>
      <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>
      <Button type="submit" size="lg" :loading="loading">{{ t('auth.reset.submit') }}</Button>
    </form>
  </div>
</template>
