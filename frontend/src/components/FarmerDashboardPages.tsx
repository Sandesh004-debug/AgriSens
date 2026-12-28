import { ReadingHistory, measurement } from './SensorTools';
import React, { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CloudSun,
  Droplets,
  Leaf,
  MapPin,
  Plus,
  Save,
  Sprout,
  Thermometer,
  Trash2,
  Users,
  Wheat,
  X,
} from 'lucide-react';
import type {
  AppUser,
  FarmerCrop,
  FarmerCropStatus,
  FarmerFarm,
  FarmerNotification,
  FarmActivityType,
  FarmDiaryEntry,
  FarmingTask,
  SoilTelemetryReading,
  WeatherForecastData,
} from '../types';
import { TRANSLATIONS } from '../data/translations';
import type { Language } from '../data/translations';
import type { FarmerPage } from './FarmerDashboard';

interface FarmerDashboardPagesProps {
  page: FarmerPage;
  currentUser: AppUser;
  lang: Language;
  selectedDistrict: string;
  selectedFarmId: string;
  farms: FarmerFarm[];
  onSelectFarm: (farmId: string) => void;
  onNavigate: (page: FarmerPage) => void;
  onFarmChanged: () => void;
  onUnreadCountChange: (count: number) => void;
  onSetLang: (lang: Language) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

interface FarmerApiResult<T = unknown> {
  success: boolean;
  error?: string;
  data?: T;
  [key: string]: unknown;
}

interface FarmDraft {
  name: string;
  location: string;
  province: string;
  district: string;
  municipality: string;
  region: FarmerFarm['region'];
  landArea: string;
  landAreaUnit: FarmerFarm['landAreaUnit'];
  soilType: string;
  soilNotes: string;
  latitude: string;
  longitude: string;
  primaryCrops: string;
  isPrimary: boolean;
}

interface CropDraft {
  farmId: string;
  name: string;
  variety: string;
  plantingDate: string;
  expectedHarvestDate: string;
  landArea: string;
  status: FarmerCropStatus;
  notes: string;
}

interface DiaryDraft {
  date: string;
  activityType: FarmActivityType;
  cropName: string;
  plotName: string;
  costNpr: string;
  laborCount: string;
  notes: string;
}

interface TaskDraft {
  farmId: string;
  title: string;
  category: FarmingTask['category'];
  dueDate: string;
  notes: string;
}

interface SoilResponse {
  success: boolean;
  device: { deviceId: string; name?: string; status: string; lastPingTime?: string } | null;
  reading: SoilTelemetryReading | null;
  historyAvailable: boolean;
  history?: SoilTelemetryReading[];
}

const fieldClass = 'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50';
const cardClass = 'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm';
const today = () => new Date().toISOString().slice(0, 10);

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    throw new Error('The AgriSense API returned a web page instead of JSON. Restart the backend so its API routes are loaded.');
  }
  let data: FarmerApiResult<T>;
  try {
    data = await response.json() as FarmerApiResult<T>;
  } catch {
    throw new Error('The AgriSense API returned invalid JSON.');
  }
  if (!response.ok || data.success === false) {
    throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
  }
  return data as T;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function emptyFarmDraft(district: string): FarmDraft {
  return {
    name: '',
    location: '',
    province: '',
    district,
    municipality: '',
    region: 'Terai',
    landArea: '',
    landAreaUnit: 'Ropani',
    soilType: '',
    soilNotes: '',
    latitude: '',
    longitude: '',
    primaryCrops: '',
    isPrimary: false,
  };
}

const emptyCropDraft = (farmId: string): CropDraft => ({
  farmId,
  name: '',
  variety: '',
  plantingDate: today(),
  expectedHarvestDate: '',
  landArea: '',
  status: 'growing',
  notes: '',
});

const emptyDiaryDraft = (): DiaryDraft => ({
  date: today(),
  activityType: 'Seed Sowing / Transplanting',
  cropName: '',
  plotName: '',
  costNpr: '',
  laborCount: '',
  notes: '',
});

const emptyTaskDraft = (farmId: string): TaskDraft => ({
  farmId,
  title: '',
  category: 'Other',
  dueDate: today(),
  notes: '',
});

function SectionHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <h2 className="text-xl font-bold text-stone-900">{title}</h2>
      {action}
    </div>
  );
}

