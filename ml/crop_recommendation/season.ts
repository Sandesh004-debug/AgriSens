import type { NepalSeason, SoilAndClimateInputs } from '../../frontend/src/types';

// Nepal cereal calendar, FAO/WFP, Appendix I table A1 (2007).
// https://www.fao.org/4/ah869e/ah869e00.htm
// Regional context only. These observations are not training labels.
const summer:NepalSeason='Kharif (Monsoon/Summer)';
const spring:NepalSeason='Zaid (Spring/Pre-Monsoon)';
const winter:NepalSeason='Rabi (Winter)';

export function cropSeasons(family:string, inputs:SoilAndClimateInputs, defaults:NepalSeason[]) {
  const {region,irrigation}=inputs;
  const full=irrigation==='Full Irrigation';
  if (family==='rice' && region!=='Mountains') {
    return full ? [summer,spring] : [summer];
  }
  if (family==='maize') {
    if (region==='Mountains' || !full) return [summer];
    return region==='Terai' ? [summer,spring,winter] : [summer,spring];
  }
  return defaults;
}

export function calendarContext(family:string, {region,season}:SoilAndClimateInputs) {
  const note = 'FAO/WFP Nepal calendar (2007). Timing varies locally. ';
  if (family==='rice' && region!=='Mountains' && season===spring)
    return note+'Spring rice in the Hills and Terai typically needs year-round irrigation for March to April transplanting.';
  if (family==='maize' && region==='Terai' && season===winter)
    return note+'Winter maize in the Terai is typically planted in October or November with year-round irrigation.';
  if (family==='maize' && season===spring)
    return note+(region==='Mountains' ? 'Mountain maize is commonly grown as a summer crop.' :
      'Spring maize in the Hills and Terai typically needs irrigation for February to March planting.');
  if (family==='wheat' && season===winter) {
    const window = {Hills:'October to December',Terai:'October to November',Mountains:'November to December'};
    return note+'Typical wheat planting in the '+region+' runs from '+window[region]+'.';
  }
  return undefined;
}
