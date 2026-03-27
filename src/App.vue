<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, computed, toRaw, nextTick } from 'vue';
import { auth, loginWithGoogle, logout, onAuthStateChanged, db, handleFirestoreError, OperationType, isConfigMissing } from './firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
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

const pageTitles: Record<string, string> = {
  mounjaro: '猛健樂記錄幫手',
  tutor: '家教管家',
  car: '汽車油耗統計',
  accounting: '生活記帳模組',
  pending: '擴充功能'
};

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
  showAlert('刪除成功', '資料已從系統中移除。', 'success');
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
      allData.value = JSON.parse(local);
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
        showAlert('同步失敗', '無法將資料儲存至雲端，請檢查您的權限或網路連線。', 'error');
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
    showAlert('設定未完成', 'Firebase 設定尚未完成。請先在專案設定中填入正確的 Firebase API 金鑰。', 'error');
    return;
  }
  try {
    await loginWithGoogle();
  } catch (err: any) {
    console.error('Login error:', err);
    let msg = '無法透過 Google 登入，請稍後再試。';
    if (err.code === 'auth/popup-blocked') {
      msg = '登入視窗被瀏覽器攔截，請允許彈出視窗後再試一次。';
    } else if (err.code === 'auth/network-request-failed') {
      msg = '網路連線失敗，請檢查您的網路設定。';
    } else if (err.message?.includes('cross-origin')) {
      msg = '由於瀏覽器安全限制（如 Safari 阻擋第三方 Cookie），登入失敗。請嘗試點擊右上角「在新分頁開啟」後再登入。';
    }
    showAlert('登入失敗', msg, 'error');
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
        allData.value = JSON.parse(incomingCloud);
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
        showConfirm('雲端同步', '偵測到本地已有資料，是否要將資料同步至雲端？', async () => {
          await saveData();
          showAlert('同步成功', '您的資料已成功備份至雲端。', 'success');
        });
      }
    }
  }, (err) => {
    syncStatus.value = 'error';
    try {
      handleFirestoreError(err, OperationType.GET, `userData/${user.uid}`);
    } catch (fErr: any) {
      lastError.value = fErr.message;
      showAlert('同步錯誤', '讀取雲端資料時發生錯誤。', 'error');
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
  fetchConfig();
  
  window.addEventListener('beforeunload', handleBeforeUnload);
  
  onAuthStateChanged(auth, async (user) => {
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
    allData.value = JSON.parse(ev.target.result);
    alert('✅ 全局數據已還原');
  };
  r.readAsText(e.target.files[0]);
};

const clearModule = () => {
  const p = activePage.value;
  openDeleteModal('module', null, null, { name: pageTitles[p] });
  // Override confirm for module reset
  deleteModal.value.type = 'module';
  deleteModal.value.data = { name: pageTitles[p] };
  
  // We need a special handler for module reset, or just use the existing confirmDelete with logic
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
  showAlert('重置成功', `[${pageTitles[p]}] 模組已恢復初始狀態。`, 'success');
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
            Google 登入
          </button>
          <button @click="showAlert('登入幫助', '如果您在 iPhone 或 Safari 上無法登入，請點擊右上角的「在新分頁開啟」圖示後再試一次。這是因為瀏覽器限制了在小視窗中的登入行為。', 'info')" class="text-[8px] text-blue-300 underline opacity-60 hover:opacity-100">
            登入有問題？
          </button>
        </div>
        <button v-else @click="handleLogout" class="px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 transition text-[10px] font-black opacity-60">
          登出
        </button>
      </div>
      <div class="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-900/50 border border-blue-400/30 shadow-inner">
        <span class="relative flex h-2 w-2">
          <span v-if="syncStatus === 'syncing'" class="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2" :class="syncStatus === 'synced' ? 'bg-emerald-400' : (syncStatus === 'pending' ? 'bg-amber-400' : 'bg-rose-400')"></span>
        </span>
        <span class="text-[10px] font-black tracking-tighter uppercase flex items-center gap-1" :class="syncStatus === 'synced' ? 'text-emerald-400' : (syncStatus === 'pending' ? 'text-amber-400' : 'text-rose-400')">
          <i class="fa-solid" :class="syncStatus === 'synced' ? 'fa-cloud-check' : (syncStatus === 'pending' ? 'fa-clock' : 'fa-cloud-arrow-up animate-bounce')"></i>
          {{ syncStatus === 'synced' ? '雲端已同步' : (syncStatus === 'pending' ? '等待同步 (10s)' : '同步中...') }}
        </span>
        <button v-if="syncStatus === 'pending'" @click="saveData" class="ml-1 text-[9px] bg-amber-400 text-blue-900 px-1.5 py-0.5 rounded font-black hover:bg-amber-300 transition shadow-sm border border-amber-600/30">
          立即同步
        </button>
      </div>
    </div>
    </header>

    <aside v-if="isMenuOpen" class="fixed inset-0 z-[60] flex">
      <div class="w-64 bg-slate-900 text-white shadow-2xl p-6 flex flex-col gap-4 border-r border-blue-900/50">
        <h2 class="text-xl font-black border-b border-slate-700 pb-4 text-amber-500 tracking-widest">選單</h2>
        <nav class="flex flex-col gap-2 text-sm overflow-y-auto">
          <div v-for="(title, key) in pageTitles" :key="key" @click="changePage(key)"
            :class="activePage === key ? 'bg-amber-500 text-blue-900 font-bold' : 'hover:bg-blue-800'"
            class="flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-all duration-300">
            <i :class="getIcon(key)" class="w-5 text-center"></i> {{ title }}
          </div>
        </nav>
        <div class="mt-auto pt-4 border-t border-slate-700 text-[10px] opacity-60 space-y-2">
          <div class="text-blue-300 font-bold">App {{ versions.detail }}</div>
          <div>作者: yeufarn by Gemini 3 Flash</div>
          <button @click="exportAll" class="text-emerald-400 block hover:underline mt-4">導出全局備份</button>
          <label class="text-blue-400 block cursor-pointer hover:underline">導入全局備份<input type="file" class="hidden" @change="importAll"></label>
        </div>
      </div>
      <div @click="isMenuOpen = false" class="flex-1 bg-blue-900/40 backdrop-blur-sm"></div>
    </aside>

    <main class="p-3 md:p-6 max-w-5xl mx-auto flex-1 w-full pb-10">
      <Mounjaro v-if="activePage === 'mounjaro'" :data="allData.mounjaro" @open-delete="openDeleteModal" @show-alert="showAlert" />
      <Tutor v-if="activePage === 'tutor'" :data="allData.tutor" @open-delete="openDeleteModal" @show-alert="showAlert" @show-prompt="showPrompt" @show-confirm="showConfirm" />
      <Car v-if="activePage === 'car'" :data="allData.car" @open-delete="openDeleteModal" @show-alert="showAlert" @show-confirm="showConfirm" />
      <div v-if="activePage === 'accounting'" class="p-10 text-center text-slate-400 font-bold">記帳模組開發中...</div>
      <div v-if="activePage === 'pending'" class="p-10 text-center text-slate-400 font-bold">擴充功能開發中...</div>
    </main>

    <DeleteModal v-if="deleteModal.show" :modal="deleteModal" @close="deleteModal.show = false" @confirm="handleConfirmAction" />
    <AlertModal v-if="alertModal.show" :title="alertModal.title" :message="alertModal.message" :type="alertModal.type" @close="alertModal.show = false" />
    <PromptModal v-if="promptModal.show" :title="promptModal.title" :placeholder="promptModal.placeholder" @close="promptModal.show = false" @confirm="handlePromptConfirm" />
    <ConfirmModal v-if="confirmModal.show" :title="confirmModal.title" :message="confirmModal.message" @close="confirmModal.show = false" @confirm="handleConfirmModal" />

    <footer class="p-6 border-t border-blue-100 bg-white/80 backdrop-blur">
      <div class="max-w-5xl mx-auto flex justify-end">
        <button @click="clearModule" class="text-slate-400 text-[11px] md:text-xs font-bold underline flex items-center gap-1 hover:text-rose-600 transition p-2">
          <i class="fa-solid fa-trash-can"></i> 重置 [{{ pageTitles[activePage] }}] 模組資料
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
