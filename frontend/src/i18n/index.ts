import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import en from './locales/en.json'
const locales = {
  tr: () => import('./locales/tr.json'),
  pt: () => import('./locales/pt.json'),
  es: () => import('./locales/es.json'),
  nl: () => import('./locales/nl.json'),
}

/** Where the chosen language is kept; it is read first on every page load. */
export const LANGUAGE_STORAGE_KEY = 'healthai_lang'

export const translationsReady = i18n
  .use(LanguageDetector)
  .use<import('i18next').BackendModule>({
    type: 'backend',
    init() {},
    read(language, _namespace, done) {
      const load = locales[language as keyof typeof locales]
      if (!load) return done(null, en)
      load().then(module => done(null, module.default)).catch(error => done(error, false))
    },
  })
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    load: 'languageOnly',
    fallbackLng: 'en',
    supportedLngs: ['en', 'tr', 'pt', 'es', 'nl'],
    nonExplicitSupportedLngs: true,
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
    },
    interpolation: {
      escapeValue: false,
    },
  })

export default i18n
