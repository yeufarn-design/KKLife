<script setup lang="ts">
import { t } from '../i18n';

const props = defineProps<{
  title: string;
  message: string;
}>();

defineEmits(['close', 'confirm']);
</script>

<template>
  <div class="fixed inset-0 z-[110] flex items-center justify-center p-4">
    <div @click="$emit('close')" class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"></div>
    <div class="bg-white rounded-2xl p-6 max-w-xs w-full relative z-10 shadow-xl scale-up-center border-t-4 border-amber-500">
      <div class="flex items-center gap-3 mb-4">
        <i class="fa-solid fa-circle-question text-amber-500 text-xl"></i>
        <h3 class="font-black text-slate-800">{{ title }}</h3>
      </div>
      <p class="text-slate-600 text-sm mb-6 leading-relaxed">{{ message }}</p>
      <div class="flex gap-2">
        <button @click="$emit('close')" class="flex-1 py-3 bg-slate-100 rounded-xl font-black text-slate-400 transition">{{ t.cancel }}</button>
        <button @click="$emit('confirm')" class="flex-1 py-3 bg-amber-500 rounded-xl font-black text-blue-900 shadow-lg shadow-amber-100 transition">{{ t.ok }}</button>
      </div>
    </div>
  </div>
</template>
