<script setup lang="ts">
import { ref, onMounted, watch, nextTick } from 'vue';
import Chart from 'chart.js/auto';
import { t } from '../i18n';

const props = defineProps<{ data: any }>();
const emit = defineEmits(['open-delete', 'export-module', 'show-alert', 'show-confirm']);

const carForm = ref({ vehicleId: '', date: new Date().toLocaleDateString('sv'), odo: null as number | null, vol: null as number | null, price: null as number | null, info: '' });
const charts: Record<string, any> = {};
const expandedVehicles = ref<any[]>([]);

const toggleVehHist = (vehId: any) => {
  const idx = expandedVehicles.value.indexOf(vehId);
  if (idx === -1) expandedVehicles.value.push(vehId);
  else expandedVehicles.value.splice(idx, 1);
};

const getEfficiency = (vehicleId: any, recordId: any) => {
  if (!props.data?.records || !Array.isArray(props.data.records)) return 0;
  const list = props.data.records.filter((r: any) => r.vehicleId === vehicleId).sort((a: any, b: any) => a.odo - b.odo);
  const idx = list.findIndex((r: any) => r.id === recordId);
  if (idx <= 0) return 0;
  const dist = list[idx].odo - list[idx - 1].odo;
  const amount = list[idx].vol;
  return (amount > 0 && dist > 0) ? parseFloat((dist / amount).toFixed(2)) : 0;
};

const renderCarChart = (vehId: any) => {
  const ctx = document.getElementById(`chart-${vehId}`) as HTMLCanvasElement;
  if (!ctx || !props.data?.records) return;
  const records = [...props.data.records].filter((r: any) => r.vehicleId === vehId).sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
  if (records.length < 2) return;
  if (charts[vehId]) charts[vehId].destroy();
  charts[vehId] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: records.map((_, i) => i + 1),
      datasets: [
        { label: t.value.fuelConsumption, data: records.map(r => getEfficiency(vehId, r.id)), borderColor: '#1d4ed8', yAxisID: 'y', tension: 0.4 },
        { label: t.value.avgPrice, data: records.map(r => (r.vol > 0 ? (r.price / r.vol).toFixed(2) : 0)), borderColor: '#d97706', yAxisID: 'y1', tension: 0.4, borderDash: [5, 5] }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
};

onMounted(() => {
  nextTick(() => {
    if (props.data?.vehicles) {
      props.data.vehicles.forEach((v: any) => renderCarChart(v.id));
    }
  });
});

watch(() => props.data?.records, () => {
  nextTick(() => {
    if (props.data?.vehicles) {
      props.data.vehicles.forEach((v: any) => renderCarChart(v.id));
    }
  });
}, { deep: true });

const importVehicleData = (event: any) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e: any) => {
    try {
      const imported = JSON.parse(e.target.result);
      if (!imported.vehicle || !Array.isArray(imported.records)) throw new Error("格式不相容。");
      const confirmMsg = t.value.importVehicleConfirm
        .replace('{name}', imported.vehicle.name)
        .replace('{count}', imported.records.length.toString());
      emit('show-confirm', t.value.importVehicle, confirmMsg, () => {
        const newVehId = Date.now();
        const newVehicle = { ...imported.vehicle, id: newVehId };
        const newRecords = imported.records.map((r: any) => ({ ...r, id: r.id + Math.floor(Math.random() * 10000), vehicleId: newVehId, odo: Number(r.odo), vol: Number(r.vol), price: Number(r.price) }));
        props.data.vehicles.push(newVehicle);
        props.data.records.push(...newRecords);
        setTimeout(() => renderCarChart(newVehId), 300);
      });
    } catch (err) { emit('show-alert', t.value.error, t.value.importVehicleError, 'error'); }
  };
  reader.readAsText(file);
};

