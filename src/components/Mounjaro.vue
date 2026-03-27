<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { t } from '../i18n';

const props = defineProps<{ data: any }>();
const emit = defineEmits(['open-delete', 'export-module', 'show-alert']);

watch(() => props.data?.pens, (newPens) => {
  if (!newPens || !Array.isArray(newPens)) return;
  const today = new Date().toLocaleDateString('sv');
  newPens.forEach((pen: any) => {
    if (pen && pen.status === 'active' && pen.form) {
      if (pen.form.date !== today) {
        pen.form.date = today;
        const nonTodayRecords = pen.records?.filter((r: any) => r.date !== today) || [];
        if (nonTodayRecords.length > 0) {
          const sortedNonToday = [...nonTodayRecords].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id - a.id);
          pen.form.side = sortedNonToday[0].side === t.value.left ? t.value.right : t.value.left;
        } else {
          pen.form.side = t.value.left;
        }
      }
    }
  });
}, { immediate: true });

const newPenNote = ref('');
const newPenDose = ref(2.5);
const newPenPrice = ref(13000);

const colorOptions = computed(() => [
  { label: t.value.defaultWhite, value: 'bg-white' },
  { label: t.value.lakeBlue, value: 'bg-blue-50' },
  { label: t.value.creamYellow, value: 'bg-amber-50' },
  { label: t.value.mintGreen, value: 'bg-emerald-50' },
  { label: t.value.lilacPurple, value: 'bg-purple-50' }
]);

const getPenTotal = (pen: any) => {
  let mg = 0, cc = 0, residualCc = 0;
  pen.records?.forEach((r: any) => {
    mg += (r.mg || 0);
    if (r.isResidual) residualCc += (r.cc || 0); else cc += (r.cc || 0);
  });
  return { mg, cc, residualCc };
};

const calculateDose = (amount: number, unit: string, dose_mg: number) => {
  const c = dose_mg / 0.6;
  if (!amount || amount <= 0) return { mg: 0, cc: 0 };
  let mg = (unit === 'mg') ? amount : (unit === 'cc' ? amount * c : (unit === 'click' || unit === '格' ? amount * 0.01 * c : 0));
  return { mg, cc: mg / c };
};

const addPen = () => {
  props.data.pens.unshift({
    id: Date.now(),
    dose_mg: Number(newPenDose.value),
    price: Number(newPenPrice.value),
    note: newPenNote.value.trim(),
    status: 'active',
    isExpanded: true,
    records: [],
    form: {
      date: new Date().toLocaleDateString('sv'),
      side: t.value.left,
      user: props.data.users[0]?.name || '',
      amount: '',
      unit: 'mg',
      isResidual: false,
      note: ''
    }
  });
  newPenNote.value = '';
};

const addInjection = (pen: any) => {
  const res = calculateDose(Number(pen.form.amount), pen.form.unit, pen.dose_mg);
  if (res.mg <= 0) {
    emit('show-alert', t.value.prompt, t.value.pleaseEnterDose, 'error');
    return;
  }
  const today = new Date().toLocaleDateString('sv');
  pen.records.push({
    id: Date.now(),
    ...JSON.parse(JSON.stringify(pen.form)),
    mg: res.mg,
    cc: res.cc,
    inputAmount: pen.form.amount,
    inputUnit: pen.form.unit,
    isEditing: false
  });
  
  const nonTodayRecords = pen.records.filter((r: any) => r.date !== today);
  if (nonTodayRecords.length > 0) {
    const sortedNonToday = [...nonTodayRecords].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id - a.id);
    pen.form.side = sortedNonToday[0].side === t.value.left ? t.value.right : t.value.left;
  } else {
    pen.form.side = t.value.left;
  }
  
  pen.form.date = today;
  pen.form.amount = '';
  pen.form.note = '';
};

const saveRecordUpdate = (pen: any, record: any) => {
  const res = calculateDose(Number(record.inputAmount), record.inputUnit, pen.dose_mg);
  record.mg = res.mg; record.cc = res.cc; record.isEditing = false;
};

const getCostStats = (p: any) => {
  const totalMg = getPenTotal(p).mg;
  const baseMg = p.dose_mg * 4;
  const costPerMg = totalMg > 0 ? (p.price / totalMg) : 0;
  const benefitRatio = totalMg > 0 ? (baseMg / totalMg) : 0;
  const userStats: any = {};
  props.data.users.forEach((u: any) => {
    let uMg = 0, count = 0;
    p.records?.forEach((r: any) => { if (r.user === u.name) { uMg += r.mg; count++; } });
    const cost = (uMg * costPerMg);
    userStats[u.name] = { total: cost.toFixed(0), avg: count > 0 ? (cost / count).toFixed(0) : 0 };
  });
  return { costPerMg: costPerMg.toFixed(1), benefitRatio: (benefitRatio * 10).toFixed(1), userStats };
};

