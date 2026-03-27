<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, computed, toRaw, nextTick } from 'vue';
import { auth, loginWithGoogle, logout, onAuthStateChanged, db, handleFirestoreError, OperationType, isConfigMissing } from './firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { t, setLanguage, getLanguage, type Language } from './i18n';
import Mounjaro from './components/Mounjaro.vue';
import Tutor from './components/Tutor.vue';
import Car from './components/Car.vue';
import DeleteModal from './components/DeleteModal.vue';
import AlertModal from './components/AlertModal.vue';
import PromptModal from './components/PromptModal.vue';
import ConfirmModal from './components/ConfirmModal.vue';

const isMenuOpen = ref(false);
const activePage = ref(localStorage.getItem('lastActivePage') || 'mounjaro');
const syncStatus = ref('loading');
const syncTimeout = ref<any>(null);
const versions = ref<any>({});
const currentUser = ref<any>(null);
const unsubscribeData = ref<any>(null);
const isRemoteUpdate = ref(false);
const syncTimer = ref<any>(null);
const lastError = ref<string | null>(null);

const DEFAULT_DATA = {
  mounjaro: { users: [], pens: [] },
  car: { vehicles: [], records: [] },
  tutor: { 
    currentStudentId: null,
    currentYearMonth: new Date().toISOString().slice(0, 7),
    config: { tutors: [], students: [] },
    sessions: [],
    payments: []
  }
};

const allData = ref(JSON.parse(JSON.stringify(DEFAULT_DATA)));

const ensureDataStructure = (data: any) => {
  if (!data || typeof data !== 'object') return JSON.parse(JSON.stringify(DEFAULT_DATA));
  
  const safeData = JSON.parse(JSON.stringify(DEFAULT_DATA));
  
  if (data.mounjaro && typeof data.mounjaro === 'object') {
    safeData.mounjaro = {
      users: Array.isArray(data.mounjaro.users) ? data.mounjaro.users : safeData.mounjaro.users,
      pens: Array.isArray(data.mounjaro.pens) ? data.mounjaro.pens : safeData.mounjaro.pens
    };
  }
  
  if (data.car && typeof data.car === 'object') {
    safeData.car = {
      vehicles: Array.isArray(data.car.vehicles) ? data.car.vehicles : safeData.car.vehicles,
      records: Array.isArray(data.car.records) ? data.car.records : safeData.car.records
    };
  }
  
  if (data.tutor && typeof data.tutor === 'object') {
    safeData.tutor = {
      currentStudentId: data.tutor.currentStudentId !== undefined ? data.tutor.currentStudentId : safeData.tutor.currentStudentId,
      currentYearMonth: data.tutor.currentYearMonth || safeData.tutor.currentYearMonth,
      config: {
        tutors: Array.isArray(data.tutor.config?.tutors) ? data.tutor.config.tutors : safeData.tutor.config.tutors,
        students: Array.isArray(data.tutor.config?.students) ? data.tutor.config.students : safeData.tutor.config.students
      },
      sessions: Array.isArray(data.tutor.sessions) ? data.tutor.sessions : safeData.tutor.sessions,
      payments: Array.isArray(data.tutor.payments) ? data.tutor.payments : safeData.tutor.payments
    };
  }
  
  return safeData;
};

const pageTitles = computed<Record<string, string>>(() => ({
  mounjaro: t.value.moduleMounjaro,
  tutor: t.value.moduleTutor,
  car: t.value.moduleCar,
  accounting: t.value.moduleAccounting,
  pending: t.value.modulePending
}));

const deleteModal = ref({ show: false, type: '', target: null as any, index: null as number | null, data: null as any });
const alertModal = ref({ show: false, title: '', message: '', type: 'info' as any });
const promptModal = ref({ show: false, title: '', placeholder: '', onConfirm: null as any });
const confirmModal = ref({ show: false, title: '', message: '', onConfirm: null as any });

const openDeleteModal = (type: string, target: any, index: number | null = null, data: any = null) => {
  deleteModal.value = { show: true, type, target, index, data };
};

const showAlert = (title: string, message: string, type: 'info' | 'error' | 'success' = 'info') => {
  alertModal.value = { show: true, title, message, type };
};

const showPrompt = (title: string, placeholder: string, onConfirm: (val: string) => void) => {
  promptModal.value = { show: true, title, placeholder, onConfirm };
};

const showConfirm = (title: string, message: string, onConfirm: () => void) => {
  confirmModal.value = { show: true, title, message, onConfirm };
};

