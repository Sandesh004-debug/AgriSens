import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Search,
  MapPin,
  Building,
  Layers,
  Sprout,
  Cpu,
  Phone,
  Mail,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { FarmerRecord, NepalRegion, AppUser } from '../types';
import { Language } from '../data/translations';
import { NEPAL_DISTRICT_PRESETS } from '../data/nepal_agronomy';

interface AdminFarmerManagementProps {
  lang: Language;
  currentUser: AppUser | null;
  onNavigateToCropPlan: (districtKey: string) => void;
  onNavigateToIoT: (deviceId?: string) => void;
}

export const AdminFarmerManagement: React.FC<AdminFarmerManagementProps> = ({
  lang,
  onNavigateToCropPlan,
  onNavigateToIoT,
}) => {
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modal States
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [farmerToDelete, setFarmerToDelete] = useState<FarmerRecord | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add Farmer Form State
  const [newFarmerName, setNewFarmerName] = useState<string>('');
  const [newFarmerEmail, setNewFarmerEmail] = useState<string>('');
  const [newFarmerPhone, setNewFarmerPhone] = useState<string>('');
  const [newFarmerFarmName, setNewFarmerFarmName] = useState<string>('');
  const [newFarmerMunicipality, setNewFarmerMunicipality] = useState<string>('');
  const [newFarmerDistrict, setNewFarmerDistrict] = useState<string>('chitwan');
  const [newFarmerRegion, setNewFarmerRegion] = useState<NepalRegion>('Terai');
  const [newFarmerLandArea, setNewFarmerLandArea] = useState<string>('');
  const [newFarmerCrops, setNewFarmerCrops] = useState<string>('');
  const [newFarmerIoTId, setNewFarmerIoTId] = useState<string>('');
  const [newFarmerNotes, setNewFarmerNotes] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Auto infer region when district changes in form
  const handleFormDistrictChange = (dKey: string) => {
    setNewFarmerDistrict(dKey);
    const preset = NEPAL_DISTRICT_PRESETS[dKey];
    if (preset) {
      setNewFarmerRegion(preset.region);
    }
  };

  const saveFarmers = (updated: FarmerRecord[]) => {
    setFarmers(updated);
  };

  const fetchFarmers = async () => {
    setIsLoading(true);
    setDataError(null);
    try {
      const response = await fetch('/api/admin/farmers');
      const data = await response.json() as { success?: boolean; error?: string; farmers?: FarmerRecord[] };
      if (!response.ok || !data.success || !Array.isArray(data.farmers)) {
        throw new Error(data.error || `Could not load farmer records (HTTP ${response.status}).`);
      }
      saveFarmers(data.farmers);
    } catch (loadError) {
      setFarmers([]);
      setDataError(loadError instanceof Error ? loadError.message : 'Could not load farmer records.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFarmers();
  }, []);

  // Show transient notification toast
  const triggerNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 3500);
  };

  // Add Farmer Handler
  const handleAddFarmerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setActionError(null);

    if (!newFarmerName.trim() || !newFarmerEmail.trim()) {
      setFormError(lang === 'en' ? 'Farmer Name and Email are required.' : 'किसानको नाम र इमेल अनिवार्य छ।');
      return;
    }
    if (!newFarmerFarmName.trim()) {
      setFormError(lang === 'en' ? 'Farm name is required.' : 'खेतको नाम अनिवार्य छ।');
      return;
    }

    const landArea = Number(newFarmerLandArea);
    if (!Number.isFinite(landArea) || landArea < 0.5 || landArea > 500) {
      setFormError(lang === 'en' ? 'Land size must be between 0.5 and 500 ropani.' : 'जग्गा क्षेत्रफल ०.५ देखि ५०० रोपनी हुनुपर्छ।');
      return;
    }

    const cleanEmail = newFarmerEmail.trim().toLowerCase();
    if (farmers.some((f) => f.email.toLowerCase() === cleanEmail)) {
      setFormError(lang === 'en' ? 'A farmer with this email already exists.' : 'यो इमेल भएको किसान पहिले नै दर्ता छ।');
      return;
    }

    const cropList = newFarmerCrops
      .split(',')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cropList.length === 0) {
      setFormError(lang === 'en' ? 'Enter at least one primary crop.' : 'कम्तीमा एउटा मुख्य बाली लेख्नुहोस्।');
      return;
    }

    try {
      const response = await fetch('/api/admin/farmers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newFarmerName.trim(),
          email: cleanEmail,
          phone: newFarmerPhone.trim(),
          district: newFarmerDistrict,
          municipality: newFarmerMunicipality.trim(),
          region: newFarmerRegion,
          farmName: newFarmerFarmName.trim(),
          landAreaRopani: landArea,
          primaryCrops: cropList,
          iotDeviceId: newFarmerIoTId.trim(),
          notes: newFarmerNotes.trim(),
        }),
      });
      const data = await response.json() as { success?: boolean; error?: string; farmer?: FarmerRecord };
      if (!response.ok || !data.success || !data.farmer) {
        throw new Error(data.error || `Could not create farmer record (HTTP ${response.status}).`);
      }
      saveFarmers([data.farmer, ...farmers]);

      setNewFarmerName('');
      setNewFarmerEmail('');
      setNewFarmerPhone('');
      setNewFarmerFarmName('');
      setNewFarmerMunicipality('');
      setNewFarmerNotes('');
      setNewFarmerIoTId('');
      setNewFarmerLandArea('');
      setNewFarmerCrops('');
      setIsAddModalOpen(false);

      triggerNotice(
        lang === 'en'
          ? `Farmer record for ${data.farmer.name} was added.`
          : `${data.farmer.name} को किसान अभिलेख थपियो।`
      );
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'Could not create farmer record.');
    }
  };

  // Remove Farmer Handler
  const handleConfirmDelete = async () => {
    if (!farmerToDelete) return;
    setActionError(null);

    try {
      const response = await fetch(`/api/admin/farmers/${farmerToDelete.id}`, {
        method: 'DELETE',
      });
      const data = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !data.success) {
        throw new Error(data.error || `Could not remove farmer record (HTTP ${response.status}).`);
      }

      const updated = farmers.filter((f) => f.id !== farmerToDelete.id);
      saveFarmers(updated);

      triggerNotice(
        lang === 'en'
          ? `Farmer record for "${farmerToDelete.name}" was removed.`
          : `किसान "${farmerToDelete.name}" को रेकर्ड हटाइयो।`
      );
      setFarmerToDelete(null);
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not remove farmer record.');
    }
  };

  // Toggle Active/Inactive Status
  const handleToggleStatus = async (farmer: FarmerRecord) => {
    setActionError(null);
    const updatedStatus: 'active' | 'inactive' = farmer.status === 'active' ? 'inactive' : 'active';
    try {
      const response = await fetch(`/api/admin/farmers/${farmer.id}/status`, {
        method: 'PATCH',
      });
      const data = await response.json() as { success?: boolean; error?: string; farmer?: FarmerRecord };
      if (!response.ok || !data.success || !data.farmer) {
        throw new Error(data.error || `Could not update farmer status (HTTP ${response.status}).`);
      }

      const savedFarmer = data.farmer;
      const updated = farmers.map((f) => (f.id === farmer.id ? savedFarmer : f));
      saveFarmers(updated);

      triggerNotice(
        lang === 'en'
          ? `Status for ${farmer.name} changed to ${updatedStatus.toUpperCase()}.`
          : `${farmer.name} को अवस्था परिवर्तन भयो।`
      );
    } catch (statusError) {
      setActionError(statusError instanceof Error ? statusError.message : 'Could not update farmer status.');
    }
  };

  // Filtering
  const filteredFarmers = farmers.filter((farmer) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      farmer.name.toLowerCase().includes(q) ||
      farmer.email.toLowerCase().includes(q) ||
      farmer.phone.toLowerCase().includes(q) ||
      farmer.farmName.toLowerCase().includes(q) ||
      farmer.district.toLowerCase().includes(q) ||
      farmer.primaryCrops.some((c) => c.toLowerCase().includes(q));

    const matchesRegion = regionFilter === 'all' || farmer.region.toLowerCase() === regionFilter.toLowerCase();
    const matchesStatus = statusFilter === 'all' || farmer.status === statusFilter;

    return matchesSearch && matchesRegion && matchesStatus;
  });

  // Calculate Metrics
  const totalFarmers = farmers.length;
  const activeFarmers = farmers.filter((f) => f.status === 'active').length;
  const totalLandArea = farmers.reduce((sum, f) => sum + (f.landAreaRopani || 0), 0);
  const iotLinkedCount = farmers.filter((f) => Boolean(f.iotDeviceId)).length;
  const representedRegions = new Set(farmers.map((farmer) => farmer.region)).size;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {actionNotice && (
        <div className="fixed top-20 right-6 z-50 bg-[#1b4332] text-white px-5 py-3 rounded-2xl shadow-xl border border-emerald-500/40 text-xs font-bold flex items-center gap-2.5 animate-in slide-in-from-right-4">
          <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          <span>{actionNotice}</span>
        </div>
      )}
      {(dataError || actionError) && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <span>{dataError || actionError}</span>
          {dataError && (
            <button type="button" onClick={() => void fetchFarmers()} className="shrink-0 font-bold underline">
              {lang === 'en' ? 'Retry' : 'फेरि प्रयास'}
            </button>
          )}
        </div>
      )}

      {/* Super Admin Header Banner */}
      <div className="bg-linear-to-r from-purple-950 via-indigo-900 to-[#1b4332] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden border border-purple-800/40">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-widest bg-purple-700/80 text-purple-100 px-3 py-0.5 rounded-full border border-purple-400/30">
                Super Admin Command
              </span>
              <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2.5 py-0.5 rounded-full font-bold">
                Farmer Enrolment & Services Management
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <Users className="w-8 h-8 text-purple-300" />
              <span>{lang === 'en' ? 'Farmer Management Portal' : 'किसान व्यवस्थापन तथा दर्ता प्रणाली'}</span>
            </h1>
            <p className="text-xs sm:text-sm text-purple-100/90 max-w-2xl">
              {lang === 'en'
                ? 'Manage farmer profile records, their farm details, and account status. Adding a record here does not create login credentials.'
                : 'किसान प्रोफाइल, खेतको विवरण र खाता स्थिति व्यवस्थापन गर्नुहोस्। यहाँ अभिलेख थप्दा लगइन प्रमाणपत्र सिर्जना हुँदैन।'}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={fetchFarmers}
              disabled={isLoading}
              title="Refresh from server"
              className="p-3 bg-white/10 hover:bg-white/20 text-white rounded-2xl border border-white/10 transition-colors cursor-pointer flex items-center gap-2 text-xs font-bold"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{lang === 'en' ? 'Sync' : 'ताजा गर्नुहोस्'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="px-4 py-3 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 rounded-2xl font-black text-xs sm:text-sm transition-all shadow-md flex items-center gap-2 cursor-pointer group hover:scale-102"
            >
              <UserPlus className="w-4 h-4 text-emerald-950" />
              <span>{lang === 'en' ? '+ Add Farmer Record' : '+ किसान अभिलेख थप्नुहोस्'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Farmers */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-2">
            <span>            {lang === 'en' ? 'Farmer records' : 'किसान अभिलेख'}</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
            {totalFarmers}
          </div>
          <div className="text-[11px] text-emerald-700 font-bold mt-1 flex items-center gap-1">
            <span>{activeFarmers} Active</span>
            <span className="text-stone-400">•</span>
            <span className="text-stone-500">{totalFarmers - activeFarmers} Inactive</span>
          </div>
        </div>

        {/* Cultivated Area */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-2">
            <span>{lang === 'en' ? 'Cultivated Area' : 'कुल खेतीयोग्य जग्गा'}</span>
            <Sprout className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
            {totalLandArea.toFixed(1)} <span className="text-sm font-bold text-stone-500">Ropani</span>
          </div>
          <div className="text-[11px] text-stone-500 font-medium mt-1">
            ≈ {(totalLandArea * 0.0508).toFixed(1)} Hectares across Nepal
          </div>
        </div>

        {/* Regions Represented */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-2">
            <span>{lang === 'en' ? 'Ecological Coverage' : 'भौगोलिक कभरेज'}</span>
            <Layers className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
            {representedRegions} <span className="text-sm font-bold text-stone-500">{lang === 'en' ? 'Zones' : 'क्षेत्र'}</span>
          </div>
          <div className="text-[11px] text-stone-600 font-medium mt-1">
            {lang === 'en' ? 'Represented in current farmer records' : 'हालका किसान अभिलेखमा प्रतिनिधित्व'}
          </div>
        </div>

        {/* IoT Probes */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-2">
            <span>{lang === 'en' ? 'IoT Sensors Linked' : 'जडान भएका IoT सेन्सर'}</span>
            <Cpu className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
            {iotLinkedCount} <span className="text-sm font-bold text-stone-500">Probes</span>
          </div>
          <div className="text-[11px] text-teal-700 font-bold mt-1">
            ESP32 Modbus RS485 & LoRa Telemetry
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Search by farmer name, phone, farm, district, or crop...'
                : 'किसानको नाम, फोन, खेत, जिल्ला वा बाली खोज्नुहोस्...'
            }
            className="w-full pl-10 pr-4 py-2 text-xs font-medium text-stone-900 placeholder:text-stone-400 bg-stone-50 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2">
          {/* Region filter */}
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-50 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
          >
            <option value="all">{lang === 'en' ? 'All Ecological Zones' : 'सबै क्षेत्रहरू'}</option>
            <option value="terai">Terai (तराई)</option>
            <option value="hills">Hills (पहाड)</option>
            <option value="mountains">Mountains (हिमाल)</option>
          </select>

          {/* Status filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-50 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
          >
            <option value="all">{lang === 'en' ? 'All Statuses' : 'सबै अवस्था'}</option>
            <option value="active">{lang === 'en' ? 'Active' : 'सक्रिय'}</option>
            <option value="inactive">{lang === 'en' ? 'Inactive' : 'निष्क्रिय'}</option>
          </select>
        </div>
      </div>

      {/* Farmers List / Table */}
      <div className="bg-white rounded-3xl border border-stone-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50/50">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-800" />
            <h2 className="font-extrabold text-sm sm:text-base text-stone-900">
              {lang === 'en' ? 'Enrolled Farmer Directory' : 'दर्ता भएका किसानहरूको सूची'}
            </h2>
            <span className="text-xs bg-emerald-100 text-emerald-900 font-bold px-2 py-0.5 rounded-full">
              {filteredFarmers.length}
            </span>
          </div>

          <div className="text-[11px] text-stone-500 hidden sm:block">
            {lang === 'en'
              ? 'Super Admin can add, update status, and remove farmers at any time.'
              : 'सुपर एडमिनले किसान थप्न र हटाउन सक्नेछ।'}
          </div>
        </div>

        {dataError ? (
          <div className="p-12 text-center text-sm text-stone-600">{lang === 'en' ? 'Farmer records are unavailable until the server request succeeds.' : 'सर्भर अनुरोध सफल भएपछि मात्र किसान अभिलेख देखाइनेछ।'}</div>
        ) : filteredFarmers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-12 h-12 text-stone-300 mx-auto" />
            <div className="text-stone-700 font-bold text-sm">
              {lang === 'en' ? 'No farmers match your filters' : 'कुनै किसान फेला परेन'}
            </div>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              {lang === 'en'
                ? 'Try resetting the search terms or add a farmer profile record.'
                : 'खोज शब्द परिवर्तन गर्नुहोस् वा नयाँ किसान थप्नुहोस्।'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setRegionFilter('all');
                setStatusFilter('all');
              }}
              className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
            >
              {lang === 'en' ? 'Clear Filters' : 'फिल्टर हटाउनुहोस्'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-stone-100 overflow-x-auto">
            {filteredFarmers.map((farmer) => (
              <div
                key={farmer.id}
                className="p-4 sm:p-5 hover:bg-stone-50/80 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                {/* Farmer Identity & Contact */}
                <div className="flex items-start gap-3.5 min-w-70">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-950 flex items-center justify-center text-xl shrink-0 border border-emerald-200 shadow-2xs">
                    👨‍🌾
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-stone-900 text-sm">{farmer.name}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(farmer)}
                        title="Click to toggle status"
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider cursor-pointer transition-all ${
                          farmer.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-stone-200 text-stone-700 hover:bg-stone-300'
                        }`}
                      >
                        {farmer.status}
                      </button>
                    </div>

                    <div className="text-xs text-stone-600 font-semibold mt-0.5 flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-stone-400" />
                      <span>{farmer.farmName}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500 mt-1">
                      <span className="flex items-center gap-1">
                        <Mail className="w-3 h-3 text-stone-400" />
                        <code>{farmer.email}</code>
                      </span>
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3 text-stone-400" />
                        <span>{farmer.phone}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Location, Land Area & Crops */}
                <div className="space-y-1.5 min-w-60">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-stone-800 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                      <span className="capitalize">{farmer.district}</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-100 text-stone-700 border border-stone-200">
                      {farmer.region} Zone
                    </span>
                    <span className="text-xs text-stone-600 font-medium">
                      • {farmer.landAreaRopani} Ropani
                    </span>
                  </div>

                  {/* Primary Crops badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {farmer.primaryCrops.map((crop, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] font-bold bg-emerald-50 text-emerald-900 border border-emerald-200/80 px-2 py-0.5 rounded-md"
                      >
                        {crop}
                      </span>
                    ))}
                  </div>

                  {/* IoT Node Link indicator */}
                  <div className="text-[11px] flex items-center gap-1.5 pt-0.5">
                    {farmer.iotDeviceId ? (
                      <button
                        type="button"
                        onClick={() => onNavigateToIoT(farmer.iotDeviceId)}
                        className="text-teal-800 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span className="w-2 h-2 rounded-full bg-teal-500" />
                        <span>IoT Node: {farmer.iotDeviceId}</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-stone-400 text-[10px]">No IoT node linked yet</span>
                    )}
                  </div>
                </div>

                {/* Super Admin Actions */}
                <div className="flex items-center gap-2 pt-2 lg:pt-0 shrink-0">
                  {/* View Crop Plan Button */}
                  <button
                    type="button"
                    onClick={() => onNavigateToCropPlan(farmer.district)}
                    className="px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-xl border border-emerald-200 transition-colors flex items-center gap-1 cursor-pointer"
                    title="View crop recommendations for this farmer's location"
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Crop Services</span>
                  </button>

                  {/* Delete / Remove Farmer Button */}
                  <button
                    type="button"
                    onClick={() => setFarmerToDelete(farmer)}
                    className="p-2 text-stone-400 hover:text-red-700 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                    title="Remove Farmer from System"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ============================================== */}
      {/* ADD FARMER MODAL */}
      {/* ============================================== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl max-w-xl w-full overflow-hidden animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-linear-to-r from-purple-900 via-indigo-900 to-[#1b4332] text-white p-6 relative">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="absolute top-4 right-4 text-white/70 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              >
                ✕
              </button>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-bold bg-white/20 text-purple-200 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Super Admin Authority
                </span>
              </div>
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-300" />
                <span>{lang === 'en' ? 'Add Farmer Record' : 'किसान अभिलेख थप्नुहोस्'}</span>
              </h3>
              <p className="text-xs text-purple-100/90 mt-1">
                {lang === 'en'
                  ? 'Add a verified farmer to the AgriSense network with dedicated agronomic profiling.'
                  : 'एग्रीसेन्स नेटवर्कमा नयाँ किसानलाई आधिकारिक रूपमा थप्नुहोस्।'}
              </p>
            </div>

            {/* Modal Body / Form */}
            <div className="p-6 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleAddFarmerSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Farmer Name *' : 'किसानको नाम *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newFarmerName}
                      onChange={(e) => setNewFarmerName(e.target.value)}
                      placeholder="e.g. Shyam Sundar Shrestha"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Email Address *' : 'इमेल ठेगाना *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={newFarmerEmail}
                      onChange={(e) => setNewFarmerEmail(e.target.value)}
                      placeholder="e.g. shyam@agrisense.np"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Mobile Phone' : 'फोन नम्बर'}
                    </label>
                    <input
                      type="tel"
                      value={newFarmerPhone}
                      onChange={(e) => setNewFarmerPhone(e.target.value)}
                      placeholder="+977 98XXXXXXXX"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  {/* Farm Name */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Farm / Enterprise Name *' : 'फार्मको नाम *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newFarmerFarmName}
                      onChange={(e) => setNewFarmerFarmName(e.target.value)}
                      placeholder="e.g. Green Valley Agro"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Municipality / Ward' : 'नगरपालिका / वडा'}
                    </label>
                    <input
                      type="text"
                      value={newFarmerMunicipality}
                      onChange={(e) => setNewFarmerMunicipality(e.target.value)}
                      placeholder={lang === 'en' ? 'Enter the actual municipality or ward' : 'वास्तविक नगरपालिका वा वडा लेख्नुहोस्'}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  {/* District */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'District (जिल्ला) *' : 'जिल्ला *'}
                    </label>
                    <select
                      value={newFarmerDistrict}
                      onChange={(e) => handleFormDistrictChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700 bg-white cursor-pointer"
                    >
                      {Object.entries(NEPAL_DISTRICT_PRESETS).map(([key, item]) => (
                        <option key={key} value={key}>
                          {item.name} ({item.region})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Region */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Ecological Zone' : 'भौगोलिक क्षेत्र'}
                    </label>
                    <select
                      value={newFarmerRegion}
                      onChange={(e) => setNewFarmerRegion(e.target.value as NepalRegion)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700 bg-white cursor-pointer"
                    >
                      <option value="Terai">Terai (तराई)</option>
                      <option value="Hills">Hills (पहाड)</option>
                      <option value="Mountains">Mountains (हिमाल)</option>
                    </select>
                  </div>

                  {/* Land Area */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Land Size (Ropani)' : 'जग्गा (रोपनी)'}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="500"
                      required
                      value={newFarmerLandArea}
                      onChange={(e) => setNewFarmerLandArea(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                    />
                  </div>

                  {/* IoT Sensor Link */}
                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">
                      {lang === 'en' ? 'Demo probe ID only (optional)' : 'IoT सेन्सर आइडी'}
                    </label>
                    <input
                      type="text"
                      value={newFarmerIoTId}
                      onChange={(e) => setNewFarmerIoTId(e.target.value)}
                      placeholder="e.g. ESP32-SOIL-CHITWAN-01"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700 font-mono"
                    />
                    <p className="mt-1 text-xs text-stone-500">Link registered devices to a farm in IoT &amp; Soil Monitoring.</p>
                  </div>
                </div>

                {/* Primary Crops */}
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">
                    {lang === 'en' ? 'Primary Crops (comma-separated)' : 'मुख्य बालीहरू (अल्पविराम छुट्याइएको)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newFarmerCrops}
                    onChange={(e) => setNewFarmerCrops(e.target.value)}
                    placeholder="Rice, Maize, Tomato, Potato"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                  />
                </div>

                {/* Notes */}
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">
                    {lang === 'en' ? 'Agronomic Notes' : 'टिप्पणी'}
                  </label>
                  <textarea
                    rows={2}
                    value={newFarmerNotes}
                    onChange={(e) => setNewFarmerNotes(e.target.value)}
                    placeholder="Soil type, irrigation scheme, special requirements..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-medium text-stone-900 focus:outline-none focus:ring-2 focus:ring-purple-700"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-600 font-bold text-xs hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    {lang === 'en' ? 'Cancel' : 'रद्द गर्नुहोस्'}
                  </button>

                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{lang === 'en' ? 'Add Farmer Record' : 'किसान अभिलेख थप्नुहोस्'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ============================================== */}
      {/* DELETE CONFIRMATION MODAL */}
      {/* ============================================== */}
      {farmerToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-2xl max-w-md w-full p-6 animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-lg font-bold text-stone-900">
              {lang === 'en' ? 'Remove Farmer Account?' : 'के तपाईं किसान हटाउन चाहनुहुन्छ?'}
            </h3>
            <p className="text-xs text-stone-600 mt-2 leading-relaxed">
              {lang === 'en' ? (
                <>
                  Are you sure you want to remove <strong>{farmerToDelete.name}</strong> ({farmerToDelete.farmName})?
                  This action revokes their farmer portal login and decouples associated sensor telemetry.
                </>
              ) : (
                <>
                  के तपाईं <strong>{farmerToDelete.name}</strong> लाई प्रणालीबाट हटाउन निश्चित हुनुहुन्छ?
                </>
              )}
            </p>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFarmerToDelete(null)}
                className="px-4 py-2.5 rounded-xl border border-stone-200 text-stone-700 font-bold text-xs hover:bg-stone-50 transition-colors cursor-pointer"
              >
                {lang === 'en' ? 'Cancel' : 'रद्द गर्नुहोस्'}
              </button>

              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{lang === 'en' ? 'Confirm Remove' : 'हटाउनुहोस्'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
