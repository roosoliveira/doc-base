import { VueRenderer } from '@tiptap/vue-3';
import type { SuggestionProps, SuggestionKeyDownProps } from '@tiptap/suggestion';
import SuggestionList from './SuggestionList.vue';

/** Renderer genérico (posicionamento fixo no cursor) para extensões baseadas em @tiptap/suggestion */
export function listRenderer(extra: () => Record<string, unknown> = () => ({})) {
  return () => {
    let renderer: VueRenderer | null = null;
    let host: HTMLDivElement | null = null;
    const place = (props: SuggestionProps) => {
      const rect = props.clientRect?.();
      if (!rect || !host) return;
      const h = host.offsetHeight || 320;
      const below = rect.bottom + 6;
      const top = below + h > window.innerHeight - 8 ? Math.max(8, rect.top - h - 6) : below;
      host.style.top = `${top}px`;
      host.style.left = `${Math.min(rect.left, window.innerWidth - 300)}px`;
    };
    return {
      onStart(props: SuggestionProps) {
        renderer = new VueRenderer(SuggestionList, { props: { ...props, ...extra() }, editor: props.editor });
        host = document.createElement('div');
        host.style.position = 'fixed';
        host.style.zIndex = '70';
        if (renderer.element) host.appendChild(renderer.element);
        document.body.appendChild(host);
        requestAnimationFrame(() => place(props));
      },
      onUpdate(props: SuggestionProps) {
        renderer?.updateProps({ ...props, ...extra() });
        place(props);
      },
      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === 'Escape') { host?.remove(); return true; }
        return (renderer?.ref as { onKeyDown?: (p: SuggestionKeyDownProps) => boolean } | undefined)?.onKeyDown?.(props) ?? false;
      },
      onExit() {
        host?.remove();
        renderer?.destroy();
        host = null;
        renderer = null;
      },
    };
  };
}