const confirmDelete = () => {
  const { type, target, index, data } = deleteModal.value;
  if (target && index !== null) {
    target.splice(index, 1);
  } else if (type === 'pen' && data) {
    const idx = allData.value.mounjaro.pens.findIndex((p: any) => p.id === data.id);
    if (idx !== -1) allData.value.mounjaro.pens.splice(idx, 1);
  }
  deleteModal.value.show = false;
  showAlert(t.value.confirmDelete, t.value.confirmDeleteMsg, 'success');
};

const handlePromptConfirm = (val: string) => {
  if (promptModal.value.onConfirm) {
    promptModal.value.onConfirm(val);
  }
  promptModal.value.show = false;
};

const fetchConfig = async () => {
  try {
    // Frequency limit: Add a 1-second delay
    await new Promise(resolve => setTimeout(resolve, 1000));
    const res = await fetch('/api/config');
    versions.value = await res.json();
  } catch (err) {
    console.error('Failed to fetch config', err);
  }
};

const fetchData = async () => {
  if (currentUser.value) {
    // Data is handled by onSnapshot for logged in users
    return;
  }
  // Guest mode: Load from localStorage instead of shared server
  const local = localStorage.getItem('guestData');
  if (local) {
    try {
      const parsed = JSON.parse(local);
      allData.value = ensureDataStructure(parsed);
      syncStatus.value = 'synced';
    } catch (e) {
      allData.value = JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
  } else {
    allData.value = JSON.parse(JSON.stringify(DEFAULT_DATA));
    syncStatus.value = 'synced';
  }
};

const saveData = async () => {
  if (syncTimer.value) {
    clearTimeout(syncTimer.value);
    syncTimer.value = null;
  }
  
  // Frequency limit: Add a 1-second delay to maintain low load stability
  await new Promise(resolve => setTimeout(resolve, 1000));

  if (currentUser.value) {
    if (isRemoteUpdate.value) return;
    syncStatus.value = 'syncing';
    try {
      const userDoc = doc(db, 'userData', currentUser.value.uid);
      await setDoc(userDoc, {
        ...toRaw(allData.value),
        updatedAt: serverTimestamp()
      }, { merge: true });
      syncStatus.value = 'synced';
    } catch (err) {
      syncStatus.value = 'error';
      try {
        handleFirestoreError(err, OperationType.WRITE, `userData/${currentUser.value.uid}`);
      } catch (fErr: any) {
        lastError.value = fErr.message;
        showAlert(t.value.syncError, t.value.syncErrorMsg, 'error');
      }
    }
    return;
  }

  // Guest mode: Save to localStorage
  syncStatus.value = 'syncing';
  localStorage.setItem('guestData', JSON.stringify(toRaw(allData.value)));
  setTimeout(() => {
    syncStatus.value = 'synced';
  }, 500);
};

const handleLogin = async () => {
  if (isConfigMissing) {
    showAlert(t.value.settingIncomplete, t.value.settingIncompleteMsg, 'error');
    return;
  }
  try {
    await loginWithGoogle();
  } catch (err: any) {
    console.error('Login error:', err);
    let msg = t.value.loginErrorMsg;
    if (err.code === 'auth/popup-blocked') {
      msg = t.value.loginBlocked;
    } else if (err.code === 'auth/network-request-failed') {
      msg = t.value.networkError;
    } else if (err.message?.includes('cross-origin')) {
      msg = t.value.crossOriginError;
    }
    showAlert(t.value.loginError, msg, 'error');
  }
};

const handleLogout = async () => {
  try {
    await logout();
    allData.value = JSON.parse(JSON.stringify(DEFAULT_DATA));
    fetchData(); // Load local data back
  } catch (err) {
    showAlert('登出失敗', '無法登出，請稍後再試。', 'error');
  }
};

const setupCloudSync = (user: any) => {
  if (unsubscribeData.value) unsubscribeData.value();
  
  const userDoc = doc(db, 'userData', user.uid);
  unsubscribeData.value = onSnapshot(userDoc, async (snapshot) => {
    // Ignore local changes that haven't reached the server yet to avoid flickering
    if (snapshot.metadata.hasPendingWrites) return;

    if (snapshot.exists()) {
      const cloudData = snapshot.data();
      const { updatedAt, ...dataOnly } = cloudData;
      
      // Compare to avoid unnecessary reactive triggers
      const currentLocal = JSON.stringify(toRaw(allData.value));
      const incomingCloud = JSON.stringify(dataOnly);
      
      if (currentLocal !== incomingCloud) {
        isRemoteUpdate.value = true;
        const parsed = JSON.parse(incomingCloud);
        allData.value = ensureDataStructure(parsed);
        nextTick(() => {
          isRemoteUpdate.value = false;
        });
      }
      syncStatus.value = 'synced';
    } else {
      // New user on cloud, check if we should migrate local data
      const localData = toRaw(allData.value);
      const hasLocalData = localData.mounjaro.pens.length > 0 || localData.car.records.length > 0 || localData.tutor.sessions.length > 0;
      
      if (hasLocalData) {
        showConfirm(t.value.cloudSync, t.value.cloudSyncMsg, async () => {
          await saveData();
          showAlert(t.value.syncSuccess, t.value.syncSuccessMsg, 'success');
        });
      }
    }
  }, (err) => {
    syncStatus.value = 'error';
    try {
      handleFirestoreError(err, OperationType.GET, `userData/${user.uid}`);
    } catch (fErr: any) {
      lastError.value = fErr.message;
      showAlert(t.value.syncError, t.value.syncErrorMsg, 'error');
    }
  });
};

const handleBeforeUnload = () => {
  if (syncStatus.value === 'pending' || syncStatus.value === 'syncing') {
    // Note: This might not always complete if the browser closes too fast, 
    // but it's the best we can do for a web app without a dedicated sync service.
    saveData();
  }
};

onMounted(() => {
  console.log('App mounted, initializing...');
  fetchConfig();
  
  window.addEventListener('beforeunload', handleBeforeUnload);
  
  // Safety timeout: if sync takes too long, fallback to guest mode
  syncTimeout.value = setTimeout(() => {
    if (syncStatus.value === 'loading') {
      console.warn('Sync timeout reached, falling back to guest mode');
      syncStatus.value = 'synced';
      if (!currentUser.value) fetchData();
    }
  }, 8000);

  if (auth) {
    console.log('Firebase Auth detected, setting up listener...');
    onAuthStateChanged(auth, async (user) => {
      console.log('Auth state changed:', user ? 'Logged in' : 'Guest');
      if (syncTimeout.value) clearTimeout(syncTimeout.value);
      
      currentUser.value = user;
      if (user) {
        // Save user profile
        try {
          await setDoc(doc(db, 'users', user.uid), {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
            lastLogin: new Date().toISOString()
          }, { merge: true });
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
          } catch (fErr: any) {
            lastError.value = fErr.message;
          }
        }
        
        setupCloudSync(user);
      } else {
        if (unsubscribeData.value) unsubscribeData.value();
        fetchData(); // Load guest data from localStorage
      }
    });
  } else {
    fetchData(); // Load guest data if Firebase is not initialized
  }
});

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload);
});

