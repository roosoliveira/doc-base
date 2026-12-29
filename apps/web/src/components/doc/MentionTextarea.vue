<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { AtSign } from 'lucide-vue-next';
import { Avatar } from '@/components/ui';
import { useMembers } from '@/composables/useTenant';
import { cn } from '@/lib/utils';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();

/**
 * Textarea com @menções de usuários. Exibe "@Nome" e emite o corpo no formato da API: `@[Nome](user:ID)`.
 */
const props = defineProps<{ id?: string; rows?: number; placeholder?: string; class?: string; disabled?: boolean; autofocus?: boolean }>();
const model = defineModel<string>({ default: '' });
const emit = defineEmits<{ submit: [] }>();
const members = useMembers();
const el = ref<HTMLTextAreaElement | null>(null);
const display = ref('');
const known = ref<Record<string, string>>({}); // nome → id

const encode = (text: string) => {
  let out = text;
  const names = Object.keys(known.value).sort((a, b) => b.length - a.length);
  for (const n of names) out = out.split(`@${n}`).join(`@[${n}](user:${known.value[n]})`);
  return out;
};
const decode = (body: string) => body.replace(/@\[([^\]]+)\]\(user:([^)]+)\)/g, (_m, name, id) => { known.value[name] = id; return `@${name}`; });
watch(model, (v) => { if (encode(display.value) !== v) display.value = decode(v ?? ''); }, { immediate: true });
watch(display, (v) => { model.value = encode(v); });

const query = ref<string | null>(null);
const highlighted = ref(0);
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const options = computed(() => (query.value === null ? [] : (members.data.value ?? []).filter((m) => norm(m.name).includes(norm(query.value!)) || norm(m.email).includes(norm(query.value!))).slice(0, 6)));

function detect() {
  const ta = el.value;
  if (!ta) return;
  const before = display.value.slice(0, ta.selectionStart ?? 0);
  const m = before.match(/(?:^|\s)@([\p{L}\p{N}._-]{0,30})$/u);
  query.value = m ? m[1] : null;
  highlighted.value = 0;
}
async function pick(m: { userId: string; name: string }) {
  const ta = el.value;
  if (!ta) return;
  const pos = ta.selectionStart ?? display.value.length;
  const before = display.value.slice(0, pos).replace(/@([\p{L}\p{N}._-]{0,30})$/u, `@${m.name} `);
  known.value[m.name] = m.userId;
  display.value = before + display.value.slice(pos);
  query.value = null;
  await nextTick();
  ta.focus();
  ta.setSelectionRange(before.length, before.length);
}
function onKey(e: KeyboardEvent) {
  if (options.value.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); highlighted.value = (highlighted.value + 1) % options.value.length; return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); highlighted.value = (highlighted.value - 1 + options.value.length) % options.value.length; return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options.value[highlighted.value]); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); query.value = null; return; }
  }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); emit('submit'); }
}
function onBlur() { setTimeout(() => { query.value = null; }, 150); }
defineExpose({ focus: () => el.value?.focus() });
</script>

<template>
  <div class="relative">
    <textarea
      :id="id" ref="el" v-model="display" :rows="rows ?? 3" :placeholder="placeholder" :disabled="disabled" :autofocus="autofocus"
      :class="cn('flex w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground/80 focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/40', props.class)"
      role="combobox" :aria-expanded="options.length > 0" aria-autocomplete="list"
      @input="detect" @click="detect" @keydown="onKey" @blur="onBlur"
    />
    <ul v-if="options.length" class="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border bg-popover p-1 shadow-lg animate-in-fade" role="listbox">
      <li
        v-for="(m, i) in options" :key="m.userId" role="option" :aria-selected="i === highlighted"
        :class="cn('flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm', i === highlighted && 'bg-accent')"
        @mousedown.prevent="pick(m)" @mouseenter="highlighted = i"
      >
        <Avatar :name="m.name" size="xs" /><span class="flex-1 truncate">{{ m.name }}</span><span class="truncate text-xs text-muted-foreground">{{ m.email }}</span>
      </li>
    </ul>
    <p class="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><AtSign class="size-3" />{{ t('comments.mentionHint') }}</p>
  </div>
</template>
