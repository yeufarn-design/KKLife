<script setup lang="ts">
defineProps<{
  modal: {
    show: boolean;
    type: string;
    target: any;
    index: number | null;
    data: any;
  }
}>();

defineEmits(['close', 'confirm']);
</script>

<template>
  <div class="fixed inset-0 z-[100] flex items-center justify-center p-4">
    <div @click="$emit('close')" class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"></div>
    <div class="bg-white rounded-[2.5rem] p-8 max-w-sm w-full relative z-10 shadow-2xl scale-up-center">
      <div class="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6">
        <i class="fa-solid fa-trash-can text-3xl text-rose-500"></i>
      </div>
      <h3 class="text-xl font-black text-slate-800 text-center mb-2">確定要刪除嗎？</h3>
      <p class="text-slate-400 text-sm text-center mb-8 px-4">
        您即將刪除：<span class="text-rose-500 font-bold">
          {{ modal.type === 'tutor' ? '老師資料' : (modal.type === 'session' ? '此堂課程' : (modal.type === 'pen' ? '藥品記錄' : '此筆記錄')) }}
        </span><br>一旦刪除，資料將無法找回。
      </p>
      <div class="flex gap-3">
        <button @click="$emit('close')" class="flex-1 py-4 bg-slate-100 rounded-2xl font-black text-slate-500">取消</button>
        <button @click="$emit('confirm')" class="flex-1 py-4 bg-rose-500 rounded-2xl font-black text-white shadow-lg shadow-rose-200">確定刪除</button>
      </div>
    </div>
  </div>
</template>
