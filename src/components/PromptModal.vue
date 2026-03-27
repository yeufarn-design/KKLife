<script setup lang="ts">
import { ref } from 'vue';
import { t } from '../i18n';

const props = defineProps<{
  title: string;
  placeholder?: string;
}>();

const emit = defineEmits(['close', 'confirm']);
const inputValue = ref('');

const handleConfirm = () => {
  emit('confirm', inputValue.value);
  inputValue.value = '';
};
</script>

<template>
  <div class="fixed inset-0 z-[110] flex items-center justify-center p-4">
    <div @click="$emit('close')" class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"></div>
    <div class="bg-white rounded-2xl p-6 max-w-xs w-full relative z-10 shadow-xl scale-up-center border-t-4 border-amber-500">
      <h3 class="font-black text-slate-800 mb-4">{{ title }}</h3>
      <input v-model="inputValue" 
             :placeholder="placeholder"
             class="w-full border-2 border-slate-100 rounded-xl p-3 text-sm font-black outline-blue-500 mb-6 bg-slate-50"
             @keyup.enter="handleConfirm">
      <div class="flex gap-2">
        <button @click="$emit('close')" class="flex-1 py-3 bg-slate-100 rounded-xl font-black text-slate-400">{{ t.cancel }}</button>
        <button @click="handleConfirm" class="flex-1 py-3 bg-amber-500 rounded-xl font-black text-blue-900 shadow-lg shadow-amber-100">{{ t.ok }}</button>
      </div>
    </div>
  </div>
</template>
