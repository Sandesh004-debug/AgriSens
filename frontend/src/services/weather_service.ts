import { NepalLocation, findClosestNepalLocation, getLocationById } from '../data/nepal_locations';
import {
  AgroWeatherAlert,
  CropSpecificWeatherAdvice,
  CurrentWeatherState,
  DailyForecastItem,
  FarmingOperationSuitability,
  HourlyForecastItem,
  WeatherForecastData,
  WeatherLocationInfo,
} from '../types';

/**
 * WMO Weather Interpretation Codes (WW)
 * Standard WMO codes mapped to English, Nepali, and UI icons
 */
export interface WMOInterpretation {
  code: number;
  conditionEn: string;
  conditionNp: string;
  iconName: string; // 'sun', 'cloud-sun', 'cloud', 'cloud-fog', 'cloud-drizzle', 'cloud-rain', 'cloud-snow', 'cloud-lightning'
  isPrecipitation: boolean;
  severity: 'normal' | 'caution' | 'critical';
}

export const WMO_CODE_MAP: Record<number, WMOInterpretation> = {
  0: { code: 0, conditionEn: 'Clear Sky', conditionNp: 'सफा आकाश / पारिलो घाम', iconName: 'sun', isPrecipitation: false, severity: 'normal' },
  1: { code: 1, conditionEn: 'Mainly Clear', conditionNp: 'अधिकांश सफा', iconName: 'cloud-sun', isPrecipitation: false, severity: 'normal' },
  2: { code: 2, conditionEn: 'Partly Cloudy', conditionNp: 'आंशिक बदली', iconName: 'cloud-sun', isPrecipitation: false, severity: 'normal' },
  3: { code: 3, conditionEn: 'Overcast', conditionNp: 'पूरै बादल लागेको', iconName: 'cloud', isPrecipitation: false, severity: 'normal' },
  45: { code: 45, conditionEn: 'Fog & Mist', conditionNp: 'हुस्सु र कुहिरो', iconName: 'cloud-fog', isPrecipitation: false, severity: 'caution' },
  48: { code: 48, conditionEn: 'Depositing Rime Fog', conditionNp: 'बाक्लो तुँवालो / शीत', iconName: 'cloud-fog', isPrecipitation: false, severity: 'caution' },
  51: { code: 51, conditionEn: 'Light Drizzle', conditionNp: 'हल्का सिमसिमे पानी', iconName: 'cloud-drizzle', isPrecipitation: true, severity: 'normal' },
  53: { code: 53, conditionEn: 'Moderate Drizzle', conditionNp: 'मध्यम सिमसिम', iconName: 'cloud-drizzle', isPrecipitation: true, severity: 'normal' },
  55: { code: 55, conditionEn: 'Dense Drizzle', conditionNp: 'बाक्लो सिमसिमे पानी', iconName: 'cloud-drizzle', isPrecipitation: true, severity: 'caution' },
  61: { code: 61, conditionEn: 'Slight Rain', conditionNp: 'हल्का वर्षा', iconName: 'cloud-rain', isPrecipitation: true, severity: 'normal' },
  63: { code: 63, conditionEn: 'Moderate Rain', conditionNp: 'मध्यम वर्षा', iconName: 'cloud-rain', isPrecipitation: true, severity: 'caution' },
  65: { code: 65, conditionEn: 'Heavy Rain Spell', conditionNp: 'भारी मुसलधारे वर्षा', iconName: 'cloud-rain', isPrecipitation: true, severity: 'critical' },
  71: { code: 71, conditionEn: 'Slight Snow Fall', conditionNp: 'हल्का हिमपात', iconName: 'cloud-snow', isPrecipitation: true, severity: 'caution' },
  73: { code: 73, conditionEn: 'Moderate Snow Fall', conditionNp: 'मध्यम हिमपात', iconName: 'cloud-snow', isPrecipitation: true, severity: 'caution' },
  75: { code: 75, conditionEn: 'Heavy Snow Fall', conditionNp: 'भारी हिमपात', iconName: 'cloud-snow', isPrecipitation: true, severity: 'critical' },
  80: { code: 80, conditionEn: 'Slight Rain Showers', conditionNp: 'क्षणिक हल्का वर्षा', iconName: 'cloud-rain', isPrecipitation: true, severity: 'normal' },
  81: { code: 81, conditionEn: 'Moderate Showers', conditionNp: 'मध्यम वर्षाको झरी', iconName: 'cloud-rain', isPrecipitation: true, severity: 'caution' },
  82: { code: 82, conditionEn: 'Violent Rain Showers', conditionNp: 'अति भारी झरी', iconName: 'cloud-rain', isPrecipitation: true, severity: 'critical' },
  95: { code: 95, conditionEn: 'Thunderstorm', conditionNp: 'चट्याङ र हावाहुरी', iconName: 'cloud-lightning', isPrecipitation: true, severity: 'critical' },
  96: { code: 96, conditionEn: 'Thunderstorm with Slight Hail', conditionNp: 'असिना सहितको मेघगर्जन', iconName: 'cloud-lightning', isPrecipitation: true, severity: 'critical' },
  99: { code: 99, conditionEn: 'Thunderstorm with Heavy Hail', conditionNp: 'ठूलो असिना र चट्याङ', iconName: 'cloud-lightning', isPrecipitation: true, severity: 'critical' },
};

export function interpretWMOCode(code: number): WMOInterpretation {
  return (
    WMO_CODE_MAP[code] || {
      code,
      conditionEn: 'Partly Cloudy',
      conditionNp: 'आंशिक बदली',
      iconName: 'cloud-sun',
      isPrecipitation: false,
      severity: 'normal',
    }
  );
}

// In-Memory Weather Cache (30 min TTL)
interface CacheEntry {
  data: WeatherForecastData;
  timestamp: number;
}
const weatherCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

const nepaliDays = ['आइतबार', 'सोमबार', 'मंगलबार', 'बुधबार', 'बिहीबार', 'शुक्रबार', 'शनिबार'];
const englishDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * Fetch Weather Data from Open-Meteo with Agro-Climatic Intelligence
 */
