<script setup lang="ts">
import { t } from '../i18n';

const props = defineProps<{
  title: string;
  message: string;
  type?: 'info' | 'error' | 'success';
}>();

defineEmits(['close']);
</script>

<template>
  <div class="fixed inset-0 z-[110] flex items-center justify-center p-4">
    <div @click="$emit('close')" class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"></div>
    <div class="bg-white rounded-2xl p-6 max-w-xs w-full relative z-10 shadow-xl scale-up-center border-t-4"
         :class="type === 'error' ? 'border-rose-500' : (type === 'success' ? 'border-emerald-500' : 'border-blue-500')">
      <div class="flex items-center gap-3 mb-4">
        <i v-if="type === 'error'" class="fa-solid fa-circle-exclamation text-rose-500 text-xl"></i>
        <i v-else-if="type === 'success'" class="fa-solid fa-circle-check text-emerald-500 text-xl"></i>
        <i v-else class="fa-solid fa-circle-info text-blue-500 text-xl"></i>
        <h3 class="font-black text-slate-800">{{ title }}</h3>
      </div>
      <p class="text-slate-600 text-sm mb-6 leading-relaxed">{{ message }}</p>
      <button @click="$emit('close')" 
              class="w-full py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-black text-slate-600 transition">
        {{ t.gotIt }}
      </button>
    </div>
  </div>
</template>
