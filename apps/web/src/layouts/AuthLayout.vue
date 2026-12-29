<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ShieldCheck, Sparkles, GitPullRequestArrow } from 'lucide-vue-next';
import DocBaseLogo from '@/components/layout/DocBaseLogo.vue';
import ThemeToggle from '@/components/layout/ThemeToggle.vue';

const { t } = useI18n();
</script>

<template>
  <div class="relative flex min-h-dvh">
    <aside class="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden border-r bg-sidebar p-10 lg:flex">
      <div class="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-primary/20 blur-3xl" />
      <div class="pointer-events-none absolute -bottom-32 right-0 size-96 rounded-full bg-fuchsia-500/10 blur-3xl" />
      <DocBaseLogo with-text class="relative" />
      <div class="relative">
        <h2 class="text-3xl font-semibold leading-tight tracking-tight">{{ t('auth.hero.title') }}</h2>
        <p class="mt-3 max-w-md text-muted-foreground">{{ t('auth.hero.subtitle') }}</p>
        <ul class="mt-8 grid gap-4 text-sm">
          <li class="flex items-start gap-3"><span class="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background shadow-xs"><GitPullRequestArrow class="size-4 text-primary" /></span><span><b class="font-medium">{{ t('auth.hero.f1') }}</b><br /><span class="text-muted-foreground">{{ t('auth.hero.f1d') }}</span></span></li>
          <li class="flex items-start gap-3"><span class="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background shadow-xs"><Sparkles class="size-4 text-primary" /></span><span><b class="font-medium">{{ t('auth.hero.f2') }}</b><br /><span class="text-muted-foreground">{{ t('auth.hero.f2d') }}</span></span></li>
          <li class="flex items-start gap-3"><span class="flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background shadow-xs"><ShieldCheck class="size-4 text-primary" /></span><span><b class="font-medium">{{ t('auth.hero.f3') }}</b><br /><span class="text-muted-foreground">{{ t('auth.hero.f3d') }}</span></span></li>
        </ul>
      </div>
      <p class="relative text-xs text-muted-foreground">© DocBase</p>
    </aside>
    <main class="flex flex-1 flex-col">
      <div class="flex items-center justify-between p-4">
        <DocBaseLogo with-text class="lg:invisible" />
        <ThemeToggle />
      </div>
      <div class="flex flex-1 items-start justify-center px-4 pb-16 pt-[6vh]">
        <div class="w-full max-w-md animate-in-fade"><RouterView /></div>
      </div>
    </main>
  </div>
</template>