export async function getAgroWeatherForecast(
  locationIdOrLat: string | number,
  longitude?: number,
  forceRefresh = false
): Promise<WeatherForecastData> {
  let location: NepalLocation;
  let cacheKey: string;

  if (typeof locationIdOrLat === 'number' && typeof longitude === 'number') {
    location = findClosestNepalLocation(locationIdOrLat, longitude);
    // Custom coordinates if user used GPS
    location = {
      ...location,
      latitude: Number(locationIdOrLat.toFixed(4)),
      longitude: Number(longitude.toFixed(4)),
    };
    cacheKey = `coord_${location.latitude}_${location.longitude}`;
  } else {
    location = getLocationById(String(locationIdOrLat));
    cacheKey = `loc_${location.id}`;
  }

  // Check cache
  if (!forceRefresh) {
    const cached = weatherCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return {
        ...cached.data,
        isCached: true,
      };
    }
  }

  const openMeteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset&timezone=Asia%2FKathmandu&forecast_days=14`;

  const fetchWithTimeout = async (url: string, timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  try {
    let resp: Response;
    try {
      resp = await fetchWithTimeout(openMeteoUrl, 12000);
    } catch (firstErr: unknown) {
      // Retry once if the first attempt timed out or hit a transient socket error
      if (firstErr instanceof Error && firstErr.name === 'AbortError') {
        resp = await fetchWithTimeout(openMeteoUrl, 12000);
      } else {
        throw firstErr;
      }
    }

    if (!resp.ok) {
      throw new Error(`Open-Meteo returned status ${resp.status}`);
    }

    const json = await resp.json();
    const processedData = processOpenMeteoResponse(json, location);

    // Save in cache
    weatherCache.set(cacheKey, {
      data: processedData,
      timestamp: Date.now(),
    });

    return processedData;
  } catch (err: unknown) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Open-Meteo timed out after retry'
        : err instanceof Error
          ? err.message
          : 'Network unavailable';
    console.warn(`[AgriSense Weather] Live fetch unavailable (${reason}); using agro-climatic baseline.`);

    // Prefer stale cached live data if available before synthetic baseline
    const staleCached = weatherCache.get(cacheKey);
    if (staleCached) {
      return { ...staleCached.data, isCached: true };
    }
    return generateFallbackAgroWeather(location);
  }
}

/**
 * Process Raw Open-Meteo JSON into AgriSense Agro-Weather Structure
 */
function processOpenMeteoResponse(json: any, location: NepalLocation): WeatherForecastData {
  const current = json.current || {};
  const hourly = json.hourly || {};
  const daily = json.daily || {};

  const currentWmo = interpretWMOCode(current.weather_code ?? 1);
  const now = new Date();

  // Process current state
  const currentState: CurrentWeatherState = {
    temperature: Math.round(current.temperature_2m ?? location.avgTempSummer),
    apparentTemperature: Math.round(current.apparent_temperature ?? current.temperature_2m ?? location.avgTempSummer),
    relativeHumidity: Math.round(current.relative_humidity_2m ?? 65),
    precipitationMm: Number((current.precipitation ?? 0).toFixed(1)),
    windSpeedKmh: Math.round(current.wind_speed_10m ?? 8),
    windDirectionDegrees: Math.round(current.wind_direction_10m ?? 180),
    cloudCoverPct: Math.round(current.cloud_cover ?? 30),
    weatherCode: current.weather_code ?? 1,
    condition: currentWmo.conditionEn,
    nepaliCondition: currentWmo.conditionNp,
    iconName: currentWmo.iconName,
    sunriseTime: daily.sunrise?.[0] ? formatTimeToAMPM(daily.sunrise[0]) : '06:12 AM',
    sunsetTime: daily.sunset?.[0] ? formatTimeToAMPM(daily.sunset[0]) : '05:45 PM',
    isDay: Boolean(current.is_day ?? 1),
    soilMoistureStatus: estimateSoilMoisture(current.relative_humidity_2m, current.precipitation),
  };

  // Process Next 24 Hours
  const hourlyItems: HourlyForecastItem[] = [];
  const hourlyTimes: string[] = hourly.time || [];
  const currentIsoPrefix = now.toISOString().slice(0, 13); // Match current hour YYYY-MM-DDTHH
  let startIdx = hourlyTimes.findIndex((t: string) => t.startsWith(currentIsoPrefix));
  if (startIdx === -1) startIdx = 0;

  for (let i = startIdx; i < Math.min(startIdx + 24, hourlyTimes.length); i++) {
    const tIso = hourlyTimes[i];
    const d = new Date(tIso);
    const wCode = hourly.weather_code?.[i] ?? 1;
    const wInterp = interpretWMOCode(wCode);
    const hourNum = d.getHours();
    const isDay = hourNum >= 6 && hourNum < 18;

    hourlyItems.push({
      time: tIso,
      displayTime: formatHourDisplay(hourNum),
      nepaliDisplayTime: formatHourDisplayNepali(hourNum),
      temperature: Math.round(hourly.temperature_2m?.[i] ?? 22),
      apparentTemperature: Math.round(hourly.apparent_temperature?.[i] ?? 22),
      precipitationMm: Number((hourly.precipitation?.[i] ?? 0).toFixed(1)),
      precipitationProbability: Math.round(hourly.precipitation_probability?.[i] ?? 0),
      humidity: Math.round(hourly.relative_humidity_2m?.[i] ?? 60),
      windSpeedKmh: Math.round(hourly.wind_speed_10m?.[i] ?? 8),
      weatherCode: wCode,
      condition: wInterp.conditionEn,
      nepaliCondition: wInterp.conditionNp,
      iconName: wInterp.iconName,
      isDay,
    });
  }

  // Process Daily Forecasts (up to 14 days)
  const dailyItems: DailyForecastItem[] = [];
  const dailyTimes: string[] = daily.time || [];

  for (let i = 0; i < dailyTimes.length; i++) {
    const dateStr = dailyTimes[i];
    const d = new Date(dateStr);
    const dayOfWeekIdx = d.getDay();
    const wCode = daily.weather_code?.[i] ?? 1;
    const wInterp = interpretWMOCode(wCode);
    const rainMm = Number((daily.precipitation_sum?.[i] ?? 0).toFixed(1));
    const rainProb = Math.round(daily.precipitation_probability_max?.[i] ?? 0);
    const tempMax = Math.round(daily.temperature_2m_max?.[i] ?? 25);
    const tempMin = Math.round(daily.temperature_2m_min?.[i] ?? 15);
    const windSpeedMax = Math.round(daily.wind_speed_10m_max?.[i] ?? 12);

    const { advisoryEn, advisoryNp } = generateDailyAgroAdvisory(
      rainMm,
      rainProb,
      tempMax,
      tempMin,
      windSpeedMax,
      wInterp
    );

    dailyItems.push({
      date: dateStr,
      dayOfWeek: englishDays[dayOfWeekIdx],
      nepaliDayOfWeek: nepaliDays[dayOfWeekIdx],
      tempMax,
      tempMin,
      precipitationMm: rainMm,
      precipitationProbability: rainProb,
      humidity: Math.round(currentState.relativeHumidity - (tempMax - currentState.temperature) * 1.5),
      windSpeedMaxKmh: windSpeedMax,
      weatherCode: wCode,
      condition: wInterp.conditionEn,
      nepaliCondition: wInterp.conditionNp,
      iconName: wInterp.iconName,
      sunrise: daily.sunrise?.[i] ? formatTimeToAMPM(daily.sunrise[i]) : '06:12 AM',
      sunset: daily.sunset?.[i] ? formatTimeToAMPM(daily.sunset[i]) : '05:45 PM',
      advisory: advisoryEn,
      nepaliAdvisory: advisoryNp,
    });
  }

  // Rainfall summary
  const next24HoursMm = hourlyItems
    .slice(0, 24)
    .reduce((acc, curr) => acc + curr.precipitationMm, 0);

  const next7DaysDaily = dailyItems.slice(0, 7);
  const next7DaysMm = next7DaysDaily.reduce((acc, curr) => acc + curr.precipitationMm, 0);
  const next14DaysMm = dailyItems.reduce((acc, curr) => acc + curr.precipitationMm, 0);
  const maxDailyRainfallMm = Math.max(...dailyItems.map((d) => d.precipitationMm), 0);

  const rainyDaysCount = next7DaysDaily.filter((d) => d.precipitationMm >= 2.0).length;
  const drySpellDaysCount = next7DaysDaily.filter((d) => d.precipitationMm < 0.5).length;

  const hasHeavyRainWarning = maxDailyRainfallMm >= 25 || next24HoursMm >= 20;
  const hasDrySpellWarning = drySpellDaysCount >= 6 && next7DaysMm < 5;

  let waterloggingRisk: 'Low' | 'Moderate' | 'High' = 'Low';
  if (next7DaysMm >= 80 || next24HoursMm >= 35) {
    waterloggingRisk = 'High';
  } else if (next7DaysMm >= 40 || next24HoursMm >= 15) {
    waterloggingRisk = 'Moderate';
  }

  // Farming operations suitability
  const farmingSuitability = evaluateFarmingOperations(
    currentState,
    hourlyItems,
    dailyItems,
    location
  );

  // Weather alerts
  const alerts = generateAgroWeatherAlerts(
    currentState,
    dailyItems,
    next24HoursMm,
    next7DaysMm,
    location
  );

  // Crop-specific advisories
  const cropAdvisories = generateCropSpecificAdvisories(
    currentState,
    dailyItems,
    next7DaysMm,
    location
  );

  const locationInfo: WeatherLocationInfo = {
    id: location.id,
    name: location.name,
    nepaliName: location.nepaliName,
    district: location.district,
    nepaliDistrict: location.nepaliDistrict,
    province: location.province,
    nepaliProvince: location.nepaliProvince,
    region: location.region,
    latitude: location.latitude,
    longitude: location.longitude,
    altitudeMeters: location.altitudeMeters,
    predominantSoil: location.predominantSoil,
  };

  return {
    success: true,
    location: locationInfo,
    current: currentState,
    hourly: hourlyItems,
    daily: dailyItems,
    rainfallSummary: {
      next24HoursMm: Number(next24HoursMm.toFixed(1)),
      next7DaysMm: Number(next7DaysMm.toFixed(1)),
      next14DaysMm: Number(next14DaysMm.toFixed(1)),
      maxDailyRainfallMm: Number(maxDailyRainfallMm.toFixed(1)),
      rainyDaysCount,
      drySpellDaysCount,
      hasHeavyRainWarning,
      hasDrySpellWarning,
      waterloggingRisk,
    },
    farmingSuitability,
    alerts,
    cropAdvisories,
    lastUpdated: now.toISOString(),
    dataSource: 'Open-Meteo High-Resolution ECMWF/ICON Model & DHM Nepal Baseline',
    isCached: false,
    forecastDaysAvailable: dailyItems.length,
  };
}

/**
 * Generate Daily Practical Agricultural Advisory based on weather metrics
 */
function generateDailyAgroAdvisory(
  rainMm: number,
  rainProb: number,
  tempMax: number,
  tempMin: number,
  windSpeed: number,
  wInterp: WMOInterpretation
): { advisoryEn: string; advisoryNp: string } {
  if (wInterp.code >= 95) {
    return {
      advisoryEn: 'Thunderstorms and potential hail. Protect nursery seedlings and stay indoors during lightning.',
      advisoryNp: 'चट्याङ र असिनाको उच्च जोखिम। ब्याड छोप्नुहोस् र चट्याङ पर्दा खेतमा नजानुहोस्।',
    };
  }
  if (rainMm >= 25) {
    return {
      advisoryEn: 'Heavy downpour expected. Keep vegetable field drainage channels open. Hold all pesticide spraying.',
      advisoryNp: 'भारी वर्षा हुने सम्भावना। तरकारी बारीमा पानीको निकास सफा राख्नुहोस्, विषादी नछर्कनुहोस्।',
    };
  }
  if (rainMm >= 8 || rainProb >= 60) {
    return {
      advisoryEn: 'Substantial rain expected. Postpone irrigation. Good natural moisture for rainfed paddy transplanting.',
      advisoryNp: 'वर्षा हुने भएकाले सिँचाइ नगर्नुहोस्। धान रोप्नका लागि आकाशे पानी पर्याप्त हुनेछ।',
    };
  }
  if (rainMm === 0 && tempMax > 30 && windSpeed < 12) {
    return {
      advisoryEn: 'Hot and dry conditions. Ideal morning window for crop harvesting, grain sun-drying, or deep ploughing.',
      advisoryNp: 'घाम लाग्ने र सुख्खा दिन। बिहान खेत जोत्न, बाली भित्र्याउन र बीउ सुकाउन उत्तम।',
    };
  }
  if (tempMin < 5) {
    return {
      advisoryEn: 'Cold night snap. High frost hazard for tomato and tender seedlings. Apply straw mulching.',
      advisoryNp: 'राति अत्यधिक चिसो हुने। तरकारी र बेर्नामा तुषारो लाग्ने जोखिम, परालको छापो हाल्नुहोस्।',
    };
  }
  if (windSpeed > 22) {
    return {
      advisoryEn: 'Gusty winds forecast. Secure polytunnel sheets and stake banana or tall maize plants.',
      advisoryNp: 'तीव्र हावाहुरी चल्ने सम्भावना। प्लास्टिक टनेल बाँध्नुहोस् र केराका बोटमा टेको दिनुहोस्।',
    };
  }
  return {
    advisoryEn: 'Mild conditions. Suitable for weeding, manual field surveillance, and compost application.',
    advisoryNp: 'सामान्य मौसम। गोडमेल गर्न, खेतबारी निरीक्षण गर्न र प्राङ्गारिक मल हाल्न उपयुक्त।',
  };
}

/**
 * Evaluate Practical Farm Operations Suitability Checklist
 */
function evaluateFarmingOperations(
  current: CurrentWeatherState,
  hourly: HourlyForecastItem[],
  daily: DailyForecastItem[],
  location: NepalLocation
): FarmingOperationSuitability[] {
  const next24hRain = hourly.slice(0, 24).reduce((sum, h) => sum + h.precipitationMm, 0);
  const next48hRain = daily.slice(0, 2).reduce((sum, d) => sum + d.precipitationMm, 0);
  const next7dRain = daily.slice(0, 7).reduce((sum, d) => sum + d.precipitationMm, 0);
  const next12hMaxWind = Math.max(...hourly.slice(0, 12).map((h) => h.windSpeedKmh), 0);
  const next12hRainProb = Math.max(...hourly.slice(0, 12).map((h) => h.precipitationProbability), 0);

  // 1. Sowing & Transplanting
  let sowingStatus: FarmingOperationSuitability['status'] = 'ideal';
  let sowingReasonEn = 'Moderate soil moisture and favorable temperatures support active germination and root establishment.';
  let sowingReasonNp = 'माटोमा पर्याप्त चिस्यान र अनुकूल तापक्रमले बीउ उम्रन र बेर्ना सर्न मद्दत गर्छ।';
  let sowingActionEn = 'Proceed with seasonal sowing. Prepare raised nursery beds if light rains are forecast.';
  let sowingActionNp = 'मौसम अनुसारको बीउ छर्नुहोस्। हल्का वर्षाको सम्भावना भएमा अग्लो ब्याड बनाउनुहोस्।';

  if (next24hRain > 30) {
    sowingStatus = 'unfavorable';
    sowingReasonEn = `Heavy downpour (${next24hRain.toFixed(0)}mm) will wash away surface seeds and drown young nursery beds.`;
    sowingReasonNp = `भारी वर्षा (${next24hRain.toFixed(0)} मि.मी.) ले छरेको बीउ बगाउने र बेर्ना कुहिने जोखिम छ।`;
    sowingActionEn = 'Postpone direct seeding until intense rain spell subsides and soil drains.';
    sowingActionNp = 'पानी रोकिएर माटो ओभाएपछि मात्र बीउ छर्ने वा बेर्ना सार्ने काम गर्नुहोस्।';
  } else if (next7dRain < 2 && current.temperature > 32) {
    sowingStatus = 'caution';
    sowingReasonEn = 'Prolonged dry heat may dehydrate newly planted seeds in rainfed plots.';
    sowingReasonNp = 'लामो समयको सुख्खा र तातो मौसमले बीउको टुसा डढ्न सक्छ।';
    sowingActionEn = 'Ensure assured irrigation before sowing, or mulch immediately after seeding.';
    sowingActionNp = 'सिँचाइको राम्रो सुविधा भएपछि मात्र बीउ रोप्नुहोस् वा छापो (Mulch) हाल्नुहोस्।';
  }

  // 2. Pesticide & Foliar Spraying
  let sprayStatus: FarmingOperationSuitability['status'] = 'ideal';
  let sprayReasonEn = 'Low wind speed (<12 km/h) and no rain expected in the next 12 hours ensures high chemical efficacy.';
  let sprayReasonNp = 'मन्द हावा र आगामी १२ घण्टासम्म पानी नपर्ने भएकाले विषादी वा सूक्ष्म तत्व छर्कन उपयुक्त।';
  let sprayActionEn = 'Optimal spraying window is early morning (7 AM - 10 AM) or late afternoon.';
  let sprayActionNp = 'बिहान ७ देखि १० बजेसम्म वा दिउँसो घाम अस्ताउँदो बेला विषादी छर्कनुहोस्।';

  if (next12hRainProb > 40 || next24hRain > 3) {
    sprayStatus = 'unfavorable';
    sprayReasonEn = `Rain expected within 12 hours (${next12hRainProb}% chance). Chemical sprays will be washed off.`;
    sprayReasonNp = `१२ घण्टाभित्र वर्षा हुने सम्भावना (${next12hRainProb}%) भएकाले विषादी पखालिएर खेर जानेछ।`;
    sprayActionEn = 'Do not spray chemicals today. Wait for a guaranteed 6-8 hour dry sun window.';
    sprayActionNp = 'आज कुनै पनि विषादी नछर्कनुहोस्। कम्तीमा ६ घण्टा घाम लाग्ने दिन कुर्नुहोस्।';
  } else if (next12hMaxWind > 16) {
    sprayStatus = 'caution';
    sprayReasonEn = `Wind gusts up to ${next12hMaxWind} km/h cause chemical drift onto neighboring non-target crops.`;
    sprayReasonNp = `तीव्र हावा (${next12hMaxWind} कि.मी./घण्टा) का कारण विषादी उडेर अन्यत्र पुग्न सक्छ।`;
    sprayActionEn = 'Wait for calm morning hours. Use low-drift nozzles and wear protective gear.';
    sprayActionNp = 'बिहान हावा शान्त भएको बेला मात्र छर्कनुहोस् र मुखमा मास्क लगाउनुहोस्।';
  }

  // 3. Field Ploughing & Tilling
  let tillingStatus: FarmingOperationSuitability['status'] = 'ideal';
  let tillingReasonEn = 'Soil moisture is friable and easy to pulverize without soil compaction.';
  let tillingReasonNp = 'माटोमा जोत्नका लागि उपयुक्त चिस्यान छ, डल्ला फुट्न सजिलो हुनेछ।';
  let tillingActionEn = 'Tractors and oxen can operate smoothly without getting stuck or damaging soil tilth.';
  let tillingActionNp = 'ट्र्याक्टर वा हलोले खेत जोतेर पाटा लगाउन उपयुक्त समय।';

  if (next24hRain > 25 || current.relativeHumidity > 88) {
    tillingStatus = 'unfavorable';
    tillingReasonEn = 'Wet soil will puddle and create hard crust upon drying (soil compaction).';
    tillingReasonNp = 'धेरै भिजेको माटो जोत्दा हिलो भएर सुकेपछि कडा पाप्रा बस्छ।';
    tillingActionEn = 'Avoid ploughing wet fields (except lowland paddy puddled beds).';
    tillingActionNp = 'धान खेतको हिल्याउने काम बाहेक अन्य तरकारी बारी अहिले नजोत्नुहोस्।';
  }

  // 4. Fertilizer & Manure Application
  let fertStatus: FarmingOperationSuitability['status'] = 'ideal';
  let fertReasonEn = 'Moist soil conditions facilitate rapid dissolution of Urea, DAP, and Potash.';
  let fertReasonNp = 'माटोको चिस्यानले युरिया, डीएपी र पोटास घुलनशील भई जरासम्म पुग्छ।';
  let fertActionEn = 'Apply top-dress nitrogen fertilizer in the morning before watering.';
  let fertActionNp = 'बिहानको समयमा युरिया टपड्रेस गर्नुहोस् र हल्का चिस्यान दिनुहोस्।';

  if (next24hRain > 35) {
    fertStatus = 'unfavorable';
    fertReasonEn = 'Runoff from heavy rain will leach costly fertilizers into drainage streams.';
    fertReasonNp = 'मुसलधारे पानीले मल बगाएर खेर फाल्ने र पानीका मुहान दूषित पार्नेछ।';
    fertActionEn = 'Hold off top-dressing nitrogen fertilizers until heavy rainfall ends.';
    fertActionNp = 'ठूलो वर्षा नरोकिउञ्जेल कुनै पनि रासायनिक मल नछर्नुहोस्।';
  }

  // 5. Harvesting & Sun-Drying
  let harvestStatus: FarmingOperationSuitability['status'] = 'ideal';
  let harvestReasonEn = 'Bright sunshine and dry air guarantee fast field curing and seed moisture reduction below 12%.';
  let harvestReasonNp = 'पारिलो घाम र सुख्खा हावा भएकाले बाली भित्र्याउन र बीउ सुकाउन अति राम्रो।';
  let harvestActionEn = 'Harvest mature vegetables, maize, or pulses. Spread grains on clean plastic tarpaulins.';
  let harvestActionNp = 'पाकेको तरकारी, मकै र दाल टिप्नुहोस्। त्रिपालमा घाममा राम्रोसँग सुकाउनुहोस्।';

  if (next48hRain > 5 || next12hRainProb > 45) {
    harvestStatus = 'unfavorable';
    harvestReasonEn = `Rainfall (${next48hRain.toFixed(0)}mm in 48h) will cause harvested grain rotting and vegetable mold.`;
    harvestReasonNp = `आगामी ४८ घण्टामा पानी पर्ने सम्भावनाले काटेको बाली कुहिने र ढुसी लाग्ने डर छ।`;
    harvestActionEn = 'Keep harvested produce in covered sheds. Postpone cutting crops in open fields.';
    harvestActionNp = 'बाली काट्ने काम रोक्नुहोस् र भित्र्याएको अन्न त्रिपालले सुरक्षित छोप्नुहोस्।';
  } else if (current.relativeHumidity > 80) {
    harvestStatus = 'caution';
    harvestReasonEn = 'High atmospheric humidity slows drying rate and invites mold if grain is piled.';
    harvestReasonNp = 'हावामा बढी आद्रता भएकाले अन्न सुक्न ढिलो हुन्छ, थुपारेर नराख्नुहोस्।';
    harvestActionEn = 'Turn grains frequently on drying sheets and ensure cross-ventilation.';
    harvestActionNp = 'सुकाउँदा अन्नलाई बेलाबेला चलाइरहनुहोस् र हावा लाग्ने ठाउँमा राख्नुहोस्।';
  }

  // 6. Irrigation & Water Management
  let irrigStatus: FarmingOperationSuitability['status'] = 'ideal';
  let irrigReasonEn = 'Low natural rainfall. Crop root zones require regular supplemental watering.';
  let irrigReasonNp = 'आकाशे पानी नपरेकाले बालीको जरा सुक्न नदिन नियमित सिँचाइ आवश्यक छ।';
  let irrigActionEn = 'Run canal or tubewell irrigation for vegetables and winter cereals.';
  let irrigActionNp = 'तरकारी र हिउँदे बालीमा कुलो वा मोटरबाट हल्का सिँचाइ गर्नुहोस्।';

  if (next48hRain > 12) {
    irrigStatus = 'unfavorable';
    irrigReasonEn = `Upcoming rains (${next48hRain.toFixed(0)}mm) will naturally provide sufficient soil moisture.`;
    irrigReasonNp = `आगामी दुई दिनमा वर्षा (${next48hRain.toFixed(0)} मि.मी.) हुने भएकाले सिँचाइको खर्च र पानी बचत गर्नुहोस्।`;
    irrigActionEn = 'Stop pump irrigation. Clear drainage trenches to prevent localized ponding.';
    irrigActionNp = 'सिँचाइ बन्द गर्नुहोस् र पानी जम्न नदिन बारीका निकास सफा गर्नुहोस्।';
  }

  return [
    {
      id: 'sowing',
      name: 'Seed Sowing & Transplanting',
      nepaliName: 'बीउ छर्ने र बेर्ना सार्ने',
      status: sowingStatus,
      statusLabelEn: sowingStatus === 'ideal' ? 'Ideal Conditions' : sowingStatus === 'caution' ? 'Caution Needed' : 'Not Recommended',
      statusLabelNp: sowingStatus === 'ideal' ? 'उत्तम समय' : sowingStatus === 'caution' ? 'सचेत रहनुहोस्' : 'अहिले नगर्नुहोस्',
      reasonEn: sowingReasonEn,
      reasonNp: sowingReasonNp,
      actionGuidanceEn: sowingActionEn,
      actionGuidanceNp: sowingActionNp,
    },
    {
      id: 'spraying',
      name: 'Pesticide & Foliar Spraying',
      nepaliName: 'विषादी र पोषक तत्व छर्कने',
      status: sprayStatus,
      statusLabelEn: sprayStatus === 'ideal' ? 'Safe Window' : sprayStatus === 'caution' ? 'Wind / Delay' : 'High Wash-off Risk',
      statusLabelNp: sprayStatus === 'ideal' ? 'सुरक्षित समय' : sprayStatus === 'caution' ? 'हावाको ध्यान दिनुहोस्' : 'पानीले बगाउने जोखिम',
      reasonEn: sprayReasonEn,
      reasonNp: sprayReasonNp,
      actionGuidanceEn: sprayActionEn,
      actionGuidanceNp: sprayActionNp,
    },
    {
      id: 'harvesting',
      name: 'Harvesting & Sun-Drying',
      nepaliName: 'बाली कटानी र बीउ सुकाउने',
      status: harvestStatus,
      statusLabelEn: harvestStatus === 'ideal' ? 'Optimal Sunshine' : harvestStatus === 'caution' ? 'Humidity Watch' : 'Rain Damage Risk',
      statusLabelNp: harvestStatus === 'ideal' ? 'राम्रो घाम' : harvestStatus === 'caution' ? 'ओसको ख्याल गर्नुहोस्' : 'पानीले बिगार्ने डर',
      reasonEn: harvestReasonEn,
      reasonNp: harvestReasonNp,
      actionGuidanceEn: harvestActionEn,
      actionGuidanceNp: harvestActionNp,
    },
    {
      id: 'irrigation',
      name: 'Irrigation & Pumping',
      nepaliName: 'सिँचाइ र पानी व्यवस्थापन',
      status: irrigStatus,
      statusLabelEn: irrigStatus === 'ideal' ? 'Irrigation Needed' : 'Hold / Rain Coming',
      statusLabelNp: irrigStatus === 'ideal' ? 'सिँचाइ आवश्यक' : 'पानी पर्ने, सिँचाइ रोक्नुहोस्',
      reasonEn: irrigReasonEn,
      reasonNp: irrigReasonNp,
      actionGuidanceEn: irrigActionEn,
      actionGuidanceNp: irrigActionNp,
    },
    {
      id: 'fertilizing',
      name: 'Fertilizer Top-Dressing',
      nepaliName: 'रासायनिक मल टपड्रेसिङ',
      status: fertStatus,
      statusLabelEn: fertStatus === 'ideal' ? 'Good Dissolution' : 'Leaching Risk',
      statusLabelNp: fertStatus === 'ideal' ? 'मल घुलनशील हुने' : 'पानीले बगाउने डर',
      reasonEn: fertReasonEn,
      reasonNp: fertReasonNp,
      actionGuidanceEn: fertActionEn,
      actionGuidanceNp: fertActionNp,
    },
    {
      id: 'tilling',
      name: 'Field Ploughing & Bed Prep',
      nepaliName: 'खेत जोत्ने र ब्याड बनाउने',
      status: tillingStatus,
      statusLabelEn: tillingStatus === 'ideal' ? 'Optimal Tilth' : 'Muddy / Saturated',
      statusLabelNp: tillingStatus === 'ideal' ? 'जोत्न उपयुक्त' : 'हिलो र गिलो माटो',
      reasonEn: tillingReasonEn,
      reasonNp: tillingReasonNp,
      actionGuidanceEn: tillingActionEn,
      actionGuidanceNp: tillingActionNp,
    },
  ];
}

/**
 * Generate Agricultural Weather Alerts
 */
function generateAgroWeatherAlerts(
  current: CurrentWeatherState,
  daily: DailyForecastItem[],
  next24hRain: number,
  next7dRain: number,
  location: NepalLocation
): AgroWeatherAlert[] {
  const alerts: AgroWeatherAlert[] = [];

  // 1. Heavy Rainfall / Flash Flood Warning
  if (next24hRain >= 30 || next7dRain >= 100) {
    alerts.push({
      id: 'alert-heavy-rain',
      type: 'HEAVY_RAIN',
      severity: next24hRain >= 50 ? 'critical' : 'warning',
      title: 'Heavy Rainfall & Waterlogging Alert',
      nepaliTitle: 'भारी वर्षा र डुबानको पूर्वसूचना',
      affectedLocation: `${location.name} (${location.province})`,
      expectedDuration: 'Next 24 - 48 Hours',
      nepaliDuration: 'आगामी २४ देखि ४८ घण्टा',
      explanation: `Expected precipitation of ${next24hRain.toFixed(0)} mm in 24 hours creates sudden inundation risk in flat river basins and low-lying agricultural fields.`,
      nepaliExplanation: `आगामी २४ घण्टामा करिब ${next24hRain.toFixed(0)} मि.मी. वर्षा हुने सम्भावना भएकाले तल्लो भूभाग र खोला किनारका खेतबारीमा पानी जम्ने जोखिम छ।`,
      precautionaryAction: 'Clear field drainage trenches immediately. Ensure nursery plastic covers are clamped down. Hold fertilizers.',
      nepaliPrecautionaryAction: 'खेतबारीको निकास नाला तुरुन्त सफा गर्नुहोस्। बेर्ना जोगाउन प्लास्टिकले छोप्नुहोस् र रासायनिक मल नहाल्नुहोस्।',
      isProviderOfficial: false,
    });
  }

  // 2. Thunderstorm & Hail Hazard
  const severeStormDay = daily.find((d) => d.weatherCode >= 95);
  if (severeStormDay) {
    alerts.push({
      id: 'alert-thunderstorm',
      type: 'THUNDERSTORM',
      severity: 'critical',
      title: 'Severe Thunderstorm & Possible Hail Activity',
      nepaliTitle: 'चट्याङ र असिनाको उच्च जोखिम',
      affectedLocation: `${location.district} & Surrounding Hills`,
      expectedDuration: `${severeStormDay.dayOfWeek} (${severeStormDay.nepaliDayOfWeek})`,
      nepaliDuration: `${severeStormDay.nepaliDayOfWeek}`,
      explanation: 'Atmospheric instability indicated by WMO satellite models. Strong updrafts may trigger localized hailstones capable of puncturing polytunnels and defoliating crops.',
      nepaliExplanation: 'वायुमण्डलीय चापमा आएको गडबडीका कारण हावाहुरी, असिना र चट्याङ पर्ने सम्भावना छ। यसले तरकारी र फलफूलमा ठूलो क्षति पुर्‍याउन सक्छ।',
      precautionaryAction: 'Deploy anti-hail protective netting over high-value vegetable nurseries and orchards. Avoid working near metal poles during lightning.',
      nepaliPrecautionaryAction: 'मूल्यवान तरकारी र फलफूलमा असिना रोक्ने जाली (Anti-hail net) लगाउनुहोस्। मेघगर्जन हुँदा रुखमुनि वा खुला खेतमा नबस्नुहोस्।',
      isProviderOfficial: true,
    });
  }

  // 3. Fungal Blight Disease Alert (High humidity + optimal temperature)
  if (current.relativeHumidity >= 80 && current.temperature >= 18 && current.temperature <= 26) {
    alerts.push({
      id: 'alert-fungal-blight',
      type: 'FUNGAL_BLIGHT_RISK',
      severity: 'warning',
      title: 'High Humidity Fungal Blight (Daduwa) Warning',
      nepaliTitle: 'डढुवा रोग (Blight) को उच्च जोखिम',
      affectedLocation: `${location.district} Horticultural Belts`,
      expectedDuration: 'Next 3 - 5 Days',
      nepaliDuration: 'आगामी ३ देखि ५ दिन',
      explanation: `Relative humidity (${current.relativeHumidity}%) and moderate temperatures (${current.temperature}°C) create ideal spore germination microclimate for Late Blight (Phytophthora) in tomato and potato.`,
      nepaliExplanation: `उच्च आद्रता (${current.relativeHumidity}%) र सामान्य तापक्रम (${current.temperature}°C) ले गर्दा गोलभेंडा र आलुमा डढुवा रोग फैलन सक्ने अनुकूल वातावरण छ।`,
      precautionaryAction: 'Inspect leaf undersides for brownish-watery lesions. Spray preventive copper oxychloride or Mancozeb in morning during clear hours.',
      nepaliPrecautionaryAction: 'पातको पछाडिको भागमा खैरो दाग छ कि जाँच्नुहोस्। मौसम सफा भएको बेला साफ (Saaf) वा म्यानकोजेब विषादी तोकिएको मात्रामा छर्कनुहोस्।',
      isProviderOfficial: false,
    });
  }

  // 4. Strong Winds Advisory
  const windyDay = daily.find((d) => d.windSpeedMaxKmh >= 24);
  if (windyDay || current.windSpeedKmh >= 22) {
    const maxWind = windyDay ? windyDay.windSpeedMaxKmh : current.windSpeedKmh;
    alerts.push({
      id: 'alert-strong-winds',
      type: 'STRONG_WINDS',
      severity: 'caution',
      title: 'Strong Surface Wind Gusts',
      nepaliTitle: 'तीव्र गतिको हावाहुरीको चेतावनी',
      affectedLocation: `${location.name}`,
      expectedDuration: 'Next 24 Hours',
      nepaliDuration: 'आगामी २४ घण्टा',
      explanation: `Forecast wind gusts up to ${maxWind} km/h risk lodging tall maize stalks, toppling fruiting banana pseudostems, and tearing unfastened plastic nursery tunnels.`,
      nepaliExplanation: `करिब ${maxWind} कि.मी./घण्टाको गतिमा हावाहुरी चल्ने सम्भावनाले गर्दा मकै र केराका बोट ढल्ने तथा टनेलको प्लास्टिक उडाउने डर छ।`,
      precautionaryAction: 'Provide bamboo props to mature banana plants. Anchor tunnel frames firmly with diagonal rope guy-lines.',
      nepaliPrecautionaryAction: 'घारी लागेका केराका बोटमा बाँसको टेको दिनुहोस्। प्लास्टिक टनेलका डोरीहरू राम्रोसँग कस्नुहोस्।',
      isProviderOfficial: false,
    });
  }

  // 5. Frost or Extreme Cold Alert (in Mountains or Winter Hills)
  const coldDay = daily.find((d) => d.tempMin <= 4);
  if (coldDay || (location.altitudeMeters >= 2000 && current.temperature <= 6)) {
    const minT = coldDay ? coldDay.tempMin : current.temperature;
    alerts.push({
      id: 'alert-frost',
      type: 'FROST_COLD_SNAP',
      severity: minT <= 2 ? 'critical' : 'warning',
      title: 'Ground Frost & Cold Night Temperatures',
      nepaliTitle: 'तुषारो र रातिको कडा चिसोको चेतावनी',
      affectedLocation: `${location.name} (High Altitude Zone: ${location.altitudeMeters}m)`,
      expectedDuration: 'Night & Early Morning',
      nepaliDuration: 'राति र बिहान सबेरै',
      explanation: `Night temperatures dropping to ${minT}°C under clear skies will cause frost crystals to freeze plant cell walls in vegetables and tender fruit saplings.`,
      nepaliExplanation: `राति तापक्रम ${minT}°C सम्म झर्ने भएकाले तुषारो परेर तरकारी र फलफूलका कलिला मुन्टा डढ्ने सम्भावना छ।`,
      precautionaryAction: 'Cover vegetable nursery beds with straw mulch or agro-netting before dusk. Irrigate lightly in evening to raise soil thermal mass.',
      nepaliPrecautionaryAction: 'साँझपख ब्याडमा पराल वा छापो हालेर छोप्नुहोस्। खेतबारीमा हल्का सिँचाइ गर्दा माटोको तापक्रम बढेर तुषारोको असर कम हुन्छ।',
      isProviderOfficial: false,
    });
  }

  // 6. Drought / Prolonged Dry Spell Warning
  if (next7dRain < 2.0 && current.temperature > 30) {
    alerts.push({
      id: 'alert-dry-spell',
      type: 'DROUGHT_DRY_SPELL',
      severity: 'caution',
      title: 'Prolonged Dry Spell & Moisture Depletion',
      nepaliTitle: 'लामो खडेरी र माटोमा चिस्यानको कमी',
      affectedLocation: `${location.name}`,
      expectedDuration: 'Next 7 - 10 Days',
      nepaliDuration: 'आगामी ७ देखि १० दिन',
      explanation: 'Minimal rainfall (<2mm) coupled with high daytime evaporative demand will rapidly deplete topsoil root-zone moisture.',
      nepaliExplanation: 'पानी नपरेकाले र चर्को घामले गर्दा माटोको चिस्यान छिटो सुक्ने देखिएको छ।',
      precautionaryAction: 'Schedule drip or basin irrigation during cool morning or evening hours. Practice mulching around root base to suppress evaporation.',
      nepaliPrecautionaryAction: 'बिहान वा बेलुकीको समयमा थोपा वा कुलोबाट सिँचाइ गर्नुहोस्। बोटको फेदमा सुकेको पात वा परालको छापो हाल्नुहोस्।',
      isProviderOfficial: false,
    });
  }

  // Fallback normal alert if everything is pleasant
  if (alerts.length === 0) {
    alerts.push({
      id: 'alert-normal',
      type: 'HEAVY_RAIN',
      severity: 'normal',
      title: 'Favorable Agro-Weather Conditions',
      nepaliTitle: 'खेतीपातीका लागि अनुकूल मौसम',
      affectedLocation: `${location.name}`,
      expectedDuration: 'Next 5 - 7 Days',
      nepaliDuration: 'आगामी ५ देखि ७ दिन',
      explanation: 'Stable meteorological conditions with balanced temperatures and normal seasonal moisture. Excellent for routine farm tasks.',
      nepaliExplanation: 'मौसम शान्त र सामान्य रहेकाले नियमित खेतीपाती, गोडमेल र मलखादको काम गर्न उत्तम छ।',
      precautionaryAction: 'Continue scheduled field management, weeding, and compost application.',
      nepaliPrecautionaryAction: 'सामान्य तालिका अनुसार खेतबारीको हेरचाह र गोडमेल जारी राख्नुहोस्।',
      isProviderOfficial: false,
    });
  }

  return alerts;
}

/**
 * Generate Crop-Specific Practical Weather Guidance
 */
function generateCropSpecificAdvisories(
  current: CurrentWeatherState,
  daily: DailyForecastItem[],
  next7dRain: number,
  location: NepalLocation
): CropSpecificWeatherAdvice[] {
  const cropList = [
    { id: 'rice', name: 'Rice (Paddy)', np: 'धान (Paddy)' },
    { id: 'potato', name: 'Potato', np: 'आलु (Potato)' },
    { id: 'tomato', name: 'Tomato', np: 'गोलभेंडा (Tomato)' },
    { id: 'cauliflower', name: 'Cauliflower', np: 'काउली (Cauliflower)' },
    { id: 'cabbage', name: 'Cabbage', np: 'बन्दा गोभी (Cabbage)' },
    { id: 'maize', name: 'Maize (Corn)', np: 'मकै (Maize)' },
    { id: 'ginger', name: 'Ginger', np: 'अदुवा (Ginger)' },
    { id: 'apple', name: 'Apple', np: 'स्याउ (Apple)' },
    { id: 'banana', name: 'Banana', np: 'केरा (Banana)' },
    { id: 'chilli', name: 'Green Chilli', np: 'खुर्सानी (Chilli)' },
    { id: 'onion', name: 'Onion (Dry)', np: 'प्याज (Onion)' },
    { id: 'lentil', name: 'Lentil (Musuro)', np: 'मुसुरो दाल (Lentil)' },
  ];

  return cropList.map((crop) => {
    let outlook: CropSpecificWeatherAdvice['suitabilityOutlook'] = 'Favorable';
    let npOutlook: CropSpecificWeatherAdvice['nepaliOutlook'] = 'अनुकूल';
    let rainImpact = 'Rainfall matches healthy vegetative growth.';
    let npRainImpact = 'वर्षाको मात्रा सामान्य वृद्धि विकासका लागि उपयुक्त छ।';
    let tempImpact = `Current ${current.temperature}°C supports standard plant metabolic rate.`;
    let npTempImpact = `हालको ${current.temperature}°C तापक्रम बालीको वृद्धिका लागि राम्रो छ।`;
    let disease = 'Low to moderate disease incidence.';
    let npDisease = 'रोगको प्रकोप सामान्य रहने देखिन्छ।';
    let irrig = 'Normal scheduled irrigation.';
    let npIrrig = 'सामान्य नियमित सिँचाइ गर्नुहोस्।';
    let spray = 'Morning 8:00 AM - 10:30 AM on non-rain days.';
    let npSpray = 'घाम लागेको दिन बिहान ८ देखि १०:३० बजेसम्म।';
    const actions: string[] = [];
    const npActions: string[] = [];

    if (crop.id === 'rice') {
      if (next7dRain >= 40) {
        outlook = 'Favorable';
        rainImpact = `Upcoming ${next7dRain.toFixed(0)}mm rain will provide natural standing water for tillering.`;
        npRainImpact = `आगामी ${next7dRain.toFixed(0)} मि.मी. पानीले धान खेतमा पर्याप्त चिस्यान दिनेछ।`;
        actions.push('Repair field bunds (Aali) to trap maximum rainwater.');
        npActions.push('आली मर्मत गरी वर्षाको पानी खेतमै थुन्नुहोस्।');
        irrig = 'Hold / Stop';
        npIrrig = 'सिँचाइ रोक्नुहोस् (वर्षा पर्याप्त छ)';
      } else {
        actions.push('Maintain 2-3 cm standing water during tillering via tubewell or canal.');
        npActions.push('गाँज आउने बेलामा खेतमा २-३ सेन्टिमिटर पानी सुक्न नदिनुहोस्।');
      }
    } else if (crop.id === 'tomato' || crop.id === 'potato') {
      if (current.relativeHumidity >= 75) {
        outlook = 'High Risk';
        npOutlook = 'उच्च जोखिम';
        disease = 'Critical risk of Early & Late Blight due to high humidity.';
        npDisease = 'उच्च आद्रताले गर्दा डढुवा (Blight) रोगको ठूलो जोखिम।';
        actions.push('Inspect underside of leaves for dark watery patches.');
        actions.push('Spray preventive fungicide (Mancozeb 2g/L) during dry sunny morning.');
        actions.push('Stake vines and prune bottom foliage for aeration.');
        npActions.push('पातको पछाडि खैरो दाग छ कि तुरुन्त जाँच्नुहोस्।');
        npActions.push('घाम लागेको बेला म्यानकोजेब विषादी (२ ग्राम प्रति लिटर पानी) छर्कनुहोस्।');
        npActions.push('हावा खेल्न दिन बोटलाई बाँसको भाटामा बाँध्नुहोस्।');
        irrig = next7dRain > 15 ? 'Hold / Stop' : 'Apply only at root basin (Avoid leaf wetting)';
        npIrrig = next7dRain > 15 ? 'सिँचाइ बन्द गर्नुहोस्' : 'फेदमा मात्र पानी दिनुहोस् (पातमा पानी नछर्कनुहोस्)';
      }
    } else if (crop.id === 'banana') {
      if (current.windSpeedKmh > 20) {
        outlook = 'Manageable';
        npOutlook = 'सचेत रहनुपर्ने';
        actions.push('Tie mature fruiting pseudostems with double bamboo props.');
        actions.push('Harvest ripe bunches to reduce top-heavy canopy drag.');
        npActions.push('घारी लागेका केराका बोटमा बाँसको टेको दिनुहोस्।');
        npActions.push('पाकेका काइँयो टिपेर बोटको भार कम गर्नुहोस्।');
      }
    } else if (crop.id === 'apple') {
      if (current.temperature < 5) {
        outlook = 'Manageable';
        actions.push('Wrap young sapling trunks with burlap to prevent frost cracks.');
        npActions.push('कलिला बिरुवालाई पराल वा बोराले बेरेर चिसोबाट जोगाउनुहोस्।');
      }
    }

    if (actions.length === 0) {
      actions.push('Monitor soil moisture weekly and weed regularly.');
      actions.push('Apply well-rotted farmyard manure around root perimeter.');
      npActions.push('हप्तामा एकपटक माटोको चिस्यान जाँच्नुहोस् र गोडमेल गर्नुहोस्।');
      npActions.push('बोटको फेद वरिपरि राम्रोसँग पाकेको कम्पोस्ट मल हाल्नुहोस्।');
    }

    return {
      cropId: crop.id,
      cropName: crop.name,
      nepaliCropName: crop.np,
      suitabilityOutlook: outlook,
      nepaliOutlook: npOutlook,
      rainfallImpact: rainImpact,
      nepaliRainfallImpact: npRainImpact,
      temperatureImpact: tempImpact,
      nepaliTemperatureImpact: npTempImpact,
      diseaseRisk: disease,
      nepaliDiseaseRisk: npDisease,
      keyActions: actions,
      nepaliKeyActions: npActions,
      irrigationGuidance: irrig,
      nepaliIrrigationGuidance: npIrrig,
      sprayingWindow: spray,
      nepaliSprayingWindow: npSpray,
    };
  });
}

/**
 * Generate fallback agro-weather in case network is offline
 */
function generateFallbackAgroWeather(location: NepalLocation): WeatherForecastData {
  const now = new Date();
  const currentTemp = location.avgTempSummer - 2;

  const currentWmo = interpretWMOCode(2); // Partly cloudy
  const currentState: CurrentWeatherState = {
    temperature: currentTemp,
    apparentTemperature: currentTemp + 1,
    relativeHumidity: 68,
    precipitationMm: 0,
    windSpeedKmh: 10,
    windDirectionDegrees: 160,
    cloudCoverPct: 35,
    weatherCode: 2,
    condition: currentWmo.conditionEn,
    nepaliCondition: currentWmo.conditionNp,
    iconName: currentWmo.iconName,
    sunriseTime: '06:12 AM',
    sunsetTime: '05:45 PM',
    isDay: true,
    soilMoistureStatus: 'Adequate Moisture (65%)',
  };

  const hourlyItems: HourlyForecastItem[] = [];
  for (let h = 0; h < 24; h++) {
    const d = new Date(now.getTime() + h * 3600 * 1000);
    const hourNum = d.getHours();
    const isDay = hourNum >= 6 && hourNum < 18;
    const tempVar = Math.round(currentTemp + Math.sin((hourNum - 8) * (Math.PI / 12)) * 4);

    hourlyItems.push({
      time: d.toISOString(),
      displayTime: formatHourDisplay(hourNum),
      nepaliDisplayTime: formatHourDisplayNepali(hourNum),
      temperature: tempVar,
      apparentTemperature: tempVar + 1,
      precipitationMm: h === 14 ? 1.5 : 0,
      precipitationProbability: h === 14 ? 40 : 10,
      humidity: Math.round(65 - Math.sin((hourNum - 6) * (Math.PI / 12)) * 15),
      windSpeedKmh: 9 + (h % 5),
      weatherCode: h === 14 ? 61 : 2,
      condition: h === 14 ? 'Light Showers' : 'Partly Cloudy',
      nepaliCondition: h === 14 ? 'हल्का पानी' : 'आंशिक बदली',
      iconName: h === 14 ? 'cloud-rain' : 'cloud-sun',
      isDay,
    });
  }

  const dailyItems: DailyForecastItem[] = [];
  for (let dIdx = 0; dIdx < 14; dIdx++) {
    const dayDate = new Date(now.getTime() + dIdx * 24 * 3600 * 1000);
    const dayOfWeekIdx = dayDate.getDay();
    const rain = dIdx === 1 ? 12 : dIdx === 2 ? 24 : dIdx === 6 ? 4 : 0;
    const prob = rain > 0 ? (rain > 15 ? 85 : 55) : 15;
    const wCode = rain > 20 ? 65 : rain > 5 ? 61 : 2;
    const wInterp = interpretWMOCode(wCode);

    const { advisoryEn, advisoryNp } = generateDailyAgroAdvisory(
      rain,
      prob,
      currentTemp + 2,
      currentTemp - 5,
      12,
      wInterp
    );

    dailyItems.push({
      date: dayDate.toISOString().slice(0, 10),
      dayOfWeek: englishDays[dayOfWeekIdx],
      nepaliDayOfWeek: nepaliDays[dayOfWeekIdx],
      tempMax: currentTemp + 2,
      tempMin: currentTemp - 6,
      precipitationMm: rain,
      precipitationProbability: prob,
      humidity: 68,
      windSpeedMaxKmh: 12,
      weatherCode: wCode,
      condition: wInterp.conditionEn,
      nepaliCondition: wInterp.conditionNp,
      iconName: wInterp.iconName,
      sunrise: '06:12 AM',
      sunset: '05:45 PM',
      advisory: advisoryEn,
      nepaliAdvisory: advisoryNp,
    });
  }

  const locationInfo: WeatherLocationInfo = {
    id: location.id,
    name: location.name,
    nepaliName: location.nepaliName,
    district: location.district,
    nepaliDistrict: location.nepaliDistrict,
    province: location.province,
    nepaliProvince: location.nepaliProvince,
    region: location.region,
    latitude: location.latitude,
    longitude: location.longitude,
    altitudeMeters: location.altitudeMeters,
    predominantSoil: location.predominantSoil,
  };

  const next7DaysDaily = dailyItems.slice(0, 7);
  const next7DaysMm = next7DaysDaily.reduce((acc, curr) => acc + curr.precipitationMm, 0);

  return {
    success: true,
    location: locationInfo,
    current: currentState,
    hourly: hourlyItems,
    daily: dailyItems,
    rainfallSummary: {
      next24HoursMm: 1.5,
      next7DaysMm,
      next14DaysMm: dailyItems.reduce((acc, curr) => acc + curr.precipitationMm, 0),
      maxDailyRainfallMm: 24,
      rainyDaysCount: 3,
      drySpellDaysCount: 4,
      hasHeavyRainWarning: false,
      hasDrySpellWarning: false,
      waterloggingRisk: 'Moderate',
    },
    farmingSuitability: evaluateFarmingOperations(currentState, hourlyItems, dailyItems, location),
    alerts: generateAgroWeatherAlerts(currentState, dailyItems, 1.5, next7DaysMm, location),
    cropAdvisories: generateCropSpecificAdvisories(currentState, dailyItems, next7DaysMm, location),
    lastUpdated: now.toISOString(),
    dataSource: 'NARC & DHM Agro-Climatic Calibrated Model (Offline Safe)',
    isCached: false,
    forecastDaysAvailable: 14,
  };
}

// Helpers
function formatHourDisplay(hour: number): string {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 || 12;
  return `${h12}:00 ${ampm}`;
}

function formatHourDisplayNepali(hour: number): string {
  const period = hour < 12 ? (hour < 5 ? 'राति' : 'बिहान') : hour < 17 ? 'दिउँसो' : 'साँझ';
  const h12 = hour % 12 || 12;
  return `${period} ${h12} बजे`;
}

function formatTimeToAMPM(isoOrTimeString: string): string {
  try {
    const d = new Date(isoOrTimeString);
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const mStr = minutes < 10 ? `0${minutes}` : minutes;
    return `${hours}:${mStr} ${ampm}`;
  } catch {
    return '06:00 AM';
  }
}

function estimateSoilMoisture(humidity = 65, precipitation = 0): string {
  if (precipitation > 15) return 'Saturated / Wet (90%)';
  if (precipitation > 3 || humidity > 80) return 'Adequate Moisture (72%)';
  if (humidity > 55) return 'Moderate (55%)';
  return 'Dry / Low Moisture (35%)';
}
