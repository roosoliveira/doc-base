import type { Component } from 'vue';
import {
  ListChecks, Megaphone, Scale, CircleHelp, ShieldCheck, BookA, FileText, BookOpen, ClipboardList, FileCode, Lightbulb, Handshake, GraduationCap, Workflow, Folder, Briefcase, Headset, Gavel, Heart, Rocket, Wrench,
} from 'lucide-vue-next';

/** Ícones (lucide, kebab-case) aceitos para Tipos de Documento e Espaços */
export const TYPE_ICONS: Record<string, Component> = {
  'list-checks': ListChecks, megaphone: Megaphone, scale: Scale, 'circle-help': CircleHelp, 'shield-check': ShieldCheck, 'book-a': BookA,
  'file-text': FileText, 'book-open': BookOpen, 'clipboard-list': ClipboardList, 'file-code': FileCode, lightbulb: Lightbulb, handshake: Handshake,
  'graduation-cap': GraduationCap, workflow: Workflow, folder: Folder, briefcase: Briefcase, headset: Headset, gavel: Gavel, heart: Heart, rocket: Rocket, wrench: Wrench,
};
export const DEFAULT_TYPE_ICON = FileText;