const previewCalc = (pen: any) => {
  const amount = parseFloat(pen.form.amount) || 0;
  const c = pen.dose_mg / 0.6;
  let mg = 0, cc = 0;
  if (pen.form.unit === 'mg') { mg = amount; cc = mg / c; }
  else if (pen.form.unit === 'cc') { cc = amount; mg = cc * c; }
  else if (pen.form.unit === 'click' || pen.form.unit === '格') { cc = amount / 100; mg = cc * c; }
  return { mg: mg.toFixed(2), cc: cc.toFixed(3), click: (cc * 100).toFixed(0) };
};

const sortedPens = computed(() => {
  if (!props.data?.pens || !Array.isArray(props.data.pens)) return [];
  return [...props.data.pens].sort((a, b) => b.id - a.id);
});
const formatDate = (d: string) => d ? d.replace(/-/g, '/') : '';
const getUserColor = (name: string) => {
  if (!props.data?.users || !Array.isArray(props.data.users)) return '';
  return props.data.users.find((u: any) => u.name === name)?.color || '';
};
const getStartDate = (pen: any) => pen.records?.length ? [...pen.records].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())[0].date.replace(/-/g, '/') : '';
const getSortedRecords = (recs: any[]) => recs ? [...recs].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || b.id - a.id) : [];

const getCardBg = (id: number) => {
  const bgs = ['bg-blue-100/60', 'bg-emerald-100/60', 'bg-purple-100/60', 'bg-amber-100/60', 'bg-rose-100/60', 'bg-cyan-100/60', 'bg-indigo-100/60'];
  return bgs[id % bgs.length];
};

const importMounjaro = (e: any) => {
  const r = new FileReader();
  r.onload = (ev: any) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (imported.pens) {
        props.data.pens = imported.pens;
        props.data.users = imported.users || props.data.users;
        emit('show-alert', t.value.success, t.value.importSuccess, 'success');
      }
    } catch (e) { emit('show-alert', t.value.error, t.value.importFormatError, 'error'); }
  };
  r.readAsText(e.target.files[0]);
};
</script>

