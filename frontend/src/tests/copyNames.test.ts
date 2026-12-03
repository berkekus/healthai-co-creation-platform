import { describe, expect, it } from 'vitest'
import en from '../i18n/locales/en.json'
import tr from '../i18n/locales/tr.json'
import es from '../i18n/locales/es.json'
import nl from '../i18n/locales/nl.json'
import pt from '../i18n/locales/pt.json'

// The professor asked for one name per screen: the directory is "Find projects"
// and the create button is "Create a project post", in every language.
const RETIRED: Record<string, RegExp> = {
  en: /browse posts|post (an )?opportunity/i,
  tr: /İlanları Keşfet|Fırsat paylaş/i,
  es: /Explorar publicaciones|Publicar una oportunidad/i,
  nl: /Berichten verkennen|Mogelijkheid plaatsen/i,
  pt: /Explorar publicações|Publicar uma oportunidade/i,
}

const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []

type Locale = { nav: { browse: string }; landing: { nav: { findProjects: string } } }

describe('screen names', () => {
  it.each(Object.entries({ en, tr, es, nl, pt }))('%s uses one name per screen', (lng, file) => {
    expect(strings(file).filter(s => RETIRED[lng].test(s))).toEqual([])
    expect((file as Locale).nav.browse).toBe((file as Locale).landing.nav.findProjects)
  })
})
