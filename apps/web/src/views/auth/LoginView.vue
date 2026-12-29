<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Mail, KeyRound, MailCheck } from 'lucide-vue-next';
import { Button, Input, FormField, Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui';
import { authClient, unwrapAuth } from '@/api';
import { useSessionStore } from '@/stores/session';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();

const redirect = computed(() => (typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'));
const email = ref(typeof route.query.email === 'string' ? route.query.email : '');
const password = ref('');
const mode = ref<'password' | 'magic'>('password');
const loading = ref(false);
const error = ref<string | null>(null);
const magicSent = ref(false);

async function submitPassword() {
  error.value = null;
  loading.value = true;
  try {
    unwrapAuth(await authClient.signIn.email({ email: email.value.trim(), password: password.value }));
    await session.fetchMe(true);
    router.replace(redirect.value);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
async function submitMagic() {
  error.value = null;
  loading.value = true;
  try {
    unwrapAuth(await authClient.signIn.magicLink({ email: email.value.trim(), callbackURL: `${location.origin}${redirect.value}` }));
    magicSent.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.login.title') }}</h1>
    <p class="mt-1.5 text-sm text-muted-foreground">{{ t('auth.login.subtitle') }}</p>

    <div v-if="magicSent" class="mt-8 rounded-xl border bg-card p-6 text-center shadow-xs">
      <div class="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-primary-soft"><MailCheck class="size-5 text-primary" /></div>
      <h2 class="font-semibold">{{ t('auth.magic.sentTitle') }}</h2>
      <p class="mt-1 text-sm text-muted-foreground">{{ t('auth.magic.sentDesc', { email }) }}</p>
      <Button variant="link" class="mt-3" @click="magicSent = false">{{ t('auth.magic.useAnother') }}</Button>
    </div>

    <Tabs v-else v-model="mode" class="mt-7">
      <TabsList class="grid w-full grid-cols-2">
        <TabsTrigger value="password"><KeyRound />{{ t('auth.login.withPassword') }}</TabsTrigger>
        <TabsTrigger value="magic"><Mail />{{ t('auth.login.withMagic') }}</TabsTrigger>
      </TabsList>
      <TabsContent value="password">
        <form class="grid gap-4" @submit.prevent="submitPassword">
          <FormField v-slot="{ id }" :label="t('auth.email')" required>
            <Input :id="id" v-model="email" type="email" autocomplete="email" required autofocus placeholder="voce@empresa.com" />
          </FormField>
          <FormField v-slot="{ id }" :label="t('auth.password')" required>
            <Input :id="id" v-model="password" type="password" autocomplete="current-password" required />
          </FormField>
          <div class="-mt-2 text-right">
            <RouterLink :to="{ name: 'forgot', query: { email } }" class="text-xs font-medium text-primary hover:underline">{{ t('auth.login.forgot') }}</RouterLink>
          </div>
          <p v-if="error" class="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{{ error }}</p>
          <Button type="submit" size="lg" :loading="loading">{{ t('auth.login.submit') }}</Button>
        </form>
      </TabsContent>
      <TabsContent value="magic">
        <form class="grid gap-4" @submit.prevent="submitMagic">
          <FormField v-slot="{ id }" :label="t('auth.email')" :hint="t('auth.magic.hint')" required>
            <Input :id="id" v-model="email" type="email" autocomplete="email" required placeholder="voce@empresa.com" />
          </FormField>
          <p v-if="error" class="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{{ error }}</p>
          <Button type="submit" size="lg" :loading="loading"><Mail />{{ t('auth.magic.send') }}</Button>
        </form>
      </TabsContent>
    </Tabs>

    <p class="mt-8 text-center text-sm text-muted-foreground">
      {{ t('auth.login.noAccount') }}
      <RouterLink :to="{ name: 'signup', query: route.query }" class="font-medium text-primary hover:underline">{{ t('auth.signup.link') }}</RouterLink>
    </p>
  </div>
</template>
