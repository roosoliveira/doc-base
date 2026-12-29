import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export type ThemeMode = 'light' | 'dark' | 'system';

export const useUiStore = defineStore('ui', () => {
  const theme = ref<ThemeMode>((localStorage.getItem('docbase.theme') as ThemeMode) || 'system');
  const sidebarOpen = ref(false); // drawer no mobile
  const commandOpen = ref(false);
  const newDoc = ref<{ open: boolean; spaceId?: string; collectionId?: string | null }>({ open: false });
  /** Espaço exibido na navegação lateral (definido pela página atual) */
  const currentSpaceId = ref<string | null>(null);
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const isDark = ref(false);
  function apply() {
    isDark.value = theme.value === 'dark' || (theme.value === 'system' && media.matches);
    document.documentElement.classList.toggle('dark', isDark.value);
  }
  media.addEventListener('change', apply);
  watch(theme, (v) => { localStorage.setItem('docbase.theme', v); apply(); }, { immediate: true });

  function toggleTheme() {
    theme.value = isDark.value ? 'light' : 'dark';
  }
  function openNewDoc(spaceId?: string, collectionId?: string | null) {
    newDoc.value = { open: true, spaceId, collectionId };
  }

  return { theme, isDark, toggleTheme, sidebarOpen, commandOpen, newDoc, openNewDoc, currentSpaceId };
});