const exportVehicle = (veh: any) => {
  const records = props.data.records.filter((r: any) => r.vehicleId === veh.id);
  const exportObj = { vehicle: veh, records, exportDate: new Date().toISOString(), source: "CloudLife_Car_Module" };
  const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `KKbak__${veh.name}_加油記錄_${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
};
</script>

<template>
  <div class="space-y-6">
    <div class="bg-white rounded-xl shadow-md border-t-4 border-blue-800 p-4">
      <div class="flex flex-row justify-between items-center gap-2">
        <div class="flex-1 min-w-0">
          <h2 class="font-black flex items-center gap-2 text-blue-800 mb-2 whitespace-nowrap"><i class="fa-solid fa-car"></i> {{ t.carTitle }}</h2>
          <div class="flex flex-wrap gap-1.5">
            <div v-for="(v, idx) in data.vehicles" :key="v.id" class="flex items-center gap-1.5 px-3 py-1.5 border-2 border-blue-50 rounded-xl shadow-sm" :class="v.color">
              <input v-model="v.name" class="w-28 bg-transparent text-sm font-black text-blue-800 outline-none">
              <button @click="data.vehicles.splice(idx,1)" class="text-rose-400"><i class="fa-solid fa-circle-xmark text-xs"></i></button>
            </div>
          </div>
        </div>
        <div class="flex flex-row gap-1 shrink-0">
          <button @click="data.vehicles.push({id:Date.now(), name: t.newVehicle, color:'bg-white'})" class="text-base bg-amber-400 text-blue-800 px-2 py-1.5 rounded-lg font-black shadow-sm flex items-center gap-1 border-2 border-amber-500"><i class="fa-solid fa-plus-circle"></i> {{ t.addVehicle }}</button>
          <label class="text-base bg-blue-800 text-white px-2 py-1.5 rounded-lg font-black shadow-sm flex items-center gap-1 cursor-pointer border-2 border-indigo-950"><i class="fa-solid fa-file-import"></i> {{ t.carImport }}<input type="file" class="hidden" @change="importVehicleData"></label>
        </div>
      </div>
    </div>

    <div v-for="veh in data.vehicles" :key="veh.id" class="bg-white rounded-2xl shadow-lg border border-blue-100 overflow-hidden">
      <div class="bg-blue-800 text-white p-4 flex justify-between items-center border-b border-blue-800 shadow-sm">
        <h3 class="font-black flex items-center gap-2 tracking-wide"><i class="fa-solid fa-gas-pump text-amber-400"></i> {{ t.fuelRecordsTitle.replace('{name}', veh.name) }}</h3>
        <div class="flex gap-2">
          <button @click="exportVehicle(veh)" class="text-xs bg-amber-400 text-blue-800 px-3 py-2 rounded-lg font-black shadow-sm flex items-center gap-2 border-2 border-orange-600"><i class="fa-solid fa-file-export"></i> {{ t.carExport }}</button>
        </div>
      </div>

      <div class="p-4 bg-blue-50 border-b border-blue-100 grid grid-cols-2 md:grid-cols-6 gap-3 shadow-inner">
        <div><label class="text-base font-black text-blue-800">{{ t.date }}</label><input type="date" v-model="carForm.date" class="w-full border-2 border-blue-200 rounded p-1.5 text-base outline-none bg-white"></div>
        <div><label class="text-base font-black text-blue-800">{{ t.mileageUnit }}</label><input type="number" v-model.number="carForm.odo" class="w-full border-2 border-blue-200 rounded p-1.5 text-base outline-none bg-white"></div>
        <div><label class="text-base font-black text-blue-800">{{ t.info }}</label><input type="text" v-model="carForm.info" class="w-full border-2 border-blue-200 rounded p-1.5 text-base outline-none bg-white"></div>
        <div><label class="text-base font-black text-blue-800">{{ t.fuelUnit }}</label><input type="number" v-model.number="carForm.vol" class="w-full border-2 border-blue-200 rounded p-1.5 text-base outline-none bg-white"></div>
        <div><label class="text-base font-black text-blue-800">{{ t.costUnit }}</label><input type="number" v-model.number="carForm.price" class="w-full border-2 border-blue-200 rounded p-1.5 text-base outline-none bg-white"></div>
        <div class="flex items-end"><button @click="data.records.push({id:Date.now(),...carForm, vehicleId:veh.id, isEditing:false}); carForm.info='';" class="w-full bg-amber-400 text-blue-800 rounded p-2.5 font-black shadow-md">{{ t.writeRecordBtn }}</button></div>
      </div>

      <div v-show="data.records.filter((r:any) => r.vehicleId === veh.id).length >= 2" class="p-4 bg-white border-b border-blue-50 shadow-inner">
        <div class="h-48 w-full"><canvas :id="'chart-' + veh.id"></canvas></div>
        <p class="text-xs text-center text-slate-400 font-bold mt-2 italic"><i class="fa-solid fa-chart-line mr-1"></i> {{ t.chartTitle }}</p>
      </div>

      <div class="p-4 border-b border-blue-50 flex justify-between items-center">
        <button @click="toggleVehHist(veh.id)" class="text-blue-600 font-black text-sm flex items-center gap-1 hover:underline">
          <i class="fa-solid" :class="expandedVehicles.includes(veh.id) ? 'fa-eye-slash' : 'fa-eye'"></i>
          {{ expandedVehicles.includes(veh.id) ? t.hideHistory : t.showHistory }}
        </button>
      </div>

      <div v-if="expandedVehicles.includes(veh.id)" class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-blue-800 text-amber-400 text-xs font-black uppercase">
            <tr><th class="p-1 text-center whitespace-nowrap">{{ t.timesCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.dateCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.mileageCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.fuelCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.costCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.efficiencyCol }}</th><th class="p-1 text-center whitespace-nowrap">{{ t.avgPriceCol }}</th><th class="p-1 text-center">{{ t.infoCol }}</th><th class="p-1 text-center">{{ t.actionCol }}</th></tr>
          </thead>
          <tbody class="divide-y divide-blue-50">
            <tr v-for="(r, idx) in [...data.records].filter((rec:any)=>rec.vehicleId===veh.id).sort((a:any,b:any)=>b.odo-a.odo)" :key="r.id" class="hover:bg-blue-50 transition">
              <td class="p-1 font-bold whitespace-nowrap text-slate-400 text-xs text-center">{{ data.records.filter((rec:any)=>rec.vehicleId===veh.id).length - idx }}</td>
              <td class="p-1 text-base font-mono text-slate-500 whitespace-nowrap text-center"><input v-if="r.isEditing" type="date" v-model="r.date" class="border rounded px-1 py-0.5 w-24 text-base text-center"><span v-else>{{ r.date }}</span></td>
              <td class="p-1 font-black text-blue-800 whitespace-nowrap text-xs text-center"><input v-if="r.isEditing" type="number" v-model.number="r.odo" class="border rounded px-1 py-0.5 w-16 text-xs text-center"><span v-else>{{ r.odo }}</span></td>
              <td class="p-1 font-bold whitespace-nowrap text-slate-600 text-xs text-center"><input v-if="r.isEditing" type="number" v-model.number="r.vol" class="border rounded px-1 py-0.5 w-10 text-xs text-center"><span v-else>{{ r.vol }}</span></td>
              <td class="p-1 font-bold whitespace-nowrap text-slate-600 text-xs text-center"><input v-if="r.isEditing" type="number" v-model.number="r.price" class="border rounded px-1 py-0.5 w-10 text-xs text-center"><span v-else>${{ r.price }}</span></td>
              <td class="p-1 text-center whitespace-nowrap"><div class="font-black text-blue-800 text-xs">{{ getEfficiency(veh.id, r.id) }}</div></td>
              <td class="p-1 text-center whitespace-nowrap text-xs font-bold text-amber-600 bg-amber-50/50">{{ (r.vol > 0 && r.price > 0) ? (r.price / r.vol).toFixed(2) : "--" }}</td>
              <td class="p-1 whitespace-nowrap text-center"><input v-if="r.isEditing" type="text" v-model="r.info" class="border rounded px-1 py-0.5 w-20 text-xs text-center"><span v-else class="text-xs text-blue-500 font-black">{{ r.info || '-' }}</span></td>
              <td class="p-1 text-center whitespace-nowrap"><div class="flex gap-0.5 justify-center"><button v-if="!r.isEditing" @click="r.isEditing = true" class="text-blue-500 p-0.5"><i class="fa-solid fa-pen-to-square text-xs"></i></button><button v-else @click="r.isEditing = false" class="text-emerald-500 p-0.5"><i class="fa-solid fa-check-double text-xs"></i></button><button @click="data.records.splice(data.records.indexOf(r),1)" class="text-rose-400 p-0.5"><i class="fa-solid fa-trash-can text-xs"></i></button></div></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