watch(allData, () => {
  if (isRemoteUpdate.value) return;
  
  syncStatus.value = 'pending'; 
  if (syncTimer.value) clearTimeout(syncTimer.value);
  
  syncTimer.value = setTimeout(() => {
    saveData();
  }, 10000); // 10 seconds debounce
}, { deep: true });

const changePage = (p: string) => {
  isMenuOpen.value = false;
  activePage.value = p;
  localStorage.setItem('lastActivePage', p);
};

const getIcon = (k: string) => {
  const icons: Record<string, string> = {
    mounjaro: 'fa-solid fa-syringe',
    tutor: 'fa-solid fa-calendar-check',
    car: 'fa-solid fa-gas-pump',
    accounting: 'fa-solid fa-wallet',
    pending: 'fa-solid fa-ellipsis'
  };
  return icons[k] || '';
};

const exportAll = () => {
  const b = new Blob([JSON.stringify(allData.value)], { type: "application/json" });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b);
  a.download = "full_life_backup.json";
  a.click();
};

const importAll = (e: any) => {
  const r = new FileReader();
  r.onload = (ev: any) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      allData.value = ensureDataStructure(parsed);
      showAlert(t.value.success, '✅ 全局數據已還原', 'success');
    } catch (err) {
      showAlert(t.value.error, '導入失敗：格式不正確', 'error');
    }
  };
  r.readAsText(e.target.files[0]);
};

const clearModule = () => {
  const p = activePage.value;
  openDeleteModal('module', null, null, { name: pageTitles.value[p] });
  // Override confirm for module reset
  deleteModal.value.type = 'module';
  deleteModal.value.data = { name: pageTitles.value[p] };
};

