<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Button, Input, FormField } from '@/components/ui';
import { authClient, unwrapAuth } from '@/api';
import { useSessionStore } from '@/stores/session';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const redirect = computed(() => (typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'));
const lockedEmail = typeof route.query.email === 'string' ? route.query.email : '';
const name = ref('');
const email = ref(lockedEmail);
const password = ref('');
const loading = ref(false);
const error = ref<string | null>(null);
const pwError = computed(() => (password.value && password.value.length < 8 ? t('auth.signup.pwShort') : null));

async function submit() {
  if (pwError.value) return;
  error.value = null;
  loading.value = true;
  try {
    unwrapAuth(await authClient.signUp.email({ name: name.value.trim(), email: email.value.trim(), password: password.value }));
    await session.fetchMe(true);
    router.replace(redirect.value);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.signup.title') }}</h1>
    <p class="mt-1.5 text-sm text-muted-foreground">{{ t('auth.signup.subtitle') }}</p>
    <form class="mt-7 grid gap-4" @submit.prevent="submit">
      <FormField v-slot="{ id }" :label="t('auth.name')" required>
        <Input :id="id" v-model="name" autocomplete="name" required autofocus />
      </FormField>
      <FormField v-slot="{ id }" :label="t('auth.email')" required :hint="lockedEmail ? t('auth.signup.inviteEmail') : undefined">
        <Input :id="id" v-model="email" type="email" autocomplete="email" required :readonly="!!lockedEmail" :class="lockedEmail ? 'bg-muted' : ''" />
      </FormField>
      <FormField v-slot="{ id }" :label="t('auth.password')" :error="pwError" :hint="t('auth.signup.pwHint')" required>
        <Input :id="id" v-model="password" type="password" autocomplete="new-password" required :invalid="!!pwError" />
      </FormField>
      <p v-if="error" class="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{{ error }}</p>
      <Button type="submit" size="lg" :loading="loading">{{ t('auth.signup.submit') }}</Button>
    </form>
    <p class="mt-8 text-center text-sm text-muted-foreground">
      {{ t('auth.signup.haveAccount') }}
      <RouterLink :to="{ name: 'login', query: route.query }" class="font-medium text-primary hover:underline">{{ t('auth.login.link') }}</RouterLink>
    </p>
  </div>
</template>
