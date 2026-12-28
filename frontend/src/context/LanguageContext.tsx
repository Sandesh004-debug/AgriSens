import React, { createContext, useContext, useMemo } from 'react';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedPrice,
  Language,
  translateText,
} from '../data/language';
import { TRANSLATIONS } from '../data/translations';

export type TranslationDict = typeof TRANSLATIONS.en;

export interface LanguageContextValue {
  lang: Language;
  setLang: (language: Language) => void;
  isEnglish: boolean;
  isNepali: boolean;
  t: TranslationDict;
  tr: (english: string, nepali: string) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatPrice: (
    amount: number,
    options?: { maximumFractionDigits?: number; minimumFractionDigits?: number },
  ) => string;
  formatDate: (isoDate: string, options?: Intl.DateTimeFormatOptions) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

interface LanguageProviderProps {
  lang: Language;
  setLang: (language: Language) => void;
  children: React.ReactNode;
}

export const LanguageProvider: React.FC<LanguageProviderProps> = ({
  lang,
  setLang,
  children,
}) => {
  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      isEnglish: lang === 'en',
      isNepali: lang === 'ne',
      t: TRANSLATIONS[lang],
      tr: (english, nepali) => translateText(lang, english, nepali),
      formatNumber: (num, options) => formatLocalizedNumber(num, lang, options),
      formatPrice: (amount, options) => formatLocalizedPrice(amount, lang, options),
      formatDate: (isoDate, options) => formatLocalizedDate(isoDate, lang, options),
    }),
    [lang, setLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider.');
  }
  return ctx;
}