const confirmModuleReset = () => {
  const p = activePage.value;
  if (p === 'mounjaro') {
    allData.value.mounjaro = { users: [{ id: 1, name: '施打人 A', color: 'bg-blue-50' }], pens: [] };
  } else if (p === 'car') {
    allData.value.car = { vehicles: [], records: [] };
  } else if (p === 'tutor') {
    allData.value.tutor = {
      currentStudentId: null,
      currentYearMonth: new Date().toISOString().slice(0, 7),
      config: { tutors: [], students: [] },
      sessions: [],
      payments: []
    };
  }
  deleteModal.value.show = false;
  showAlert(t.value.confirmReset, t.value.confirmResetMsg.replace('{name}', pageTitles.value[p]), 'success');
};

const handleConfirmAction = () => {
  if (deleteModal.value.type === 'module') {
    confirmModuleReset();
  } else {
    confirmDelete();
  }
};

const handleConfirmModal = () => {
  if (confirmModal.value.onConfirm) {
    confirmModal.value.onConfirm();
  }
  confirmModal.value.show = false;
};
</script>

<template>
  <div class="flex flex-col min-h-screen bg-blue-50/30 text-slate-800 font-sans">
    <header class="bg-blue-900 text-white p-4 shadow-lg flex items-center justify-between sticky top-0 z-50">
      <div class="flex items-center gap-4">
        <button @click="isMenuOpen = !isMenuOpen" class="text-xl p-2 hover:bg-blue-800 rounded transition">
          <i class="fa-solid fa-bars"></i>
        </button>
        <div class="flex flex-col">
          <h1 class="font-black text-xl md:text-2xl leading-tight">KKLife {{ versions.main }}</h1>
          <h2 class="text-[10px] md:text-xs text-blue-200 font-bold opacity-80 tracking-wide">
            <i class="fa-solid fa-chevron-right text-[8px] mr-1"></i>{{ pageTitles[activePage] }} {{ versions[activePage] }}
          </h2>
        </div>
      </div>
      <div class="flex items-center gap-3">
      <div v-if="currentUser" class="hidden lg:flex items-center gap-2 text-[10px] font-bold text-blue-200 opacity-60">
        <img :src="currentUser.photoURL" class="w-5 h-5 rounded-full border border-blue-400" referrerpolicy="no-referrer">
        {{ currentUser.email }}
      </div>
      <div class="flex items-center gap-1">
        <div v-if="!currentUser" class="flex flex-col items-end gap-1">
          <button @click="handleLogin" class="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 transition text-[10px] font-black">
            {{ t.login }}
          </button>
          <button @click="showAlert(t.loginHelp, '如果您在 iPhone 或 Safari 上無法登入，請點擊右上角的「在新分頁開啟」圖示後再試一次。這是因為瀏覽器限制了在小視窗中的登入行為。', 'info')" class="text-[8px] text-blue-300 underline opacity-60 hover:opacity-100">
            {{ t.loginHelp }}
          </button>
        </div>
        <button v-else @click="handleLogout" class="px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 transition text-[10px] font-black opacity-60">
          {{ t.logout }}
        </button>
      </div>
      <div class="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-900/50 border border-blue-400/30 shadow-inner">
        <span class="relative flex h-2 w-2">
          <span v-if="syncStatus === 'syncing'" class="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2" :class="syncStatus === 'synced' ? 'bg-emerald-400' : (syncStatus === 'pending' ? 'bg-amber-400' : 'bg-rose-400')"></span>
        </span>
        <span class="text-[10px] font-black tracking-tighter uppercase flex items-center gap-1" :class="syncStatus === 'synced' ? 'text-emerald-400' : (syncStatus === 'pending' ? 'text-amber-400' : 'text-rose-400')">
          <i class="fa-solid" :class="syncStatus === 'synced' ? 'fa-cloud-check' : (syncStatus === 'pending' ? 'fa-clock' : 'fa-cloud-arrow-up animate-bounce')"></i>
          {{ syncStatus === 'synced' ? t.synced : (syncStatus === 'pending' ? t.pendingSync : t.syncing) }}
        </span>
        <button v-if="syncStatus === 'pending'" @click="saveData" class="ml-1 text-[9px] bg-amber-400 text-blue-900 px-1.5 py-0.5 rounded font-black hover:bg-amber-300 transition shadow-sm border border-amber-600/30">
          {{ t.syncNow }}
        </button>
      </div>
    </div>
    </header>

    <aside v-if="isMenuOpen" class="fixed inset-0 z-[60] flex">
      <div class="w-64 bg-slate-900 text-white shadow-2xl p-6 flex flex-col gap-4 border-r border-blue-900/50">
        <h2 class="text-xl font-black border-b border-slate-700 pb-4 text-amber-500 tracking-widest">{{ t.menu }}</h2>
        <nav class="flex flex-col gap-2 text-sm overflow-y-auto">
          <div v-for="(title, key) in pageTitles" :key="key" @click="changePage(key)"
            :class="activePage === key ? 'bg-amber-500 text-blue-900 font-bold' : 'hover:bg-blue-800'"
            class="flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all duration-300">
            <i :class="getIcon(key)" class="w-5 text-center"></i> {{ title }}
          </div>
        </nav>
        
        <div class="mt-4 pt-4 border-t border-slate-700">
          <div class="flex flex-col gap-2">
            <button v-for="lang in (['zh-TW', 'ja', 'en'] as Language[])" :key="lang"
              @click="setLanguage(lang)"
              :class="getLanguage() === lang ? 'text-amber-500 font-bold' : 'text-slate-400 hover:text-white'"
              class="text-xs text-left px-2 py-1 transition-colors">
              <i class="fa-solid fa-language mr-2"></i>
              {{ lang === 'zh-TW' ? '繁體中文' : (lang === 'ja' ? '日本語' : 'English') }}
            </button>
          </div>
        </div>

        <div class="mt-auto pt-4 border-t border-slate-700 text-[10px] opacity-60 space-y-2">
          <div class="text-blue-300 font-bold">App {{ versions.detail }}</div>
          <div>{{ t.author }}: yeufarn by Gemini 3 Flash</div>
          <button @click="exportAll" class="text-emerald-400 block hover:underline mt-4">{{ t.exportBackup }}</button>
          <label class="text-blue-400 block cursor-pointer hover:underline">{{ t.importBackup }}<input type="file" class="hidden" @change="importAll"></label>
        </div>
      </div>
      <div @click="isMenuOpen = false" class="flex-1 bg-blue-900/40 backdrop-blur-sm"></div>
    </aside>

    <main v-if="allData" class="p-3 md:p-6 max-w-5xl mx-auto flex-1 w-full pb-10">
      <Mounjaro v-if="activePage === 'mounjaro' && allData.mounjaro" :data="allData.mounjaro" @open-delete="openDeleteModal" @show-alert="showAlert" />
      <Tutor v-if="activePage === 'tutor' && allData.tutor" :data="allData.tutor" @open-delete="openDeleteModal" @show-alert="showAlert" @show-prompt="showPrompt" @show-confirm="showConfirm" />
      <Car v-if="activePage === 'car' && allData.car" :data="allData.car" @open-delete="openDeleteModal" @show-alert="showAlert" @show-confirm="showConfirm" />
      <div v-if="activePage === 'accounting'" class="p-10 text-center text-slate-400 font-bold">{{ t.developing.replace('{name}', t.moduleAccounting) }}</div>
      <div v-if="activePage === 'pending'" class="p-10 text-center text-slate-400 font-bold">{{ t.developing.replace('{name}', t.modulePending) }}</div>
    </main>

    <DeleteModal v-if="deleteModal.show" :modal="deleteModal" @close="deleteModal.show = false" @confirm="handleConfirmAction" />
    <AlertModal v-if="alertModal.show" :title="alertModal.title" :message="alertModal.message" :type="alertModal.type" @close="alertModal.show = false" />
    <PromptModal v-if="promptModal.show" :title="promptModal.title" :placeholder="promptModal.placeholder" @close="promptModal.show = false" @confirm="handlePromptConfirm" />
    <ConfirmModal v-if="confirmModal.show" :title="confirmModal.title" :message="confirmModal.message" @close="confirmModal.show = false" @confirm="handleConfirmModal" />

    <footer class="p-6 border-t border-blue-100 bg-white/80 backdrop-blur">
      <div class="max-w-5xl mx-auto flex justify-end">
        <button @click="clearModule" class="text-slate-400 text-[11px] md:text-xs font-bold underline flex items-center gap-1 hover:text-rose-600 transition p-2">
          <i class="fa-solid fa-trash-can"></i> {{ t.resetModule.replace('{name}', pageTitles[activePage]) }}
        </button>
      </div>
    </footer>
  </div>
</template>

<style>
@import "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css";

.scale-up-center {
  animation: scale-up-center 0.2s cubic-bezier(0.390, 0.575, 0.565, 1.000) both;
}

@keyframes scale-up-center {
  0% { transform: scale(0.5); }
  100% { transform: scale(1); }
}

.scrollbar-hide::-webkit-scrollbar {
  display: none;
}
.scrollbar-hide {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>
