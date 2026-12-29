<script setup lang="ts">
const dark = ref(false);
onMounted(() => {
  dark.value = document.documentElement.classList.contains('dark');
});
function toggle() {
  dark.value = !dark.value;
  document.documentElement.classList.toggle('dark', dark.value);
  try {
    localStorage.setItem('docbase-theme', dark.value ? 'dark' : 'light');
  } catch {}
}
</script>

<template>
  <button
    type="button"
    class="icon-btn"
    :aria-label="dark ? 'Usar tema claro' : 'Usar tema escuro'"
    :title="dark ? 'Tema claro' : 'Tema escuro'"
    @click="toggle"
  >
    <AppIcon :name="dark ? 'sun' : 'moon'" :size="18" />
  </button>
</template>
