<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useQuery } from '@tanstack/vue-query';
import { MailOpen, AlertCircle } from 'lucide-vue-next';
import { Button, Skeleton, Badge } from '@/components/ui';
import { meApi, isApiError } from '@/api';
import { useSessionStore } from '@/stores/session';
import { toast } from '@/lib/toast';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const token = computed(() => String(route.params.token));
const inv = useQuery({ queryKey: ['invitation', token], queryFn: () => meApi.peekInvitation(token.value), retry: false });
const accepting = ref(false);
const wrongUser = computed(() => !!session.user && !!inv.data.value && session.user.email.toLowerCase() !== inv.data.value.email.toLowerCase());
const back = computed(() => route.fullPath);

async function accept() {
  accepting.value = true;
  try {
    const r = await meApi.acceptInvitation(token.value);
    await session.fetchMe(true);
    toast.success(t('auth.invite.accepted', { name: inv.data.value?.tenantName }));
    router.replace({ name: 'home', params: { tenant: r.tenantSlug } });
  } catch (e) {
    toast.error(e);
  } finally {
    accepting.value = false;
  }
}
async function switchAccount() {
  await session.signOut();
  router.push({ name: 'login', query: { redirect: back.value, email: inv.data.value?.email } });
}
</script>

<template>
  <div>
    <div v-if="inv.isLoading.value" class="grid gap-3"><Skeleton class="h-8 w-2/3" /><Skeleton class="h-4 w-full" /><Skeleton class="h-32 w-full" /></div>
    <div v-else-if="inv.isError.value" class="rounded-xl border bg-card p-6 text-center">
      <AlertCircle class="mx-auto mb-3 size-8 text-destructive" />
      <h1 class="font-semibold">{{ t('auth.invite.invalid') }}</h1>
      <p class="mt-1 text-sm text-muted-foreground">{{ isApiError(inv.error.value) ? inv.error.value.message : '' }}</p>
      <Button variant="link" @click="router.push('/')">{{ t('common.goHome') }}</Button>
    </div>
    <div v-else-if="inv.data.value">
      <div class="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary-soft"><MailOpen class="size-6 text-primary" /></div>
      <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.invite.title', { name: inv.data.value.tenantName }) }}</h1>
      <p class="mt-2 text-sm text-muted-foreground">
        {{ t('auth.invite.subtitle', { email: inv.data.value.email }) }}
        <Badge variant="primary" class="ml-1">{{ t(`roles.tenant.${inv.data.value.role}`) }}</Badge>
      </p>
      <div class="mt-8 grid gap-3">
        <template v-if="!session.user">
          <Button size="lg" @click="router.push({ name: 'signup', query: { redirect: back, email: inv.data.value.email } })">{{ t('auth.invite.createAccount') }}</Button>
          <Button size="lg" variant="outline" @click="router.push({ name: 'login', query: { redirect: back, email: inv.data.value.email } })">{{ t('auth.invite.haveAccount') }}</Button>
        </template>
        <template v-else-if="wrongUser">
          <p class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">{{ t('auth.invite.wrongUser', { current: session.user.email, email: inv.data.value.email }) }}</p>
          <Button size="lg" variant="outline" @click="switchAccount">{{ t('auth.invite.switchAccount') }}</Button>
        </template>
        <Button v-else size="lg" :loading="accepting" @click="accept">{{ t('auth.invite.accept') }}</Button>
      </div>
    </div>
  </div>
</template>
