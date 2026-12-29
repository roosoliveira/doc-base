import type { Component } from 'vue';

export interface Option<V extends string = string> {
  value: V;
  label: string;
  description?: string;
  icon?: Component;
  disabled?: boolean;
  /** agrupamento opcional (Combobox) */
  group?: string;
}

export interface Column<R = any> {
  key: string;
  label: string;
  class?: string;
  headerClass?: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  /** valor para ordenar/buscar quando a coluna não é um campo simples */
  accessor?: (row: R) => unknown;
  width?: string;
}
