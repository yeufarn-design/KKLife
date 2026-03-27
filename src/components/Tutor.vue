<script setup lang="ts">
import { ref, computed } from 'vue';
import { t } from '../i18n';

const props = defineProps<{ data: any }>();
const emit = defineEmits(['open-delete', 'export-module', 'show-alert', 'show-prompt', 'show-confirm']);

const showTutorMgr = ref(false);
const sessionModal = ref({ show: false, isRepeat: false, repeatCount: 1, session: null as any });
const paymentModal = ref({ show: false, amount: 0, date: new Date().toISOString().slice(0, 10), tutorId: '' });
const expandedTutors = ref<any[]>([]);

const exportTutor = () => {
  const exportObj = {
    config: props.data.config,
    sessions: props.data.sessions,
    payments: props.data.payments,
    currentStudentId: props.data.currentStudentId,
    exportDate: new Date().toISOString(),
    source: "KKLife_Tutor_Module"
  };
  const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `KKbak_Tutor_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
};

const importTutor = (e: any) => {
  const file = e.target.files[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = (ev: any) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (imported.config && imported.sessions && imported.payments) {
        props.data.config = imported.config;
        props.data.sessions = imported.sessions;
        props.data.payments = imported.payments;
        props.data.currentStudentId = imported.currentStudentId || props.data.currentStudentId;
        emit('show-alert', t.value.success, t.value.importSuccess, 'success');
      } else {
        throw new Error("Invalid format");
      }
    } catch (err) {
      emit('show-alert', t.value.error, t.value.importError, 'error');
    }
  };
  r.readAsText(file);
};

const getTutorName = (tutorId: any) => {
  const student = props.data.config.students.find((s: any) => s.id === props.data.currentStudentId);
  const tutor = student?.tutors?.find((tr: any) => tr.id === tutorId);
  return tutor ? tutor.name : t.value.unknown;
};

const getTutorColor = (tutorId: any) => {
  const student = props.data.config.students.find((s: any) => s.id === props.data.currentStudentId);
  if (!tutorId || !student || !student.tutors) return 'bg-blue-600';
  const tutor = student.tutors.find((tr: any) => tr.id.toString() === tutorId.toString());
  return (tutor && tutor.color) ? tutor.color : 'bg-blue-600';
};

const getTutorCourseName = (tutorId: any) => {
  const student = props.data.config.students.find((s: any) => s.id === props.data.currentStudentId);
  const tutor = student?.tutors?.find((tr: any) => tr.id.toString() === tutorId?.toString());
  return tutor ? tutor.courseName : t.value.noCourse;
};

const getDaysInMonth = (yearMonth: string) => {
  const [y, m] = yearMonth.split('-').map(Number);
  const firstDayDate = new Date(y, m - 1, 1);
  let firstDay = firstDayDate.getDay();
  const offset = (firstDay === 0) ? 6 : firstDay - 1;
  const daysInMonth = new Date(y, m, 0).getDate();
  const days = [];
  for (let i = 0; i < offset; i++) days.push({ dayNum: '', date: null, isCurrentMonth: false });
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    days.push({ dayNum: d, date: dateStr, isCurrentMonth: true, isToday: dateStr === new Date().toISOString().slice(0, 10) });
  }
  return days;
};

const currentMonthDays = computed(() => {
  if (!props.data?.currentYearMonth) return [];
  return getDaysInMonth(props.data.currentYearMonth);
});
const nextMonthTitle = computed(() => {
  if (!props.data?.currentYearMonth) return '';
  const [y, m] = props.data.currentYearMonth.split('-').map(Number);
  const nextDate = new Date(y, m, 1);
  return `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
});
const nextMonthDays = computed(() => getDaysInMonth(nextMonthTitle.value));

const todayStr = new Date().toISOString().slice(0, 10);

