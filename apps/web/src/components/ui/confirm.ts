import { reactive } from 'vue';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  /** Exige digitar este texto para confirmar (ações irreversíveis) */
  typeToConfirm?: string;
}

export const confirmState = reactive<{ open: boolean; options: ConfirmOptions | null; resolve: ((v: boolean) => void) | null }>({ open: false, options: null, resolve: null });

/** Confirmação programática: `if (await confirm({ title: '...' })) ...` — exige <ConfirmDialog /> montado em App.vue */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  confirmState.resolve?.(false);
  return new Promise((resolve) => {
    confirmState.options = options;
    confirmState.resolve = resolve;
    confirmState.open = true;
  });
}