function InlineError({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{children}</div>;
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-5 py-10 text-center">
      <Leaf className="mx-auto h-8 w-8 text-emerald-700" />
      <h3 className="mt-3 font-semibold text-stone-900">{title}</h3>
      <p className="mx-auto mt-1 max-w-lg text-sm text-stone-600">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export const FarmerDashboardPages: React.FC<FarmerDashboardPagesProps> = ({
  page,
  currentUser,
  lang,
  selectedDistrict,
  selectedFarmId,
  farms,
  onSelectFarm,
  onNavigate,
  onFarmChanged,
  onUnreadCountChange,
  onSetLang,
  theme,
  onToggleTheme,
}) => {
  const isEnglish = lang === 'en';
  const t = TRANSLATIONS[lang];
  const farmerId = currentUser.farmerId ?? '';
  const [crops, setCrops] = useState<FarmerCrop[]>([]);
  const [diary, setDiary] = useState<FarmDiaryEntry[]>([]);
  const [tasks, setTasks] = useState<FarmingTask[]>([]);
  const [notifications, setNotifications] = useState<FarmerNotification[]>([]);
  const [savedRecommendations, setSavedRecommendations] = useState<Array<{ id: string; type: string }>>([]);
  const [weather, setWeather] = useState<WeatherForecastData | null>(null);
  const [soil, setSoil] = useState<SoilResponse | null>(null);
  const [profile, setProfile] = useState<AppUser>(currentUser);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FarmerCropStatus | 'all'>('all');
  const [diaryFilter, setDiaryFilter] = useState('all');
  const [farmFormOpen, setFarmFormOpen] = useState(false);
  const [editingFarmId, setEditingFarmId] = useState<string | null>(null);
  const [farmDraft, setFarmDraft] = useState<FarmDraft>(() => emptyFarmDraft(''));
  const [cropFormOpen, setCropFormOpen] = useState(false);
  const [editingCropId, setEditingCropId] = useState<string | null>(null);
  const [cropDraft, setCropDraft] = useState<CropDraft>(() => emptyCropDraft(''));
  const [diaryFormOpen, setDiaryFormOpen] = useState(false);
  const [editingDiaryId, setEditingDiaryId] = useState<string | null>(null);
  const [diaryDraft, setDiaryDraft] = useState<DiaryDraft>(emptyDiaryDraft);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft>(() => emptyTaskDraft(''));
  const [profileDraft, setProfileDraft] = useState({
    name: currentUser.name,
    phone: currentUser.phone ?? '',
    assignedDistrict: currentUser.assignedDistrict ?? '',
    municipality: currentUser.municipality ?? '',
    farmName: currentUser.farmName ?? '',
    region: currentUser.region ?? 'Terai',
    landAreaRopani: String(currentUser.landAreaRopani ?? ''),
    primaryCrops: (currentUser.primaryCrops ?? []).join(', '),
  });
  const [passwordDraft, setPasswordDraft] = useState({ currentPassword: '', newPassword: '' });
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [soilError, setSoilError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!farmerId) {
      setLoading(false);
      setError('This account does not have a farmer ID. Please contact an administrator.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cropData, diaryData, taskData, notificationData, predictionData] = await Promise.all([
        requestJson<{ crops: FarmerCrop[] }>('/api/farmer/crops'),
        requestJson<{ entries: FarmDiaryEntry[] }>(`/api/farmer/diary/${encodeURIComponent(farmerId)}`),
        requestJson<{ tasks: FarmingTask[] }>('/api/farmer/tasks'),
        requestJson<{ notifications: FarmerNotification[]; unreadCount: number }>('/api/farmer/notifications'),
        requestJson<{ predictions: Array<{ id: string; type: string }> }>(`/api/farmer/saved-predictions/${encodeURIComponent(farmerId)}`),
      ]);
      setCrops(cropData.crops);
      setDiary(diaryData.entries);
      setTasks(taskData.tasks);
      setNotifications(notificationData.notifications);
      onUnreadCountChange(notificationData.unreadCount);
      setSavedRecommendations(predictionData.predictions);
    } catch (loadError) {
      setError(messageOf(loadError));
    } finally {
      setLoading(false);
    }
  }, [farmerId, onUnreadCountChange]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (page !== 'notifications') return;
    let active = true;
    const refreshNotifications = async () => {
      try {
        const data = await requestJson<{ notifications: FarmerNotification[]; unreadCount: number }>('/api/farmer/notifications');
        if (!active) return;
        setNotifications(data.notifications);
        onUnreadCountChange(data.unreadCount);
      } catch (loadError) {
        if (active) setError(messageOf(loadError));
      }
    };
    void refreshNotifications();
    const intervalId = window.setInterval(() => void refreshNotifications(), 30_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [page, onUnreadCountChange]);

  useEffect(() => {
    if (page !== 'overview') return;
    let active = true;
    fetch(`/api/weather/forecast?locationId=${encodeURIComponent(selectedDistrict)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Weather request failed (HTTP ${response.status}).`);
        return await response.json() as WeatherForecastData;
      })
      .then((data) => {
        if (active && data.success) setWeather(data);
      })
      .catch((weatherError: unknown) => {
        if (active) setWeather(null);
        console.error('[FarmerDashboard] Weather summary unavailable:', weatherError);
      });
    return () => {
      active = false;
    };
  }, [page, selectedDistrict]);

  useEffect(() => {
    if (page !== 'soil' || !selectedFarmId) {
      setSoil(null);
      setSoilError(null);
      return;
    }
    let active = true;
    let timer: number | undefined;
    setSoil(null);
    setSoilError(null);
    const refresh = async () => {
      try {
        const data = await requestJson<SoilResponse>(`/api/farmer/soil/${encodeURIComponent(selectedFarmId)}`);
        if (active) { setSoil(data); setSoilError(null); }
      } catch (error) {
        if (active) { setSoil(null); setSoilError(messageOf(error)); }
      } finally {
        if (active) timer = window.setTimeout(refresh, 15000);
      }
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, selectedFarmId]);

  useEffect(() => {
    if (page !== 'profile') return;
    requestJson<{ profile: AppUser }>('/api/farmer/profile')
      .then(({ profile: savedProfile }) => {
        setProfile(savedProfile);
        setProfileDraft({
          name: savedProfile.name,
          phone: savedProfile.phone ?? '',
          assignedDistrict: savedProfile.assignedDistrict ?? '',
          municipality: savedProfile.municipality ?? '',
          farmName: savedProfile.farmName ?? '',
          region: savedProfile.region ?? 'Terai',
          landAreaRopani: String(savedProfile.landAreaRopani ?? ''),
          primaryCrops: (savedProfile.primaryCrops ?? []).join(', '),
        });
      })
      .catch((profileError: unknown) => {
        setError(messageOf(profileError));
      });
  }, [page]);

  const activeCrops = useMemo(() => crops.filter((crop) => crop.status === 'growing'), [crops]);
  const filteredCrops = useMemo(() => crops.filter((crop) =>
    (statusFilter === 'all' || crop.status === statusFilter) &&
    `${crop.name} ${crop.variety ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  ), [crops, search, statusFilter]);
  const filteredDiary = useMemo(() => diary.filter((entry) =>
    (diaryFilter === 'all' || entry.activityType === diaryFilter) &&
    `${entry.cropName} ${entry.plotName} ${entry.notes}`.toLowerCase().includes(search.toLowerCase()),
  ), [diary, diaryFilter, search]);
  const selectedFarm = farms.find((farm) => farm.id === selectedFarmId) ?? null;

  const handleSaveFarm = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const body = {
      ...farmDraft,
      landArea: Number(farmDraft.landArea),
      latitude: farmDraft.latitude,
      longitude: farmDraft.longitude,
      primaryCrops: farmDraft.primaryCrops.split(',').map((crop) => crop.trim()).filter(Boolean),
    };
    try {
      await requestJson(editingFarmId ? `/api/farmer/farms/${encodeURIComponent(editingFarmId)}` : '/api/farmer/farms', {
        method: editingFarmId ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      setFarmFormOpen(false);
      setEditingFarmId(null);
      setSuccess(isEnglish ? 'Farm details saved.' : 'खेतको विवरण सुरक्षित भयो।');
      onFarmChanged();
      await loadWorkspace();
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const openFarmEditor = (farm?: FarmerFarm) => {
    setError(null);
    setEditingFarmId(farm?.id ?? null);
    setFarmDraft(farm ? {
      name: farm.name,
      location: farm.location,
      province: farm.province,
      district: farm.district,
      municipality: farm.municipality,
      region: farm.region,
      landArea: String(farm.landArea || ''),
      landAreaUnit: farm.landAreaUnit,
      soilType: farm.soilType ?? '',
      soilNotes: farm.soilNotes ?? '',
      latitude: farm.latitude === undefined ? '' : String(farm.latitude),
      longitude: farm.longitude === undefined ? '' : String(farm.longitude),
      primaryCrops: farm.primaryCrops.join(', '),
      isPrimary: farm.isPrimary,
    } : emptyFarmDraft(selectedDistrict));
    setFarmFormOpen(true);
  };

  const deleteFarm = async (farm: FarmerFarm) => {
    if (!window.confirm(isEnglish ? `Delete ${farm.name}? Crops and tasks attached to it will also be removed.` : `${farm.name} हटाउने? यससँग जोडिएका बाली र काम पनि हट्नेछन्।`)) return;
    try {
      await requestJson(`/api/farmer/farms/${encodeURIComponent(farm.id)}`, { method: 'DELETE' });
      setSuccess(isEnglish ? 'Farm deleted.' : 'खेत हटाइयो।');
      onFarmChanged();
      await loadWorkspace();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  };

  const setPrimaryFarm = async (farm: FarmerFarm) => {
    try {
      await requestJson(`/api/farmer/farms/${encodeURIComponent(farm.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPrimary: true }),
      });
      onSelectFarm(farm.id);
      onFarmChanged();
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const handleSaveCrop = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await requestJson(editingCropId ? `/api/farmer/crops/${encodeURIComponent(editingCropId)}` : '/api/farmer/crops', {
        method: editingCropId ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...cropDraft, landArea: Number(cropDraft.landArea) }),
      });
      setCropFormOpen(false);
      setEditingCropId(null);
      setSuccess(isEnglish ? 'Crop record saved.' : 'बालीको विवरण सुरक्षित भयो।');
      await loadWorkspace();
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const handleCropStatus = async (crop: FarmerCrop, status: FarmerCropStatus) => {
    try {
      await requestJson(`/api/farmer/crops/${encodeURIComponent(crop.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadWorkspace();
    } catch (updateError) {
      setError(messageOf(updateError));
    }
  };

  const handleDeleteCrop = async (crop: FarmerCrop) => {
    if (!window.confirm(isEnglish ? `Delete ${crop.name} record?` : `${crop.name} को विवरण हटाउने?`)) return;
    try {
      await requestJson(`/api/farmer/crops/${encodeURIComponent(crop.id)}`, { method: 'DELETE' });
      await loadWorkspace();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  };

  const handleSaveDiary = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const body = {
      ...diaryDraft,
      farmerId,
      costNpr: diaryDraft.costNpr ? Number(diaryDraft.costNpr) : undefined,
      laborCount: diaryDraft.laborCount ? Number(diaryDraft.laborCount) : undefined,
    };
    try {
      await requestJson(editingDiaryId ? `/api/farmer/diary/${encodeURIComponent(editingDiaryId)}` : '/api/farmer/diary', {
        method: editingDiaryId ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
      setDiaryFormOpen(false);
      setEditingDiaryId(null);
      setDiaryDraft(emptyDiaryDraft());
      await loadWorkspace();
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const deleteDiaryEntry = async (entry: FarmDiaryEntry) => {
    if (!window.confirm(isEnglish ? 'Delete this diary entry?' : 'यो दैनिकी विवरण हटाउने?')) return;
    try {
      await requestJson(`/api/farmer/diary/${encodeURIComponent(entry.id)}`, { method: 'DELETE' });
      await loadWorkspace();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  };

  const handleSaveTask = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await requestJson(editingTaskId ? `/api/farmer/tasks/${encodeURIComponent(editingTaskId)}` : '/api/farmer/tasks', {
        method: editingTaskId ? 'PATCH' : 'POST',
        body: JSON.stringify(taskDraft),
      });
      setTaskFormOpen(false);
      setEditingTaskId(null);
      setTaskDraft(emptyTaskDraft(selectedFarmId));
      await loadWorkspace();
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const updateTask = async (task: FarmingTask, changes: Partial<FarmingTask>) => {
    try {
      await requestJson(`/api/farmer/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify(changes) });
      await loadWorkspace();
    } catch (updateError) {
      setError(messageOf(updateError));
    }
  };

  const deleteTask = async (task: FarmingTask) => {
    if (!window.confirm(isEnglish ? 'Delete this task?' : 'यो काम हटाउने?')) return;
    try {
      await requestJson(`/api/farmer/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
      await loadWorkspace();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  };

  const markAllRead = async () => {
    try {
      await requestJson('/api/farmer/notifications/read-all', { method: 'PATCH' });
      await loadWorkspace();
    } catch (markError) {
      setError(messageOf(markError));
    }
  };

  const markNotificationRead = async (notification: FarmerNotification) => {
    try {
      await requestJson(`/api/farmer/notifications/${encodeURIComponent(notification.id)}/read`, { method: 'PATCH' });
      await loadWorkspace();
    } catch (markError) {
      setError(messageOf(markError));
    }
  };

  const deleteNotification = async (notification: FarmerNotification) => {
    try {
      await requestJson(`/api/farmer/notifications/${encodeURIComponent(notification.id)}`, { method: 'DELETE' });
      await loadWorkspace();
    } catch (deleteError) {
      setError(messageOf(deleteError));
    }
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const data = await requestJson<{ profile: AppUser }>('/api/farmer/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          ...profileDraft,
          landAreaRopani: Number(profileDraft.landAreaRopani),
          primaryCrops: profileDraft.primaryCrops.split(',').map((crop) => crop.trim()).filter(Boolean),
          preferredLanguage: lang,
        }),
      });
      setProfile(data.profile);
      setSuccess(isEnglish ? 'Profile updated.' : 'प्रोफाइल अद्यावधिक भयो।');
    } catch (saveError) {
      setError(messageOf(saveError));
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordMessage(null);
    setError(null);
    try {
      await requestJson('/api/farmer/profile/password', {
        method: 'PUT',
        body: JSON.stringify(passwordDraft),
      });
      setPasswordDraft({ currentPassword: '', newPassword: '' });
      setPasswordMessage(isEnglish ? 'Password changed successfully.' : 'पासवर्ड परिवर्तन भयो।');
    } catch (changeError) {
      setError(messageOf(changeError));
    }
  };

  const renderFarmForm = () => (
    <form onSubmit={handleSaveFarm} className={`${cardClass} mb-5 grid gap-4 md:grid-cols-2`}>
      <div className="md:col-span-2 flex items-center justify-between">
        <h3 className="font-bold text-stone-900">{editingFarmId ? (isEnglish ? 'Edit farm' : 'खेत सम्पादन') : (isEnglish ? 'Register a farm' : 'खेत दर्ता')}</h3>
        <button type="button" onClick={() => setFarmFormOpen(false)} aria-label={isEnglish ? 'Close form' : 'फाराम बन्द गर्नुहोस्'} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100"><X className="h-4 w-4" /></button>
      </div>
      {([
        ['name', isEnglish ? 'Farm name' : 'खेतको नाम', 'text'],
        ['location', isEnglish ? 'Farm location / address' : 'खेतको ठेगाना', 'text'],
        ['province', isEnglish ? 'Province' : 'प्रदेश', 'text'],
        ['district', isEnglish ? 'District' : 'जिल्ला', 'text'],
        ['municipality', isEnglish ? 'Municipality' : 'नगरपालिका', 'text'],
        ['landArea', isEnglish ? 'Land area' : 'क्षेत्रफल', 'number'],
        ['soilType', isEnglish ? 'Soil type (optional)' : 'माटोको प्रकार (ऐच्छिक)', 'text'],
        ['primaryCrops', isEnglish ? 'Main crops (comma-separated)' : 'मुख्य बाली (अल्पविरामले छुट्याउनुहोस्)', 'text'],
        ['latitude', isEnglish ? 'Latitude (optional)' : 'अक्षांश (ऐच्छिक)', 'number'],
        ['longitude', isEnglish ? 'Longitude (optional)' : 'देशान्तर (ऐच्छिक)', 'number'],
      ] as const).map(([key, label, type]) => (
        <label key={key} className="text-sm font-medium text-stone-700">{label}
          <input required={['name', 'province', 'district', 'landArea'].includes(key)} type={type} min={type === 'number' && key === 'landArea' ? '0.01' : undefined} step={type === 'number' ? 'any' : undefined} value={farmDraft[key]} onChange={(event) => setFarmDraft((value) => ({ ...value, [key]: event.target.value }))} className={fieldClass} />
        </label>
      ))}
      <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Region' : 'क्षेत्र'}
        <select value={farmDraft.region} onChange={(event) => setFarmDraft((value) => ({ ...value, region: event.target.value as FarmDraft['region'] }))} className={fieldClass}>
          <option value="Terai">Terai</option><option value="Hills">Hills</option><option value="Mountains">Mountains</option>
        </select>
      </label>
      <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Area unit' : 'क्षेत्रफल एकाइ'}
        <select value={farmDraft.landAreaUnit} onChange={(event) => setFarmDraft((value) => ({ ...value, landAreaUnit: event.target.value as FarmDraft['landAreaUnit'] }))} className={fieldClass}>
          <option>Ropani</option><option>Bigha</option><option>Hectare</option>
        </select>
      </label>
      <label className="text-sm font-medium text-stone-700 md:col-span-2">{isEnglish ? 'Soil notes (optional)' : 'माटो विवरण (ऐच्छिक)'}
        <textarea value={farmDraft.soilNotes} onChange={(event) => setFarmDraft((value) => ({ ...value, soilNotes: event.target.value }))} className={fieldClass} rows={2} maxLength={1000} />
      </label>
      <label className="flex items-center gap-2 text-sm text-stone-700 md:col-span-2">
        <input type="checkbox" checked={farmDraft.isPrimary} onChange={(event) => setFarmDraft((value) => ({ ...value, isPrimary: event.target.checked }))} />
        {isEnglish ? 'Make this my primary farm' : 'यसलाई मुख्य खेत बनाउनुहोस्'}
      </label>
      <div className="md:col-span-2 flex justify-end"><button className={buttonClass} type="submit"><Save className="h-4 w-4" />{isEnglish ? 'Save farm' : 'खेत सुरक्षित गर्नुहोस्'}</button></div>
    </form>
  );

  if (loading && page !== 'overview') return <div className="py-16 text-center text-sm text-stone-600">{isEnglish ? 'Loading your farm information…' : 'खेतको विवरण लोड हुँदैछ…'}</div>;

  return (
    <div className="space-y-6">
      {error && <InlineError>{error}</InlineError>}
      {success && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{success}</div>}

      {page === 'overview' && (
        <>
          <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-800 to-green-700 p-6 text-white shadow-lg sm:p-8">
            <p className="text-sm font-semibold text-emerald-100">{isEnglish ? 'Your farming workspace' : 'तपाईंको कृषि कार्यक्षेत्र'}</p>
            <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">{isEnglish ? `Welcome back, ${currentUser.name}!` : `स्वागत छ, ${currentUser.name}!`}</h2>
            <p className="mt-4 flex items-center gap-2 text-xs text-emerald-100"><MapPin className="h-4 w-4" />{selectedFarm?.location || selectedFarm?.district || currentUser.assignedDistrict || (isEnglish ? 'Farm location not set' : 'खेतको स्थान खुलाइएको छैन')}</p>
          </section>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[
              { title: isEnglish ? 'My farms' : 'मेरो खेत', value: farms.length, icon: Users, page: 'farms' as const },
              { title: isEnglish ? 'Active crops' : 'हालका बाली', value: activeCrops.length, icon: Wheat, page: 'crops' as const },
              { title: isEnglish ? 'Saved recommendations' : 'सुरक्षित सिफारिस', value: savedRecommendations.filter((item) => item.type === 'crop_plan').length, icon: Sprout, page: 'recommendations' as const },
              { title: isEnglish ? 'Soil monitoring' : 'माटो अनुगमन', value: selectedFarm?.iotDeviceId ? (isEnglish ? 'Linked' : 'जडित') : (isEnglish ? 'No sensor' : 'सेन्सर छैन'), icon: Leaf, page: 'soil' as const },
              { title: isEnglish ? 'Current weather' : 'हालको मौसम', value: weather?.current ? `${Math.round(weather.current.temperature)}°C` : '—', icon: CloudSun, page: 'weather' as const, detail: weather?.current ? weather.current.condition : (isEnglish ? 'Live forecast unavailable' : 'मौसम उपलब्ध छैन') },
              { title: isEnglish ? 'Unread notifications' : 'नपढिएका सूचना', value: notifications.filter((item) => !item.readAt).length, icon: Bell, page: 'notifications' as const },
            ].map(({ title, value, icon: Icon, page: targetPage, detail }) => (
              <button key={title} type="button" onClick={() => onNavigate(targetPage)} className={`${cardClass} text-left transition hover:-translate-y-0.5 hover:border-emerald-300`}>
                <div className="flex items-start justify-between"><span className="text-sm font-medium text-stone-600">{title}</span><Icon className="h-5 w-5 text-emerald-700" /></div>
                <p className="mt-3 text-2xl font-bold text-stone-900">{value}</p>
                {detail && <p className="mt-1 text-xs text-stone-500">{detail}</p>}
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={cardClass}>
              <SectionHeading title={isEnglish ? 'Weather at your location' : 'तपाईंको स्थानको मौसम'} action={<button type="button" onClick={() => onNavigate('weather')} className="text-sm font-semibold text-emerald-800">{isEnglish ? 'Open forecast' : 'पूर्वानुमान खोल्नुहोस्'}</button>} />
              {weather ? (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <p className="flex items-center gap-2"><Thermometer className="h-4 w-4 text-orange-600" />{weather.current.temperature}°C · {weather.current.condition}</p>
                  <p className="flex items-center gap-2"><Droplets className="h-4 w-4 text-sky-700" />{weather.current.relativeHumidity}% {isEnglish ? 'humidity' : 'आर्द्रता'}</p>
                  <p className="flex items-center gap-2"><CloudSun className="h-4 w-4 text-sky-700" />{weather.rainfallSummary.next7DaysMm} mm {isEnglish ? 'rain next 7 days' : '७ दिनको वर्षा'}</p>
                  <p className="text-xs text-stone-500">{weather.location.name}</p>
                </div>
              ) : <p className="text-sm text-stone-500">{isEnglish ? 'Weather information could not be loaded. Open the forecast page to retry.' : 'मौसम विवरण लोड भएन। पुनः प्रयास गर्न मौसम पृष्ठ खोल्नुहोस्।'}</p>}
            </section>
            <section className={cardClass}>
              <SectionHeading title={isEnglish ? 'Your upcoming tasks' : 'आगामी कामहरू'} action={<button type="button" onClick={() => onNavigate('plan')} className="text-sm font-semibold text-emerald-800">{isEnglish ? 'Open plan' : 'योजना खोल्नुहोस्'}</button>} />
              {tasks.filter((task) => !task.completed).length > 0 ? (
                <ul className="space-y-2">{tasks.filter((task) => !task.completed).slice(0, 4).map((task) => <li key={task.id} className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 p-3"><span className="truncate text-sm font-medium text-stone-800">{task.title}</span><time className="shrink-0 text-xs text-stone-500">{task.dueDate}</time></li>)}</ul>
              ) : <EmptyState title={isEnglish ? 'No planned activities' : 'योजना गरिएको काम छैन'} body={isEnglish ? 'Add planting, irrigation, fertilizer, or harvest dates to create your own farming plan.' : 'रोपाइँ, सिँचाइ, मल वा कटानीको मिति राखेर आफ्नो योजना बनाउनुहोस्।'} action={<button type="button" onClick={() => onNavigate('plan')} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Add a task' : 'काम थप्नुहोस्'}</button>} />}
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={cardClass}>
              <SectionHeading title={isEnglish ? 'Latest diary entries' : 'पछिल्लो दैनिकी'} action={<button type="button" onClick={() => onNavigate('diary')} className="text-sm font-semibold text-emerald-800">{isEnglish ? 'Open diary' : 'दैनिकी खोल्नुहोस्'}</button>} />
              {diary.length ? <ul className="space-y-2">{diary.slice(0, 3).map((entry) => <li key={entry.id} className="flex justify-between gap-3 rounded-xl bg-stone-50 p-3"><span className="truncate text-sm text-stone-800">{entry.activityType} · {entry.cropName}</span><time className="shrink-0 text-xs text-stone-500">{entry.date}</time></li>)}</ul> : <p className="text-sm text-stone-500">{isEnglish ? 'No diary entries have been recorded.' : 'कृषि दैनिकीमा कुनै विवरण छैन।'}</p>}
            </section>
            <section className={cardClass}>
              <SectionHeading title={isEnglish ? 'Market information' : 'बजार जानकारी'} action={<button type="button" onClick={() => onNavigate('market')} className="text-sm font-semibold text-emerald-800">{isEnglish ? 'View market' : 'बजार हेर्नुहोस्'}</button>} />
              <p className="text-sm text-stone-600">{isEnglish ? 'Historical data may not represent today’s local buying price. Check the observation date and market source before making a selling decision.' : 'ऐतिहासिक मूल्य आजको स्थानीय खरिद मूल्य नहुन सक्छ। निर्णयअघि मिति र बजार स्रोत जाँच्नुहोस्।'}</p>
            </section>
          </div>
        </>
      )}

      {page === 'farms' && (
        <section>
          <SectionHeading title={isEnglish ? 'My farms' : 'मेरो खेत'} action={<button type="button" onClick={() => openFarmEditor()} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Add farm' : 'खेत थप्नुहोस्'}</button>} />
          {farmFormOpen && renderFarmForm()}
          {farms.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {farms.map((farm) => (
                <article key={farm.id} className={`${cardClass} space-y-3`}>
                  <div className="flex items-start justify-between gap-2"><div><h3 className="font-bold text-stone-900">{farm.name}</h3><p className="mt-1 flex items-center gap-1 text-xs text-stone-500"><MapPin className="h-3.5 w-3.5" />{farm.municipality ? `${farm.municipality}, ` : ''}{farm.district}</p></div>{farm.isPrimary && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-900">{isEnglish ? 'Primary' : 'मुख्य'}</span>}</div>
                  <p className="text-sm text-stone-700">{farm.landArea || (isEnglish ? 'Area not provided' : 'क्षेत्रफल खुलाइएको छैन')} {farm.landArea ? farm.landAreaUnit : ''} · {farm.region}</p>
                  <p className="text-xs text-stone-500">{farm.primaryCrops.length ? farm.primaryCrops.join(', ') : (isEnglish ? 'No crops recorded yet' : 'बाली विवरण छैन')}</p>
                  {farm.soilType && <p className="text-xs text-stone-500">{isEnglish ? 'Soil:' : 'माटो:'} {farm.soilType}</p>}
                  <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                    {!farm.isPrimary && <button type="button" onClick={() => void setPrimaryFarm(farm)} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">{isEnglish ? 'Set primary' : 'मुख्य बनाउनुहोस्'}</button>}
                    <button type="button" onClick={() => openFarmEditor(farm)} className="rounded-lg bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">{isEnglish ? 'Edit' : 'सम्पादन'}</button>
                    <button type="button" onClick={() => void deleteFarm(farm)} className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"><Trash2 className="mr-1 inline h-3.5 w-3.5" />{isEnglish ? 'Delete' : 'हटाउनुहोस्'}</button>
                  </div>
                </article>
              ))}
            </div>
          ) : !farmFormOpen && <EmptyState title={isEnglish ? 'No farm registered yet' : 'खेत दर्ता गरिएको छैन'} body={isEnglish ? 'Register your first farm to keep locations, land details, and crop records together.' : 'स्थान, जग्गा र बालीका विवरण राख्न पहिलो खेत दर्ता गर्नुहोस्।'} action={<button type="button" onClick={() => openFarmEditor()} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Register a farm' : 'खेत दर्ता गर्नुहोस्'}</button>} />}
        </section>
      )}

      {page === 'crops' && (
        <section>
          <SectionHeading title={isEnglish ? 'Crop management' : 'बाली व्यवस्थापन'} action={<button type="button" disabled={!farms.length} onClick={() => { setEditingCropId(null); setCropDraft(emptyCropDraft(selectedFarmId || farms[0]?.id || '')); setCropFormOpen(true); }} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Add crop' : 'बाली थप्नुहोस्'}</button>} />
          {cropFormOpen && (
            <form onSubmit={handleSaveCrop} className={`${cardClass} mb-5 grid gap-4 md:grid-cols-2`}>
              <h3 className="font-bold md:col-span-2">{editingCropId ? (isEnglish ? 'Edit crop' : 'बाली सम्पादन') : (isEnglish ? 'Add crop record' : 'बालीको विवरण थप्नुहोस्')}</h3>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Farm' : 'खेत'}<select required value={cropDraft.farmId} onChange={(event) => setCropDraft((value) => ({ ...value, farmId: event.target.value }))} className={fieldClass}>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Crop name' : 'बालीको नाम'}<input required maxLength={100} value={cropDraft.name} onChange={(event) => setCropDraft((value) => ({ ...value, name: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Variety (optional)' : 'जात (ऐच्छिक)'}<input value={cropDraft.variety} onChange={(event) => setCropDraft((value) => ({ ...value, variety: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Cultivated area' : 'खेती क्षेत्रफल'}<input required type="number" min="0.01" step="any" value={cropDraft.landArea} onChange={(event) => setCropDraft((value) => ({ ...value, landArea: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Planting date' : 'रोपाइँ मिति'}<input required type="date" value={cropDraft.plantingDate} onChange={(event) => setCropDraft((value) => ({ ...value, plantingDate: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Expected harvest date' : 'अनुमानित कटानी मिति'}<input type="date" value={cropDraft.expectedHarvestDate} onChange={(event) => setCropDraft((value) => ({ ...value, expectedHarvestDate: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Status' : 'अवस्था'}<select value={cropDraft.status} onChange={(event) => setCropDraft((value) => ({ ...value, status: event.target.value as FarmerCropStatus }))} className={fieldClass}><option value="planned">{isEnglish ? 'Planned' : 'योजना'}</option><option value="growing">{isEnglish ? 'Growing' : 'बढ्दै'}</option><option value="harvested">{isEnglish ? 'Harvested' : 'कटानी भयो'}</option><option value="cancelled">{isEnglish ? 'Cancelled' : 'रद्द'}</option></select></label>
              <label className="text-sm font-medium text-stone-700 md:col-span-2">{isEnglish ? 'Notes' : 'टिप्पणी'}<textarea value={cropDraft.notes} onChange={(event) => setCropDraft((value) => ({ ...value, notes: event.target.value }))} className={fieldClass} rows={2} /></label>
              <div className="flex gap-2 md:col-span-2"><button type="submit" className={buttonClass}><Save className="h-4 w-4" />{isEnglish ? 'Save crop' : 'बाली सुरक्षित गर्नुहोस्'}</button><button type="button" onClick={() => setCropFormOpen(false)} className="rounded-xl bg-stone-100 px-4 py-2.5 text-sm font-semibold text-stone-700">{isEnglish ? 'Cancel' : 'रद्द'}</button></div>
            </form>
          )}
          <div className="mb-4 flex flex-wrap gap-3">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isEnglish ? 'Search crops' : 'बाली खोज्नुहोस्'} className="min-w-52 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm" />
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"><option value="all">{isEnglish ? 'All statuses' : 'सबै अवस्था'}</option><option value="planned">{isEnglish ? 'Planned' : 'योजना'}</option><option value="growing">{isEnglish ? 'Growing' : 'बढ्दै'}</option><option value="harvested">{isEnglish ? 'Harvested' : 'कटानी भयो'}</option><option value="cancelled">{isEnglish ? 'Cancelled' : 'रद्द'}</option></select>
          </div>
          {filteredCrops.length ? <div className="grid gap-3 md:grid-cols-2">{filteredCrops.map((crop) => <article key={crop.id} className={`${cardClass} flex flex-wrap items-start justify-between gap-4`}><div className="min-w-0 flex-1"><h3 className="font-bold text-stone-900">{crop.name}{crop.variety ? ` · ${crop.variety}` : ''}</h3><p className="mt-1 text-xs text-stone-500">{farms.find((farm) => farm.id === crop.farmId)?.name ?? ''} · {crop.landArea} {isEnglish ? 'area units' : 'क्षेत्रफल'}</p><p className="mt-2 text-xs text-stone-600">{isEnglish ? 'Planted' : 'रोपिएको'} {crop.plantingDate}{crop.expectedHarvestDate ? ` · ${isEnglish ? 'Harvest' : 'कटानी'} ${crop.expectedHarvestDate}` : ''}</p></div><div className="flex items-center gap-2"><select aria-label={isEnglish ? `Status for ${crop.name}` : `${crop.name} को अवस्था`} value={crop.status} onChange={(event) => void handleCropStatus(crop, event.target.value as FarmerCropStatus)} className="rounded-lg border border-stone-300 px-2 py-2 text-xs"><option value="planned">Planned</option><option value="growing">Growing</option><option value="harvested">Harvested</option><option value="cancelled">Cancelled</option></select><button type="button" onClick={() => { setEditingCropId(crop.id); setCropDraft({ farmId: crop.farmId, name: crop.name, variety: crop.variety ?? '', plantingDate: crop.plantingDate, expectedHarvestDate: crop.expectedHarvestDate ?? '', landArea: String(crop.landArea), status: crop.status, notes: crop.notes ?? '' }); setCropFormOpen(true); }} className="rounded-lg bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">{isEnglish ? 'Edit' : 'सम्पादन'}</button><button type="button" onClick={() => void handleDeleteCrop(crop)} aria-label={isEnglish ? `Delete ${crop.name}` : `${crop.name} हटाउनुहोस्`} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></div></article>)}</div> : <EmptyState title={isEnglish ? 'No crop records found' : 'बालीको विवरण भेटिएन'} body={isEnglish ? 'Add a crop after registering a farm. You can update its stage or mark it harvested later.' : 'खेत दर्ता गरेपछि बाली थप्नुहोस्। पछि अवस्था परिवर्तन वा कटानी भएको चिन्ह लगाउन सक्नुहुन्छ।'} />}
        </section>
      )}

      {page === 'diary' && (
        <section>
          <SectionHeading title={isEnglish ? 'Farm diary' : 'कृषि दैनिकी'} action={<button type="button" onClick={() => { setEditingDiaryId(null); setDiaryDraft(emptyDiaryDraft()); setDiaryFormOpen(true); }} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Add entry' : 'विवरण थप्नुहोस्'}</button>} />
          {diaryFormOpen && (
            <form onSubmit={handleSaveDiary} className={`${cardClass} mb-5 grid gap-4 md:grid-cols-2`}>
              <h3 className="font-bold md:col-span-2">{editingDiaryId ? (isEnglish ? 'Edit diary entry' : 'दैनिकी सम्पादन') : (isEnglish ? 'New diary entry' : 'नयाँ दैनिकी')}</h3>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Activity date' : 'कामको मिति'}<input required type="date" value={diaryDraft.date} onChange={(event) => setDiaryDraft((value) => ({ ...value, date: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Activity' : 'काम'}<select value={diaryDraft.activityType} onChange={(event) => setDiaryDraft((value) => ({ ...value, activityType: event.target.value as FarmActivityType }))} className={fieldClass}><option>Ploughing / Land Prep</option><option>Seed Sowing / Transplanting</option><option>Manure & Fertilizer Application</option><option>Weeding & Intercultural</option><option>Irrigation / Watering</option><option>Pest / Disease Spraying</option><option>Harvesting & Threshing</option><option>Post-Harvest Curing & Storage</option></select></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Crop' : 'बाली'}<input required value={diaryDraft.cropName} onChange={(event) => setDiaryDraft((value) => ({ ...value, cropName: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Farm / plot' : 'खेत / प्लट'}<input value={diaryDraft.plotName} onChange={(event) => setDiaryDraft((value) => ({ ...value, plotName: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Expenses (NPR, optional)' : 'खर्च (रु., ऐच्छिक)'}<input type="number" min="0" step="any" value={diaryDraft.costNpr} onChange={(event) => setDiaryDraft((value) => ({ ...value, costNpr: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Labor count (optional)' : 'कामदार संख्या (ऐच्छिक)'}<input type="number" min="0" step="1" value={diaryDraft.laborCount} onChange={(event) => setDiaryDraft((value) => ({ ...value, laborCount: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700 md:col-span-2">{isEnglish ? 'Description' : 'विवरण'}<textarea required value={diaryDraft.notes} onChange={(event) => setDiaryDraft((value) => ({ ...value, notes: event.target.value }))} className={fieldClass} rows={3} /></label>
              <div className="flex gap-2 md:col-span-2"><button type="submit" className={buttonClass}><Save className="h-4 w-4" />{isEnglish ? 'Save entry' : 'सुरक्षित गर्नुहोस्'}</button><button type="button" onClick={() => setDiaryFormOpen(false)} className="rounded-xl bg-stone-100 px-4 py-2.5 text-sm font-semibold text-stone-700">{isEnglish ? 'Cancel' : 'रद्द'}</button></div>
            </form>
          )}
          <div className="mb-4 flex flex-wrap gap-3">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isEnglish ? 'Search diary' : 'दैनिकी खोज्नुहोस्'} className="min-w-52 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm" />
            <select value={diaryFilter} onChange={(event) => setDiaryFilter(event.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"><option value="all">{isEnglish ? 'All activities' : 'सबै काम'}</option>{['Ploughing / Land Prep', 'Seed Sowing / Transplanting', 'Manure & Fertilizer Application', 'Weeding & Intercultural', 'Irrigation / Watering', 'Pest / Disease Spraying', 'Harvesting & Threshing', 'Post-Harvest Curing & Storage'].map((type) => <option key={type}>{type}</option>)}</select>
          </div>
          {filteredDiary.length ? <div className="space-y-3">{filteredDiary.map((entry) => <article key={entry.id} className={`${cardClass} flex flex-wrap items-start justify-between gap-3`}><div><h3 className="font-semibold text-stone-900">{entry.activityType} · {entry.cropName}</h3><p className="mt-1 text-xs text-stone-500">{entry.date}{entry.plotName ? ` · ${entry.plotName}` : ''}{entry.costNpr !== undefined ? ` · NPR ${entry.costNpr.toLocaleString()}` : ''}</p>{entry.notes && <p className="mt-2 text-sm text-stone-700">{entry.notes}</p>}</div><div className="flex gap-2"><button type="button" onClick={() => { setEditingDiaryId(entry.id); setDiaryDraft({ date: entry.date, activityType: entry.activityType, cropName: entry.cropName, plotName: entry.plotName, costNpr: entry.costNpr === undefined ? '' : String(entry.costNpr), laborCount: entry.laborCount === undefined ? '' : String(entry.laborCount), notes: entry.notes }); setDiaryFormOpen(true); }} className="rounded-lg bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">{isEnglish ? 'Edit' : 'सम्पादन'}</button><button type="button" onClick={() => void deleteDiaryEntry(entry)} aria-label={isEnglish ? 'Delete entry' : 'विवरण हटाउनुहोस्'} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></div></article>)}</div> : <EmptyState title={isEnglish ? 'No diary entries yet' : 'दैनिकी खाली छ'} body={isEnglish ? 'Your recorded farm activities will appear here.' : 'तपाईंले टिपोट गरेका कृषि गतिविधि यहाँ देखिनेछन्।'} />}
        </section>
      )}

      {page === 'plan' && (
        <section>
          <SectionHeading
            title={isEnglish ? 'My farming plan' : 'मेरो कृषि योजना'}
            action={<button type="button" onClick={() => { setEditingTaskId(null); setTaskDraft(emptyTaskDraft(selectedFarmId)); setTaskFormOpen(true); }} className={buttonClass}><Plus className="h-4 w-4" />{isEnglish ? 'Add task' : 'काम थप्नुहोस्'}</button>}
          />
          {taskFormOpen && (
            <form onSubmit={handleSaveTask} className={`${cardClass} mb-5 grid gap-4 md:grid-cols-2`}>
              <h3 className="font-bold md:col-span-2">{editingTaskId ? (isEnglish ? 'Edit task' : 'काम सम्पादन') : (isEnglish ? 'Add task' : 'काम थप्नुहोस्')}</h3>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Task' : 'काम'}<input required maxLength={120} value={taskDraft.title} onChange={(event) => setTaskDraft((value) => ({ ...value, title: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Category' : 'प्रकार'}<select value={taskDraft.category} onChange={(event) => setTaskDraft((value) => ({ ...value, category: event.target.value as TaskDraft['category'] }))} className={fieldClass}><option>Planting</option><option>Irrigation</option><option>Fertilizer</option><option>Harvest</option><option>Other</option></select></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Due date' : 'मिति'}<input required type="date" value={taskDraft.dueDate} onChange={(event) => setTaskDraft((value) => ({ ...value, dueDate: event.target.value }))} className={fieldClass} /></label>
              <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Farm (optional)' : 'खेत (ऐच्छिक)'}<select value={taskDraft.farmId} onChange={(event) => setTaskDraft((value) => ({ ...value, farmId: event.target.value }))} className={fieldClass}><option value="">{isEnglish ? 'Any farm' : 'कुनै पनि खेत'}</option>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select></label>
              <label className="text-sm font-medium text-stone-700 md:col-span-2">{isEnglish ? 'Notes' : 'टिप्पणी'}<textarea value={taskDraft.notes} onChange={(event) => setTaskDraft((value) => ({ ...value, notes: event.target.value }))} className={fieldClass} rows={2} /></label>
              <div className="flex gap-2 md:col-span-2"><button className={buttonClass} type="submit"><Save className="h-4 w-4" />{isEnglish ? 'Save task' : 'काम सुरक्षित गर्नुहोस्'}</button><button type="button" onClick={() => setTaskFormOpen(false)} className="rounded-xl bg-stone-100 px-4 py-2.5 text-sm font-semibold">{isEnglish ? 'Cancel' : 'रद्द'}</button></div>
            </form>
          )}
          {tasks.length ? (
            <div className="space-y-3">
              {[...tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((task) => (
                <article key={task.id} className={`${cardClass} flex items-center gap-3`}>
                  <input type="checkbox" checked={task.completed} onChange={(event) => void updateTask(task, { completed: event.target.checked })} aria-label={isEnglish ? `Complete ${task.title}` : `${task.title} सम्पन्न`} className="h-5 w-5 accent-emerald-700" />
                  <div className="min-w-0 flex-1"><h3 className={`font-semibold ${task.completed ? 'text-stone-400 line-through' : 'text-stone-900'}`}>{task.title}</h3><p className="mt-1 text-xs text-stone-500">{task.category} · {task.dueDate}{task.farmId ? ` · ${farms.find((farm) => farm.id === task.farmId)?.name ?? ''}` : ''}</p>{task.notes && <p className="mt-1 text-sm text-stone-600">{task.notes}</p>}</div>
                  <button type="button" onClick={() => { setEditingTaskId(task.id); setTaskDraft({ farmId: task.farmId ?? '', title: task.title, category: task.category, dueDate: task.dueDate, notes: task.notes ?? '' }); setTaskFormOpen(true); }} className="rounded-lg bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">{isEnglish ? 'Edit' : 'सम्पादन'}</button>
                  <button type="button" onClick={() => void deleteTask(task)} aria-label={isEnglish ? 'Delete task' : 'काम हटाउनुहोस्'} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                </article>
              ))}
            </div>
          ) : <EmptyState title={isEnglish ? 'No tasks in your plan' : 'योजनामा काम छैन'} body={isEnglish ? 'Add your own planting, irrigation, fertilizer, or harvest activities.' : 'रोपाइँ, सिँचाइ, मल वा कटानीका काम आफैं थप्नुहोस्।'} />}
        </section>
      )}

      {page === 'soil' && (
        <section>
          <SectionHeading title={isEnglish ? 'Soil monitoring' : 'माटो अनुगमन'} />
          <div className={`${cardClass} mb-4`}>
            <label className="max-w-md text-sm font-medium text-stone-700">{isEnglish ? 'Select farm' : 'खेत छान्नुहोस्'}<select value={selectedFarmId} onChange={(event) => onSelectFarm(event.target.value)} className={fieldClass}>{farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}</select></label>
          </div>
          {soilError && <InlineError>{soilError}</InlineError>}
          {soil?.reading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[
            [isEnglish ? 'Air humidity' : 'हावाको आर्द्रता', measurement(soil.reading.humidity, '%')],
            [isEnglish ? 'Air temperature' : 'हावाको तापक्रम', measurement(soil.reading.airTemperature, ' °C')],
            [isEnglish ? 'Soil moisture' : 'माटोको चिस्यान', measurement(soil.reading.soilMoisture, '%')],
            [isEnglish ? 'Soil temperature' : 'माटोको तापक्रम', measurement(soil.reading.soilTemperature, ' °C')],
            [isEnglish ? 'Soil pH' : 'माटोको pH', soil.reading.ph],
            [isEnglish ? 'Nitrogen (N)' : 'नाइट्रोजन (N)', soil.reading.nitrogen],
            [isEnglish ? 'Phosphorus (P)' : 'फस्फोरस (P)', soil.reading.phosphorus],
            [isEnglish ? 'Potassium (K)' : 'पोटासियम (K)', soil.reading.potassium],
          ].map(([label, value]) => <div key={label} className={cardClass}><p className="text-sm text-stone-600">{label}</p><p className="mt-2 text-2xl font-bold text-stone-900">{value ?? "—"}</p></div>)}</div> : !soilError && <EmptyState title={isEnglish ? 'No sensor data available' : 'सेन्सरको विवरण उपलब्ध छैन'} body={selectedFarm?.iotDeviceId ? (isEnglish ? 'The connected sensor has not sent a reading yet.' : 'जोडिएको सेन्सरबाट विवरण आएको छैन।') : (isEnglish ? 'No sensor is connected to this farm.' : 'यस खेतमा सेन्सर जडान गरिएको छैन।')} />}
          {soil?.device && <p className="my-3 text-sm text-stone-600">{soil.device.name ?? soil.device.deviceId} · {soil.device.status} · {soil.reading ? new Date(soil.reading.timestamp).toLocaleString() : 'Waiting for a reading'}
            {soil.reading?.quality === 'simulated' && ' · Simulated (' + soil.reading.source + ')'}</p>}
          {soil?.historyAvailable && soil.history && <ReadingHistory rows={soil.history} />}
        </section>
      )}

      {page === 'notifications' && (
        <section>
          <SectionHeading title={isEnglish ? 'Notifications' : 'सूचनाहरू'} action={notifications.some((item) => !item.readAt) ? <button type="button" onClick={() => void markAllRead()} className="rounded-xl bg-stone-100 px-3 py-2 text-sm font-semibold text-stone-700">{isEnglish ? 'Mark all read' : 'सबै पढिएको चिन्ह लगाउनुहोस्'}</button> : undefined} />
          {notifications.length ? <div className="space-y-3">{notifications.map((notification) => <article key={notification.id} className={`${cardClass} flex items-start gap-3`}><Bell className="mt-1 h-4 w-4 text-emerald-700" /><div className="min-w-0 flex-1"><h3 className="font-semibold text-stone-900">{notification.title}</h3><p className="mt-1 text-sm text-stone-600">{notification.message}</p><p className="mt-2 text-xs text-stone-500">{notification.category} · {new Date(notification.createdAt).toLocaleString()}</p>{notification.emailStatus && <p className="mt-1 text-xs font-medium text-stone-500">{notification.emailStatus === 'sent' ? t.priceAlertEmailSent : notification.emailStatus === 'not_configured' ? t.priceAlertEmailNotConfigured : t.priceAlertEmailFailed}</p>}</div>{!notification.readAt && <button type="button" onClick={() => void markNotificationRead(notification)} className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50" aria-label={isEnglish ? 'Mark as read' : 'पढिएको चिन्ह लगाउनुहोस्'}><Check className="h-4 w-4" /></button>}<button type="button" onClick={() => void deleteNotification(notification)} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50" aria-label={isEnglish ? 'Delete notification' : 'सूचना हटाउनुहोस्'}><Trash2 className="h-4 w-4" /></button></article>)}</div> : <EmptyState title={isEnglish ? 'No notifications yet' : 'अहिलेसम्म सूचना छैन'} body={isEnglish ? 'New alerts will appear here.' : 'नयाँ सूचनाहरू यहाँ देखिनेछन्।'} />}
        </section>
      )}

      {page === 'advice' && (
        <section>
          <SectionHeading title={isEnglish ? 'Smart farming advice' : 'स्मार्ट कृषि सुझाव'} />
          <div className="grid gap-4 md:grid-cols-2">
            <article className={cardClass}><CloudSun className="h-6 w-6 text-sky-700" /><h3 className="mt-3 font-bold">{isEnglish ? 'Check weather before field work' : 'खेतको कामअघि मौसम जाँच्नुहोस्'}</h3><p className="mt-2 text-sm text-stone-600">{isEnglish ? 'Review rainfall and alerts before irrigation or pesticide application. Forecasts can change; follow local advisories.' : 'सिँचाइ वा विषादी छर्कनुअघि वर्षा र सतर्कता जाँच्नुहोस्। पूर्वानुमान बदलिन सक्छ; स्थानीय सल्लाह पनि लिनुहोस्।'}</p><button type="button" onClick={() => onNavigate('weather')} className="mt-3 text-sm font-semibold text-emerald-800">{isEnglish ? 'Open weather forecast' : 'मौसम पूर्वानुमान खोल्नुहोस्'}</button></article>
            <article className={cardClass}><Sprout className="h-6 w-6 text-emerald-700" /><h3 className="mt-3 font-bold">{isEnglish ? 'Plan with local soil information' : 'स्थानीय माटोको जानकारीबाट योजना बनाउनुहोस्'}</h3><p className="mt-2 text-sm text-stone-600">{isEnglish ? 'Use measured soil values when available. District averages and model suggestions are not a substitute for a soil test or local agronomist.' : 'मापन गरिएको माटोको विवरण भए प्रयोग गर्नुहोस्। जिल्लाको औसत र मोडेल सुझाव माटो परीक्षण वा कृषि प्राविधिकको विकल्प होइन।'}</p><button type="button" onClick={() => onNavigate('recommendations')} className="mt-3 text-sm font-semibold text-emerald-800">{isEnglish ? 'Open crop recommendations' : 'बाली सिफारिस खोल्नुहोस्'}</button></article>
            <article className={cardClass}><Wheat className="h-6 w-6 text-amber-700" /><h3 className="mt-3 font-bold">{isEnglish ? 'Keep farm records' : 'खेतको अभिलेख राख्नुहोस्'}</h3><p className="mt-2 text-sm text-stone-600">{isEnglish ? 'Record planting dates, expenses, and field work in your diary so you can review your own season.' : 'आफ्नो मौसम समीक्षा गर्न रोपाइँ मिति, खर्च र काम दैनिकीमा राख्नुहोस्।'}</p><button type="button" onClick={() => onNavigate('diary')} className="mt-3 text-sm font-semibold text-emerald-800">{isEnglish ? 'Open farm diary' : 'कृषि दैनिकी खोल्नुहोस्'}</button></article>
            <article className={cardClass}><Users className="h-6 w-6 text-violet-700" /><h3 className="mt-3 font-bold">{isEnglish ? 'Ask a local agriculture professional' : 'स्थानीय कृषि प्राविधिकसँग सल्लाह लिनुहोस्'}</h3><p className="mt-2 text-sm text-stone-600">{isEnglish ? 'For crop disease, pesticide, or fertilizer decisions, consult a qualified local expert.' : 'रोग, विषादी वा मलसम्बन्धी निर्णयका लागि स्थानीय कृषि विज्ञसँग सल्लाह लिनुहोस्।'}</p></article>
          </div>
        </section>
      )}

      {page === 'profile' && (
        <section className="space-y-5">
          <SectionHeading title={isEnglish ? 'Profile and settings' : 'प्रोफाइल र सेटिङ'} />
          <form onSubmit={saveProfile} className={`${cardClass} grid gap-4 md:grid-cols-2`}>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Full name' : 'पूरा नाम'}<input required maxLength={100} value={profileDraft.name} onChange={(event) => setProfileDraft((value) => ({ ...value, name: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Email address' : 'इमेल'}<input readOnly value={profile.email} className={`${fieldClass} bg-stone-100`} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Phone' : 'फोन'}<input value={profileDraft.phone} onChange={(event) => setProfileDraft((value) => ({ ...value, phone: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'District' : 'जिल्ला'}<input required value={profileDraft.assignedDistrict} onChange={(event) => setProfileDraft((value) => ({ ...value, assignedDistrict: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Municipality' : 'नगरपालिका'}<input value={profileDraft.municipality} onChange={(event) => setProfileDraft((value) => ({ ...value, municipality: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Farm name' : 'खेतको नाम'}<input required value={profileDraft.farmName} onChange={(event) => setProfileDraft((value) => ({ ...value, farmName: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Region' : 'क्षेत्र'}<select value={profileDraft.region} onChange={(event) => setProfileDraft((value) => ({ ...value, region: event.target.value as typeof profileDraft.region }))} className={fieldClass}><option value="Terai">Terai</option><option value="Hills">Hills</option><option value="Mountains">Mountains</option></select></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Land area (Ropani)' : 'जग्गा (रोपनी)'}<input type="number" min="0" step="any" value={profileDraft.landAreaRopani} onChange={(event) => setProfileDraft((value) => ({ ...value, landAreaRopani: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700 md:col-span-2">{isEnglish ? 'Primary crops (comma-separated)' : 'मुख्य बाली (अल्पविरामले छुट्याउनुहोस्)'}<input value={profileDraft.primaryCrops} onChange={(event) => setProfileDraft((value) => ({ ...value, primaryCrops: event.target.value }))} className={fieldClass} /></label>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2"><button type="submit" className={buttonClass}><Save className="h-4 w-4" />{isEnglish ? 'Save profile' : 'प्रोफाइल सुरक्षित गर्नुहोस्'}</button></div>
          </form>
          <form onSubmit={changePassword} className={`${cardClass} grid gap-4 md:grid-cols-2`}>
            <h3 className="font-bold md:col-span-2">{isEnglish ? 'Change password' : 'पासवर्ड परिवर्तन'}</h3>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Current password' : 'हालको पासवर्ड'}<input required type="password" autoComplete="current-password" value={passwordDraft.currentPassword} onChange={(event) => setPasswordDraft((value) => ({ ...value, currentPassword: event.target.value }))} className={fieldClass} /></label>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'New password (at least 12 characters)' : 'नयाँ पासवर्ड (कम्तीमा १२ अक्षर)'}<input required minLength={12} maxLength={256} type="password" autoComplete="new-password" value={passwordDraft.newPassword} onChange={(event) => setPasswordDraft((value) => ({ ...value, newPassword: event.target.value }))} className={fieldClass} /></label>
            <div className="md:col-span-2 flex items-center gap-3"><button className={buttonClass} type="submit">{isEnglish ? 'Update password' : 'पासवर्ड अद्यावधिक गर्नुहोस्'}</button>{passwordMessage && <span role="status" className="text-sm text-emerald-800">{passwordMessage}</span>}</div>
          </form>
          <div className={`${cardClass} flex flex-wrap items-center gap-4`}>
            <label className="text-sm font-medium text-stone-700">{isEnglish ? 'Language' : 'भाषा'}<select value={lang} onChange={(event) => onSetLang(event.target.value as Language)} className={fieldClass}><option value="en">English</option><option value="ne">नेपाली</option></select></label>
            <button type="button" onClick={onToggleTheme} className="mt-5 rounded-xl bg-stone-100 px-4 py-2.5 text-sm font-semibold text-stone-700">{theme === 'light' ? (isEnglish ? 'Switch to dark mode' : 'गाढा मोड') : (isEnglish ? 'Switch to light mode' : 'उज्यालो मोड')}</button>
          </div>
        </section>
      )}
    </div>
  );
};