const billingSummary = computed(() => {
  const t = props.data;
  if (!t || !t.currentStudentId || !t.config?.students) return { totalBalance: 0, tutors: [] };
  const student = t.config.students.find((s: any) => s.id === t.currentStudentId);
  if (!student || !student.tutors) return { totalBalance: 0, tutors: [] };

  const tutorSummaries = student.tutors.map((tr: any) => {
    let runningCost = 0, unpaidCount = 0, canCoverCount = 0;
    const totalPaid = (t.payments || []).filter((p: any) => p.studentId === t.currentStudentId && p.tutorId === tr.id).reduce((sum: number, p: any) => sum + p.amount, 0);
    const sessions = (t.sessions || []).filter((s: any) => s.studentId === t.currentStudentId && s.tutorId === tr.id && s.status !== 'leave' && s.status !== 'cancelled').sort((a: any, b: any) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    const wage = tr.wage || 700;

    sessions.forEach((s: any) => {
      const cost = (s.minutes / 60) * wage;
      const isFuture = s.date > todayStr;
      if (totalPaid >= (runningCost + cost)) {
        s._isPaid = true;
        if (isFuture) canCoverCount++;
        runningCost += cost;
      } else {
        s._isPaid = false;
        if (!isFuture) unpaidCount++;
      }
    });
    return { tutorId: tr.id, tutorName: tr.name, courseName: tr.courseName, balance: totalPaid - runningCost, canCoverCount, unpaidCount, color: tr.color || 'bg-blue-600' };
  });
  return { totalBalance: tutorSummaries.reduce((sum: number, item: any) => sum + item.balance, 0), tutors: tutorSummaries };
});

const toggleTutorHist = (tutorId: any) => {
  const idx = expandedTutors.value.indexOf(tutorId);
  if (idx === -1) expandedTutors.value.push(tutorId);
  else expandedTutors.value.splice(idx, 1);
};

const addNewStudent = () => {
  emit('show-prompt', t.value.addStudent, t.value.prompt, (name: string) => {
    if (name) {
      const newStudent = { id: Date.now(), name, tutors: [{ id: Date.now() + 1, name: t.value.newTutor, courseName: t.value.courseName, wage: 700, color: "bg-blue-600", payMethod: "Transfer", payDetail: "", lineLink: "", note: "" }] };
      props.data.config.students.push(newStudent);
      props.data.currentStudentId = newStudent.id;
    }
  });
};

const openSessionModal = (dayOrSession: any) => {
  if (dayOrSession.id) {
    sessionModal.value = { show: true, isRepeat: false, repeatCount: 1, session: { ...dayOrSession } };
  } else if (dayOrSession.date) {
    const existing = props.data.sessions.find((s: any) => s.date === dayOrSession.date && s.studentId === props.data.currentStudentId);
    if (existing) {
      sessionModal.value = { show: true, isRepeat: false, repeatCount: 1, session: { ...existing } };
    } else {
      sessionModal.value = { show: true, isRepeat: false, repeatCount: 1, session: { id: Date.now(), date: dayOrSession.date, studentId: props.data.currentStudentId, tutorId: null, courseName: "", startTime: "19:30", minutes: 120, status: 'normal', note: '' } };
    }
  }
};

const saveSession = () => {
  const s = sessionModal.value.session;
  const isNew = !props.data.sessions.some((x: any) => x.id === s.id);
  const count = (isNew && sessionModal.value.isRepeat) ? (sessionModal.value.repeatCount || 1) : 1;
  for (let i = 0; i < count; i++) {
    const baseDate = new Date(s.date);
    baseDate.setDate(baseDate.getDate() + (i * 7));
    const targetDateStr = baseDate.toISOString().split('T')[0];
    const newSession = { ...JSON.parse(JSON.stringify(s)), id: i === 0 ? s.id : Date.now() + i, date: targetDateStr, _isPaid: false };
    if (i > 0) newSession.status = 'normal';
    if (i === 0 && !isNew) {
      const idx = props.data.sessions.findIndex((x: any) => x.id === s.id);
      props.data.sessions[idx] = newSession;
    } else {
      props.data.sessions.push(newSession);
    }
  }
  sessionModal.value.show = false;
};

const openPaymentModal = () => {
  paymentModal.value.show = true;
  paymentModal.value.amount = 0;
  paymentModal.value.date = new Date().toISOString().slice(0, 10);
};

const savePayment = () => {
  if (paymentModal.value.amount <= 0) {
    emit('show-alert', t.value.prompt, t.value.pleaseEnterDose, 'error');
    return;
  }
  if (!paymentModal.value.tutorId) {
    emit('show-alert', t.value.prompt, t.value.payToWhom, 'error');
    return;
  }
  props.data.payments.push({ id: Date.now(), date: paymentModal.value.date, studentId: props.data.currentStudentId, tutorId: paymentModal.value.tutorId, amount: Number(paymentModal.value.amount) });
  paymentModal.value.show = false;
};

const deleteTutor = (index: number) => {
  const student = props.data.config.students.find((x: any) => x.id === props.data.currentStudentId);
  if (!student) return;
  const tutor = student.tutors[index];
  emit('show-confirm', t.value.confirmDelete, t.value.deleteConfirm, () => {
    props.data.sessions = props.data.sessions.filter((s: any) => s.tutorId !== tutor.id);
    props.data.payments = props.data.payments.filter((p: any) => p.tutorId !== tutor.id);
    student.tutors.splice(index, 1);
  });
};

const clearTutorRecords = (tutorId: any) => {
  const tutorName = getTutorName(tutorId);
  emit('show-confirm', t.value.clearRecords, t.value.deleteConfirm, () => {
    props.data.sessions = props.data.sessions.filter((s: any) => s.tutorId !== tutorId);
    props.data.payments = props.data.payments.filter((p: any) => p.tutorId !== tutorId);
    emit('show-alert', t.value.success, t.value.confirmDeleteMsg, 'success');
  });
};

const deleteStudent = (studentId: any) => {
  const student = props.data.config.students.find((s: any) => s.id === studentId);
  if (!student) return;
  emit('show-confirm', t.value.deleteStudent, t.value.deleteConfirm, () => {
    props.data.sessions = props.data.sessions.filter((s: any) => s.studentId !== studentId);
    props.data.payments = props.data.payments.filter((p: any) => p.studentId !== studentId);
    const idx = props.data.config.students.findIndex((s: any) => s.id === studentId);
    props.data.config.students.splice(idx, 1);
    if (props.data.currentStudentId === studentId) {
      props.data.currentStudentId = props.data.config.students[0]?.id || null;
    }
    emit('show-alert', t.value.success, t.value.confirmDeleteMsg, 'success');
  });
};
</script>

<template>
  <div class="space-y-4 pb-20">
    <div class="flex gap-2 overflow-x-auto pb-2 items-center scrollbar-hide">
      <div v-for="s in data.config.students" :key="s.id" class="relative group flex-shrink-0">
        <button @click="data.currentStudentId = s.id" :class="data.currentStudentId === s.id ? 'bg-blue-800 text-white shadow-md' : 'bg-white text-blue-800 border border-blue-200'" class="px-4 py-2 rounded-full text-xs font-black transition whitespace-nowrap">
          <i class="fa-solid fa-user-graduate mr-1"></i> {{ s.name }}
        </button>
      </div>
      <button @click="addNewStudent" class="w-10 h-10 flex-shrink-0 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center shadow-sm hover:bg-blue-200"><i class="fa-solid fa-plus"></i></button>
      <div class="flex gap-2 ml-auto pl-2 border-l border-slate-200">
        <button @click="exportTutor" class="w-10 h-10 flex-shrink-0 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-sm hover:bg-emerald-200"><i class="fa-solid fa-file-export"></i></button>
        <label class="w-10 h-10 flex-shrink-0 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shadow-sm hover:bg-blue-200 cursor-pointer">
          <i class="fa-solid fa-file-import"></i>
          <input type="file" class="hidden" @change="importTutor">
        </label>
      </div>
    </div>

    <div v-if="data.currentStudentId" class="bg-white rounded-2xl shadow-sm border border-slate-100 mb-4 overflow-hidden">
      <div @click="showTutorMgr = !showTutorMgr" class="flex justify-between items-center cursor-pointer bg-amber-400 p-3 hover:bg-amber-500 transition-colors">
        <h3 class="font-black text-blue-800 text-xl"><i class="fa-solid fa-chalkboard-user mr-2"></i> {{ t.tutorMgr }}</h3>
        <i class="fa-solid text-blue-800 text-xs" :class="showTutorMgr ? 'fa-chevron-up' : 'fa-chevron-down'"></i>
      </div>
      <div v-if="showTutorMgr" class="p-4 space-y-4 border-t relative">
        <div v-for="(t_item, idx) in data.config.students.find((x:any) => x.id === data.currentStudentId)?.tutors" :key="t_item.id" class="p-4 bg-blue-50 rounded-2xl space-y-3 relative border border-blue-100 shadow-sm">
          <button @click.stop="deleteTutor(idx)" class="absolute top-2 right-2 text-rose-400 p-2 hover:bg-rose-50 rounded-lg transition"><i class="fa-solid fa-trash-can text-lg"></i></button>
          <div class="grid grid-cols-12 gap-2 pr-8">
            <div class="col-span-4"><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.tutorName }}</label><input v-model="t_item.name" class="w-full bg-white border-none rounded-xl p-2 text-xs font-black outline-blue-500"></div>
            <div class="col-span-4"><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.courseName }}</label><input v-model="t_item.courseName" class="w-full bg-white border-none rounded-xl p-2 text-xs font-black outline-blue-500"></div>
            <div class="col-span-4"><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.color }}</label><select v-model="t_item.color" :class="t_item.color" class="w-full border-none rounded-xl p-2 text-xs font-black text-white outline-none"><option value="bg-blue-800">{{ t.lilacPurple }}</option><option value="bg-emerald-600">{{ t.mintGreen }}</option><option value="bg-purple-600">{{ t.lilacPurple }}</option><option value="bg-amber-500">{{ t.creamYellow }}</option><option value="bg-rose-600">{{ t.lakeBlue }}</option><option value="bg-slate-600">{{ t.defaultWhite }}</option></select></div>
          </div>
          <div class="grid grid-cols-12 gap-2">
            <div class="col-span-4"><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.wage }} (TWD)</label><input v-model.number="t_item.wage" type="number" class="w-full bg-white border-none rounded-xl p-2 text-xs font-black outline-blue-500"></div>
            <div class="col-span-8"><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.payMethod }}</label><select v-model="t_item.payMethod" class="w-full bg-white border-none rounded-xl p-2 text-xs font-black outline-blue-500"><option value="Transfer">{{ t.bankTransfer }}</option><option value="Cash">{{ t.cash }}</option><option value="LinePay">{{ t.linePay }}</option></select></div>
          </div>
          <div><label class="text-xs font-black text-blue-800 uppercase ml-1">{{ t.payDetail }}</label><input v-model="t_item.payDetail" class="w-full bg-white border-none rounded-xl p-2 text-xs font-medium outline-blue-500"></div>
        </div>
        <div class="flex gap-2 mt-4">
          <button @click="data.config.students.find((x:any) => x.id === data.currentStudentId)?.tutors.push({id:Date.now(), name: t.newTutor, courseName: t.courseName, wage:700, payMethod:'Transfer', color:'bg-blue-800'})" class="flex-1 py-3 bg-amber-400 text-blue-900 rounded-2xl font-black text-xs hover:bg-amber-500 transition shadow-md flex items-center justify-center gap-2">
            <i class="fa-solid fa-user-plus text-lg"></i><span>{{ t.addTutor }}</span>
          </button>
          <button v-if="data.currentStudentId" @click="deleteStudent(data.currentStudentId)" class="flex-1 py-3 bg-rose-50 text-rose-500 rounded-2xl font-black text-xs hover:bg-rose-100 transition shadow-md flex items-center justify-center gap-2 border border-rose-100">
            <i class="fa-solid fa-trash-can text-lg"></i><span>{{ t.deleteStudent }}</span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="data.currentStudentId" class="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
      <div class="md:col-span-3 flex flex-wrap gap-1 bg-gray-50 p-4 rounded-3xl">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
          <div v-for="item in billingSummary.tutors" :key="item.tutorId" class="bg-white border-2 border-slate-100 p-3 rounded-2xl flex flex-col transition shadow-sm">
            <div class="flex items-baseline justify-between mb-3 gap-2 w-full overflow-hidden">
              <div class="flex items-baseline gap-2 min-w-0"><div class="text-4xl font-bold text-slate-800 whitespace-nowrap">{{ item.courseName }}</div><span :class="item.color" class="px-2 py-0.5 rounded text-lg text-white font-black whitespace-nowrap shrink-0">{{ item.tutorName }}</span></div>
              <div :class="item.balance < 0 ? 'text-rose-500' : 'text-emerald-500'" class="text-lg font-black whitespace-nowrap shrink-0 ml-auto">${{ item.balance.toLocaleString() }}</div>
            </div>
            <div class="flex gap-2 mb-3">
              <div class="bg-slate-50 flex-1 rounded-lg p-2 text-center"><div class="text-lg font-black text-rose-500">{{ t.unpaid }}:{{ item.unpaidCount }}</div></div>
              <div class="bg-slate-50 flex-1 rounded-lg p-2 text-center"><div class="text-lg font-black text-blue-800">{{ t.prepaid }}:{{ item.canCoverCount }}</div></div>
            </div>
            <div class="border-t border-slate-50 pt-2">
              <button @click="toggleTutorHist(item.tutorId)" class="w-full flex justify-between items-center text-xs font-black text-blue-500"><span><i class="fa-solid fa-clock-rotate-left mr-1"></i> {{ t.paymentDetail }}</span><i class="fa-solid fa-chevron-down" :class="{'rotate-180': expandedTutors.includes(item.tutorId)}"></i></button>
              <div v-if="expandedTutors.includes(item.tutorId)" class="mt-2 space-y-1 bg-slate-50 rounded-xl p-2 max-h-40 overflow-y-auto">
                <div v-for="p in data.payments.filter((x:any) => x.studentId === data.currentStudentId && x.tutorId === item.tutorId).slice().reverse()" :key="p.id" class="flex justify-between items-center py-1.5 border-b border-white last:border-0 px-1"><span class="text-xs text-slate-500 font-bold">{{ p.date }}</span><div class="flex items-center gap-2"><span class="text-xs font-black text-slate-700">${{ p.amount.toLocaleString() }}</span><button @click.stop="emit('open-delete', 'payment', data.payments, data.payments.indexOf(p))" class="text-rose-300 hover:text-rose-500 p-1"><i class="fa-solid fa-trash-can text-xs"></i></button></div></div>
                <button @click="clearTutorRecords(item.tutorId)" class="w-full mt-2 py-2 bg-rose-50 text-rose-600 rounded-xl text-xs font-black">{{ t.clearRecords }}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="md:col-span-1 flex flex-col gap-1">
        <button @click="sessionModal.show=true; sessionModal.session={id:Date.now(), date:new Date().toISOString().slice(0,10), studentId:data.currentStudentId, tutorId:null, minutes:120, status:'normal', startTime:'19:30'}" class="flex-1 bg-blue-800 text-white rounded-2xl font-black shadow-lg flex flex-col items-center justify-center gap-1 p-2"><i class="fa-solid fa-calendar-plus text-2xl"></i><span class="text-2xl">{{ t.startSession }}</span></button>
        <button @click="openPaymentModal" class="flex-1 bg-amber-400 text-blue-900 rounded-2xl font-black shadow-md flex flex-col items-center justify-center gap-1 p-2"><i class="fa-solid fa-money-bill-wave text-2xl"></i><span class="text-2xl">{{ t.payment }}</span></button>
      </div>
    </div>

    <div v-if="data.currentStudentId" class="grid grid-cols-1 gap-6">
      <!-- 當月日曆 -->
      <div class="bg-white rounded-3xl shadow-lg border border-slate-200 p-4">
        <div class="flex justify-between items-center mb-4 px-2">
          <h2 class="font-black text-slate-800 text-base"><i class="fa-solid fa-calendar-day text-blue-800 mr-1"></i> {{ data.currentYearMonth }}</h2>
          <input type="month" v-model="data.currentYearMonth" class="text-base font-black border-2 border-blue-100 rounded-xl px-2 py-1.5 outline-none text-blue-900">
        </div>
        <div class="grid grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          <div v-for="d in [t.mon, t.tue, t.wed, t.thu, t.fri, t.sat, t.sun]" :key="d" class="text-lg font-black text-white text-center py-2 bg-blue-900">{{d}}</div>
          <div v-for="day in currentMonthDays" :key="day.date || Math.random()" @click="day.date && openSessionModal(day)" :class="[day.date ? 'cursor-pointer hover:bg-slate-50' : 'bg-slate-50/50', day.isToday ? 'bg-amber-400' : 'bg-white']" class="min-h-[120px] p-1 relative transition-colors">
            <template v-if="day.date">
              <div class="flex justify-between items-start mb-1">
                <span class="text-lg font-black px-1.5 py-0.5 rounded-md" :class="day.isToday ? 'bg-blue-800 text-white' : 'text-slate-400'">{{ day.dayNum }}</span>
              </div>
              <div class="space-y-1 flex flex-col">
                <div v-for="s in data.sessions.filter((ss:any) => ss.date === day.date && ss.studentId === data.currentStudentId)" :key="s.id" @click.stop="openSessionModal(s)" :class="[(s.status === 'leave' || s.status === 'cancelled') ? 'bg-slate-300 text-slate-500 opacity-70' : (!s._isPaid ? 'bg-rose-50 text-rose-700 border-rose-200 border-dashed' : (s.status === 'done' && s.date <= todayStr ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white border-slate-200 text-slate-700'))]" class="text-xs p-1.5 rounded-lg mb-1 shadow-sm border cursor-pointer flex flex-col gap-1 relative overflow-hidden">
                  <div class="flex flex-col gap-1 overflow-hidden">
                    <span class="font-black text-lg">{{ getTutorCourseName(s.tutorId) }}</span>
                    <span :class="getTutorColor(s.tutorId)" class="px-2 py-0.5 rounded text-base text-white font-black w-fit whitespace-nowrap shadow-sm">{{ getTutorName(s.tutorId) }}</span>
                  </div>
                  <div class="flex justify-between items-center opacity-60 font-medium">
                    <span>{{ s.startTime }}</span>
                    <span>{{ s.minutes }}m</span>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>

      <!-- 下個月日曆 -->
      <div class="bg-white rounded-3xl shadow-lg border border-slate-200 p-4">
        <div class="flex justify-between items-center mb-4 px-2">
          <h2 class="font-black text-slate-800 text-base"><i class="fa-solid fa-calendar-day text-blue-800 mr-1"></i> {{ nextMonthTitle }} ({{ t.nextMonthPreview }})</h2>
        </div>
        <div class="grid grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          <div v-for="d in [t.mon, t.tue, t.wed, t.thu, t.fri, t.sat, t.sun]" :key="d" class="text-lg font-black text-white text-center py-2 bg-blue-900">{{d}}</div>
          <div v-for="day in nextMonthDays" :key="day.date || Math.random()" @click="day.date && openSessionModal(day)" :class="[day.date ? 'cursor-pointer hover:bg-slate-50' : 'bg-slate-50/50', day.isToday ? 'bg-amber-400' : 'bg-white']" class="min-h-[120px] p-1 relative transition-colors">
            <template v-if="day.date">
              <div class="flex justify-between items-start mb-1">
                <span class="text-lg font-black px-1.5 py-0.5 rounded-md" :class="day.isToday ? 'bg-blue-800 text-white' : 'text-slate-400'">{{ day.dayNum }}</span>
              </div>
              <div class="space-y-1 flex flex-col">
                <div v-for="s in data.sessions.filter((ss:any) => ss.date === day.date && ss.studentId === data.currentStudentId)" :key="s.id" @click.stop="openSessionModal(s)" :class="[(s.status === 'leave' || s.status === 'cancelled') ? 'bg-slate-300 text-slate-500 opacity-70' : (!s._isPaid ? 'bg-rose-50 text-rose-700 border-rose-200 border-dashed' : (s.status === 'done' && s.date <= todayStr ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white border-slate-200 text-slate-700'))]" class="text-xs p-1.5 rounded-lg mb-1 shadow-sm border cursor-pointer flex flex-col gap-1 relative overflow-hidden">
                  <div class="flex flex-col gap-1 overflow-hidden">
                    <span class="font-black text-lg">{{ getTutorCourseName(s.tutorId) }}</span>
                    <span :class="getTutorColor(s.tutorId)" class="px-2 py-0.5 rounded text-base text-white font-black w-fit whitespace-nowrap shadow-sm">{{ getTutorName(s.tutorId) }}</span>
                  </div>
                  <div class="flex justify-between items-center opacity-60 font-medium">
                    <span>{{ s.startTime }}</span>
                    <span>{{ s.minutes }}m</span>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>

    <div v-if="sessionModal.show" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div class="bg-white rounded-[2rem] overflow-hidden w-full max-w-sm shadow-2xl scale-up-center">
        <div class="bg-blue-800 p-6 flex justify-between items-center">
          <h3 class="font-black text-xl text-white">{{ sessionModal.session.date }} {{ t.sessionSettings }}</h3>
          <button @click="sessionModal.show=false" class="text-white/60 hover:text-white"><i class="fa-solid fa-xmark text-xl"></i></button>
        </div>
        <div class="p-8 space-y-5 overflow-y-auto max-h-[60vh] pr-2 scrollbar-hide">
          <div class="grid grid-cols-2 gap-3">
            <div><label class="text-base font-black text-slate-400 uppercase block mb-2">{{ t.date }}</label><input type="date" v-model="sessionModal.session.date" class="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-3 text-sm font-black outline-blue-500"></div>
            <div><label class="text-base font-black text-slate-400 uppercase block mb-2">{{ t.startTime }}</label><input type="time" v-model="sessionModal.session.startTime" class="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-3 text-sm font-black outline-blue-500"></div>
          </div>
          <div><label class="text-base font-black text-slate-400 uppercase block mb-2">{{ t.tutor }}</label><div class="flex flex-wrap gap-2"><button v-for="t_item in data.config.students.find((s:any) => s.id === data.currentStudentId)?.tutors" :key="t_item.id" @click="sessionModal.session.tutorId = t_item.id" :class="sessionModal.session.tutorId === t_item.id ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-400'" class="flex-1 min-w-[80px] py-3 rounded-2xl text-xs font-black transition">{{ t_item.courseName }} / {{ t_item.name }}</button></div></div>
          <div><label class="text-base font-black text-slate-400 uppercase block mb-2">{{ t.duration }} ({{ t.minutes }})</label><div class="flex gap-2 mb-3"><button v-for="m in [60, 90, 120]" @click="sessionModal.session.minutes = m" :class="sessionModal.session.minutes === m ? 'border-blue-800 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-400'" class="flex-1 py-3 border-2 rounded-2xl text-sm font-black transition">{{ m }}</button><input type="number" v-model.number="sessionModal.session.minutes" class="w-24 bg-slate-50 border-2 border-slate-100 rounded-2xl px-3 py-3 text-sm font-black text-center outline-blue-500"></div></div>
          <div v-if="!data.sessions.some((s:any) => s.id === sessionModal.session.id)" class="p-4 bg-blue-50 rounded-3xl border border-blue-100"><label class="flex items-center gap-3 cursor-pointer"><input type="checkbox" v-model="sessionModal.isRepeat" class="w-5 h-5 accent-blue-800"><span class="text-sm font-black text-blue-900">{{ t.repeatWeekly }}</span></label><div v-if="sessionModal.isRepeat" class="mt-4 flex items-center gap-3 p-3 bg-white rounded-2xl shadow-sm"><span class="text-xs font-bold text-slate-500">{{ t.repeatCount }}：</span><input type="number" v-model.number="sessionModal.repeatCount" class="w-20 bg-slate-100 border-none rounded-xl p-2 text-center text-sm font-black"><span class="text-xs font-bold text-slate-500">{{ t.weeks }}</span></div></div>
          <div><label class="text-base font-black text-slate-400 uppercase block mb-2">{{ t.status }}</label><div class="flex gap-2"><button @click="sessionModal.session.status='done'" :class="sessionModal.session.status==='done' ? 'bg-emerald-500 text-white shadow-lg' : 'bg-slate-100 text-slate-400'" class="flex-1 py-3 rounded-2xl font-black text-xs transition">{{ t.statusDone }}</button><button @click="sessionModal.session.status='leave'" :class="sessionModal.session.status==='leave' ? 'bg-rose-500 text-white shadow-lg' : 'bg-slate-100 text-slate-400'" class="flex-1 py-3 rounded-2xl font-black text-xs transition">{{ t.statusLeave }}</button></div></div>
        </div>
        <div class="mt-8 flex gap-3"><button v-if="data.sessions.some((s:any) => s.id === sessionModal.session.id)" @click="const idx = data.sessions.findIndex((s:any) => s.id === sessionModal.session.id); data.sessions.splice(idx, 1); sessionModal.show = false;" class="w-14 h-14 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center"><i class="fa-solid fa-trash-can"></i></button><button @click="saveSession" class="flex-1 bg-blue-900 text-white rounded-2xl font-black shadow-xl active:scale-95 transition">{{ t.saveSession }}</button></div>
      </div>
    </div>

    <div v-if="paymentModal.show" class="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
      <div class="bg-white rounded-[2rem] p-8 w-full max-w-sm shadow-2xl scale-up-center">
        <h3 class="font-black text-4xl text-slate-800 mb-6">{{ t.payment }}</h3>
        <div class="space-y-4">
          <div><label class="text-base font-black text-slate-400 block mb-2">{{ t.payToWhom }}</label><select v-model="paymentModal.tutorId" class="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-3 text-sm font-black"><option value="" disabled>{{ t.prompt }}</option><option v-for="tr in data.config.students.find((s:any) => s.id === data.currentStudentId)?.tutors" :key="tr.id" :value="tr.id">{{ tr.name }} ({{ tr.courseName }})</option></select></div>
          <div><label class="text-base font-black text-slate-400 block mb-2">{{ t.payDate }}</label><input type="date" v-model="paymentModal.date" class="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-3 text-sm font-black"></div>
          <div><label class="text-base font-black text-slate-400 block mb-2">{{ t.payAmount }} (TWD)</label><input type="number" v-model.number="paymentModal.amount" class="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl p-4 text-xl font-black text-blue-800"></div>
        </div>
        <div class="mt-8 flex gap-3"><button @click="paymentModal.show=false" class="flex-1 py-4 bg-slate-100 text-slate-400 rounded-2xl font-black text-sm">{{ t.cancel }}</button><button @click="savePayment" class="flex-[2] py-4 bg-amber-400 text-blue-900 rounded-2xl font-black shadow-lg">{{ t.confirmPayment }}</button></div>
      </div>
    </div>
  </div>
</template>