<template>
  <div class="space-y-4">
    <div class="flex gap-2">
      <button @click="$emit('export-module')" class="bg-blue-600 hover:bg-blue-700 text-white text-[10px] md:text-xs px-4 py-2 rounded-lg font-bold shadow transition flex items-center gap-1">
        <i class="fa-solid fa-file-export"></i> {{ t.mounjaroExport }}
      </button>
      <label class="bg-blue-100 text-blue-800 text-[10px] md:text-xs px-4 py-2 rounded-lg font-bold shadow-sm cursor-pointer hover:bg-blue-200 transition flex items-center gap-1 border border-blue-200">
        <i class="fa-solid fa-file-import"></i> {{ t.mounjaroImport }}
        <input type="file" class="hidden" @change="importMounjaro">
      </label>
    </div>

    <div class="bg-white rounded-xl shadow-sm border-l-4 border-blue-600 p-5">
      <div class="flex justify-between items-center mb-4 text-blue-900">
        <label class="text-base font-bold flex items-center gap-2"><i class="fa-solid fa-user-pen text-blue-600"></i> {{ t.userSettings }} ({{ t.usersCount.replace('{count}', data.users.length.toString()) }})</label>
        <button v-if="data.users.length < 5" @click="data.users.push({id:Date.now(), name: t.newMember, color:'bg-white'})" class="bg-amber-500 text-blue-900 px-4 py-2 rounded-lg font-black shadow-md hover:scale-105 transition flex items-center gap-2 text-xs">
          <i class="fa-solid fa-user-plus"></i> {{ t.addUser }}
        </button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div v-for="(user, index) in data.users" :key="user.id" class="flex items-center gap-2 p-2 rounded-lg border border-blue-50 shadow-sm" :class="user.color">
          <input v-model="user.name" type="text" class="flex-1 rounded border border-blue-200 px-2 py-1 text-sm bg-white/50 outline-none">
          <select v-model="user.color" class="w-20 rounded border border-blue-200 px-1 py-1.5 text-xs bg-white/50">
            <option v-for="c in colorOptions" :key="c.value" :value="c.value">{{ c.label }}</option>
          </select>
          <button v-if="data.users.length > 1" @click="data.users.splice(index,1)" class="text-rose-400"><i class="fa-solid fa-circle-xmark"></i></button>
        </div>
      </div>
    </div>

    <div class="bg-blue-900 text-white rounded-xl shadow-lg p-5">
      <h2 class="text-lg font-bold mb-4 flex items-center gap-2 text-amber-400"><i class="fa-solid fa-folder-plus"></i> {{ t.openNewRecord }}</h2>
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div><label class="block text-xl font-medium mb-1 opacity-80">{{ t.penLabel }}</label><input v-model="newPenNote" type="text" :placeholder="t.penLabelPlaceholder" class="w-full rounded bg-amber-50 border-none p-2 font-black text-blue-900 outline-none"></div>
        <div><label class="block text-xl font-medium mb-1 opacity-80">{{ t.concentration }} (mg)</label><select v-model="newPenDose" class="w-full rounded bg-amber-50 border-none p-2 font-black text-blue-900 outline-none"><option v-for="v in [2.5, 5, 7.5, 10, 12.5, 15]" :key="v" :value="v">{{v}} mg</option></select></div>
        <div><label class="block text-xl font-medium mb-1 opacity-80">{{ t.purchasePrice }} ({{ t.currency || '元' }})</label><input v-model.number="newPenPrice" type="number" class="w-full rounded bg-amber-50 border-none p-2 font-black text-blue-900 outline-none"></div>
        <button @click="addPen" class="bg-amber-400 text-blue-900 px-4 py-2.5 rounded-lg font-black shadow-md hover:scale-105 transition flex items-center justify-center gap-2"><i class="fa-solid fa-file-circle-plus"></i> {{ t.generateCard }}</button>
      </div>
    </div>

    <div v-for="pen in sortedPens" :key="pen.id" :class="pen.status === 'active' ? 'py-12' : 'py-2'">
      <div class="rounded-3xl overflow-hidden relative border-2 transition-all duration-500 shadow-lg" :class="pen.status === 'active' ? 'border-amber-400 ring-[12px] ring-amber-400/30 bg-amber-50/50 scale-[1.02] z-10 shadow-amber-200/50' : ['border-blue-200/30', getCardBg(pen.id)]">
        <div class="absolute top-0 right-0 px-4 py-1 text-xs font-black text-blue-900 rounded-bl-xl z-20 shadow-sm" :class="pen.status === 'active' ? 'bg-amber-400 animate-pulse' : 'bg-slate-300'">{{ pen.status === 'active' ? '● ' + t.recording : t.archived }}</div>
        <div class="p-5">
          <h3 class="text-xl md:text-3xl font-black text-blue-900 mb-2 tracking-tight italic flex items-center gap-2 flex-wrap">
            <span v-if="pen.note" class="bg-rose-600 text-white text-lg px-3 py-1 rounded-md shadow-sm not-italic">{{ pen.note }}</span>
            <i class="fa-solid fa-syringe text-blue-600 ml-1"></i><span>{{ t.mounjaroName }}</span>
            <span v-if="pen.records.length > 0" class="text-sm md:text-base text-blue-400 font-bold not-italic">({{ getStartDate(pen) }})</span>
            <span class="text-amber-500 not-italic">{{ pen.dose_mg }}</span><span class="text-xs md:text-lg opacity-50 not-italic">mg / 0.6cc</span>
          </h3>
          <div class="bg-blue-900 text-white px-4 py-2 flex items-center justify-between overflow-hidden">
            <div class="flex items-center gap-4 whitespace-nowrap text-[10px] md:text-xs font-bold tracking-tight">
              <span><i class="fa-solid fa-tag text-amber-400 mr-1"></i>{{ t.price }}: {{ pen.price }} {{ t.currency || '元' }}</span>
              <span><i class="fa-solid fa-vial text-amber-400 mr-1"></i>{{ t.baseTotal }}: {{ pen.dose_mg * 4 }} mg</span>
              <span class="opacity-80 border-l border-blue-700 pl-4 font-mono text-[9px] md:text-[11px]">0.1cc={{ (pen.dose_mg / 0.6 * 0.1).toFixed(2) }}mg / 1mg={{ (0.6 / pen.dose_mg).toFixed(3) }}cc / 1格={{ (pen.dose_mg / 0.6 * 0.01).toFixed(2) }}mg</span>
            </div>
          </div>
          <div class="bg-amber-50/60 border border-amber-200/50 rounded-xl p-3 mb-4 shadow-inner backdrop-blur-sm">
            <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div class="flex items-center gap-4 border-b md:border-b-0 md:border-r border-amber-200/50 pb-2 md:pb-0 md:pr-4">
                <div class="flex items-center gap-2"><i class="fa-solid fa-vial text-amber-500 text-xs"></i><span class="text-base font-bold text-blue-400">{{ t.accumulated }}</span><span class="text-2xl font-black text-blue-900 tracking-tighter">{{ getPenTotal(pen).mg.toFixed(1) }}<small class="text-sm ml-0.5">mg</small></span></div>
                <div class="flex items-center gap-2"><i class="fa-solid fa-hand-holding-dollar text-emerald-500 text-xs"></i><span class="text-base font-bold text-blue-400">{{ t.costPerMg }}</span><span class="text-lg font-black text-emerald-700 font-mono flex items-center gap-2">${{ getCostStats(pen).costPerMg }} <span class="bg-amber-500 text-blue-900 px-3 py-0.5 rounded-lg text-sm font-black italic shadow-sm">{{ getCostStats(pen).benefitRatio }} <span class="not-italic ml-0.5">{{ t.benefitRatio }}</span></span></span></div>
              </div>
              <div class="flex flex-wrap gap-2 flex-1 items-center">
                <div v-for="u in data.users" :key="u.id" class="flex items-center gap-2 bg-white/80 px-2 py-1 rounded-lg border border-amber-100 shadow-sm">
                  <span class="text-base font-black text-blue-500">{{ u.name }}</span>
                  <span class="text-base font-bold text-slate-400 border-l pl-2 border-slate-100">{{ (pen.records?.filter((r:any)=>r.user===u.name).reduce((sum:number, r:any)=>sum+(r.mg||0), 0) || 0).toFixed(1) }}mg</span>
                  <span class="text-base font-black text-blue-900">${{ getCostStats(pen).userStats[u.name]?.total || 0 }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="pen.status === 'active'" class="bg-amber-400 border-2 border-amber-400 rounded-xl overflow-hidden mb-6 shadow-md">
            <div class="bg-blue-800 text-amber-400 px-4 py-2 font-black text-xs flex items-center gap-2"><i class="fa-solid fa-pen-to-square"></i> {{ t.writeRecord }}</div>
            <div class="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div class="md:col-span-4 flex items-center gap-2">
                <label class="text-lg font-black text-blue-800 whitespace-nowrap">{{ t.date }}:</label>
                <input type="date" v-model="pen.form.date" class="flex-1 min-w-0 rounded-xl border-2 border-amber-200 p-2 text-base bg-white outline-none font-bold">
              </div>
              <div class="md:col-span-3 flex items-center gap-2">
                <label class="text-lg font-black text-blue-800 whitespace-nowrap">{{ t.site }}:</label>
                <select v-model="pen.form.side" class="flex-1 min-w-0 rounded-xl border-2 border-amber-200 p-2 text-base bg-white outline-none font-bold">
                  <option :value="t.left">{{ t.left }}</option>
                  <option :value="t.right">{{ t.right }}</option>
                </select>
              </div>
              <div class="md:col-span-5 flex items-center gap-2">
                <label class="text-lg font-black text-blue-800 whitespace-nowrap">{{ t.injector }}:</label>
                <select v-model="pen.form.user" class="flex-1 min-w-0 rounded-xl border-2 border-amber-200 p-2 text-base bg-white outline-none font-bold truncate">
                  <option v-for="u in data.users" :key="u.id" :value="u.name">{{ u.name }}</option>
                </select>
              </div>
              <div class="md:col-span-12 grid grid-cols-5 gap-3 mt-1">
                <div class="col-span-4 flex items-center gap-2">
                  <label class="text-lg font-black text-blue-800 whitespace-nowrap">{{ t.dose }}:</label>
                  <input type="number" v-model.number="pen.form.amount" class="flex-1 min-w-0 rounded-xl border-2 border-amber-200 p-2 text-lg font-black text-blue-800 outline-none bg-white">
                  <select v-model="pen.form.unit" class="w-20 rounded-xl border-2 border-amber-200 p-2 text-base bg-white outline-none font-bold">
                    <option value="mg">mg</option>
                    <option value="cc">cc</option>
                    <option value="格">格</option>
                    <option value="u">u</option>
                  </select>
                </div>
                <div class="col-span-1">
                  <div @click="pen.form.isResidual = !pen.form.isResidual" :class="pen.form.isResidual ? 'bg-emerald-700 border-emerald-800' : 'bg-slate-400 border-slate-500'" class="w-full h-full rounded-xl border-2 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 px-1">
                    <i class="fa-solid text-white text-xs" :class="pen.form.isResidual ? 'fa-square-check' : 'fa-square'"></i>
                    <span class="text-white font-black text-[10px] md:text-sm whitespace-nowrap">{{ t.residual }}</span>
                  </div>
                </div>
                <div class="col-span-4">
                  <input v-model="pen.form.note" type="text" :placeholder="t.notePlaceholder" class="w-full rounded-xl border-2 border-amber-200 px-4 py-2.5 text-base font-bold text-blue-900 outline-none bg-white shadow-inner focus:border-amber-400">
                </div>
                <div class="col-span-1">
                  <button @click="addInjection(pen)" class="w-full h-full bg-blue-900 text-white rounded-xl font-black shadow-lg hover:bg-black transition flex items-center justify-center gap-2 px-1">
                    <i class="fa-solid fa-cloud-arrow-up text-xs"></i>
                    <span class="text-[10px] md:text-sm whitespace-nowrap">{{ t.saveRecord }}</span>
                  </button>
                </div>
              </div>
              <div class="md:col-span-12 bg-blue-100/80 p-4 rounded-2xl border-2 border-blue-200 shadow-inner mt-2 text-center">
                <div class="text-xl font-black text-blue-600 uppercase tracking-widest mb-1"><i class="fa-solid fa-calculator"></i> {{ t.calcPreview }}</div>
                <div class="text-2xl md:text-4xl font-black text-blue-900 tracking-tighter flex items-center justify-center gap-2">
                  <span>{{ previewCalc(pen).mg }}</span><span class="text-xs md:text-base font-bold text-blue-500 mt-1">mg</span><span class="text-blue-300 mx-1">/</span>
                  <span>{{ previewCalc(pen).cc }}</span><span class="text-xs md:text-base font-bold text-blue-500 mt-1">cc</span><span class="text-blue-300 mx-1">/</span>
                  <span class="text-rose-600">{{ previewCalc(pen).click }}</span><span class="text-xs md:text-base font-bold text-blue-500 mt-1">格</span>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-4 mb-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-blue-100/50">
            <div class="flex flex-wrap gap-2">
              <button v-if="pen.status !== 'active'" @click="pen.isExpanded = !pen.isExpanded" class="text-blue-600 font-black text-sm flex items-center gap-2 hover:bg-blue-50 px-4 py-2 rounded-xl transition-all border border-blue-100 shadow-sm">
                <i class="fa-solid" :class="pen.isExpanded ? 'fa-eye-slash' : 'fa-eye'"></i>
                {{ pen.isExpanded ? t.hideHistory : t.showHistory }}
              </button>
              <button v-if="pen.status !== 'active'" @click="pen.status='active'; pen.isExpanded=true;" class="bg-blue-100 text-blue-700 px-4 py-2 rounded-xl font-black text-sm shadow-sm flex items-center gap-1 hover:bg-blue-200 transition">
                <i class="fa-solid fa-unlock"></i> {{ t.reopenRecord }}
              </button>
              <button v-if="pen.status === 'active'" @click="pen.status='finished'; pen.isExpanded=false;" class="bg-blue-900 text-white px-4 py-2 rounded-xl font-black text-sm shadow hover:bg-black transition flex items-center gap-2">
                <i class="fa-solid fa-lock"></i> {{ t.finishArchive }}
              </button>
            </div>
            <button @click="$emit('open-delete', 'pen', null, null, pen)" class="bg-rose-50 text-rose-600 px-4 py-2 rounded-xl font-black text-sm shadow-sm flex items-center gap-1 hover:bg-rose-100 transition">
              <i class="fa-solid fa-trash-can"></i> {{ t.deletePen }}
            </button>
          </div>

          <div v-show="pen.status === 'active' || pen.isExpanded" class="transition-all duration-300">
            <div v-if="pen.records?.length" class="overflow-x-auto rounded-xl shadow-sm border border-blue-100">
              <table class="min-w-full text-sm bg-white">
                <thead class="bg-blue-900 text-amber-400 text-xs font-black uppercase border-b border-blue-800">
                  <tr><th class="p-2 text-center">{{ t.date }}</th><th class="p-2 text-center">{{ t.injector }}</th><th class="p-2 text-center">{{ t.site }}</th><th class="p-2 text-center">{{ t.dose }}</th><th class="p-2 text-center">{{ t.actualMg }}</th><th class="p-2 text-center">{{ t.actualCc }}</th><th class="p-2 text-center">{{ t.note }}</th><th class="p-2 text-center">{{ t.operation }}</th></tr>
                </thead>
                <tbody class="divide-y divide-blue-50">
                  <tr v-for="record in getSortedRecords(pen.records)" :key="record.id" class="hover:bg-amber-50/50 transition" :class="getUserColor(record.user)">
                    <td class="p-2 text-base font-mono whitespace-nowrap text-center"><input v-if="record.isEditing" type="date" v-model="record.date" class="border rounded p-0.5 w-28 text-base text-center"><span v-else>{{ formatDate(record.date) }}</span></td>
                    <td class="p-2 text-base font-black text-blue-900 whitespace-nowrap text-center"><input v-if="record.isEditing" v-model="record.user" list="user-options" class="border rounded p-0.5 w-20 text-base text-center bg-white outline-none"><span v-else>{{ record.user }}</span></td>
                    <td class="p-2 text-base whitespace-nowrap text-center">
                      <select v-if="record.isEditing" v-model="record.side" class="border rounded p-0.5 text-base bg-white"><option :value="t.left">{{ t.left }}</option><option :value="t.right">{{ t.right }}</option></select>
                      <span v-else :class="record.side === t.left ? 'bg-blue-100 text-blue-700 border-blue-200' : 'bg-rose-100 text-rose-700 border-rose-200'" class="px-1.5 py-0.5 rounded text-base font-bold border flex items-center justify-center gap-1">
                        <i v-if="record.side === t.left" class="fa-solid fa-arrow-left text-[10px]"></i>
                        {{ record.side }}
                        <i v-if="record.side === t.right" class="fa-solid fa-arrow-right text-[10px]"></i>
                      </span>
                    </td>
                    <td class="p-2 text-base font-black text-blue-900 whitespace-nowrap text-center"><div v-if="record.isEditing" class="flex gap-1 items-center justify-center"><input type="number" v-model.number="record.inputAmount" class="border rounded p-0.5 w-10 text-lg"><select v-model="record.inputUnit" class="border rounded p-0.5 text-xs bg-white"><option value="mg">mg</option><option value="cc">cc</option><option value="格">格</option></select></div><span v-else>{{ record.inputAmount }}{{ record.inputUnit }}</span></td>
                    <td v-if="!record.isEditing" class="p-2 text-xs text-slate-500 whitespace-nowrap text-center">{{ record.mg.toFixed(2) }}mg</td>
                    <td v-if="!record.isEditing" class="p-2 text-xs text-slate-500 whitespace-nowrap text-center">{{ record.cc.toFixed(3) }}cc</td>
                    <td v-else colspan="2" class="p-2 text-center"><label class="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" v-model="record.isResidual" class="w-3 h-3 text-emerald-600"><span class="text-base font-bold text-emerald-700">{{ t.setAsResidual }}</span></label></td>
                    <td class="p-2"><input v-if="record.isEditing" type="text" v-model="record.note" class="border rounded p-0.5 w-full text-base"><div v-else class="flex items-center gap-1"><span v-if="record.isResidual" class="px-1 py-0.5 text-[8px] bg-emerald-600 text-white rounded font-black">{{ t.residual.charAt(0) }}</span><span class="text-blue-900 font-medium text-[10px] break-words">{{ record.note || '-' }}</span></div></td>
                    <td class="p-2 text-right whitespace-nowrap"><div class="flex gap-1 justify-end"><button v-if="!record.isEditing" @click="record.isEditing = true" class="text-blue-400 hover:text-blue-600 p-1"><i class="fa-solid fa-pen text-[10px]"></i></button><button v-else @click="saveRecordUpdate(pen, record)" class="text-emerald-500 hover:text-emerald-700 p-1"><i class="fa-solid fa-check-double text-[10px]"></i></button><button @click="pen.records.splice(pen.records.indexOf(record),1)" class="text-rose-300 hover:text-rose-500 p-1"><i class="fa-solid fa-trash-can text-[10px]"></i></button></div></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>
    </div>
    <datalist id="user-options"><option v-for="u in data.users" :key="u.id" :value="u.name"></option></datalist>
  </div>
</template>
